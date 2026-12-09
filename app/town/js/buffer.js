/**
 * buffer.js — 進度緩衝（當日達標、跨日重置、動態 target）
 * ---------------------------------------------------------------------------
 * 規則：
 *   · 今日進度存 progressBuffer[(dateKey, type)]，欄位 current_count / target / granted
 *   · 跨日一律建立新的一列，current_count = 0；舊的進度**絕不**累積到隔天
 *   · 藥局 target 動態計算（max(進行中藥品方案的 dailyCount)，無方案 → 預設 2）
 *   · 「寫入紀錄 + 更新進度 + 發放建築 + 加金幣」是**單一交易**（原子操作）
 *
 * 本模組透過 storage.js 的交易 API 寫資料，不直接碰 indexedDB。
 * ========================================================================= */

import { getCategory, CATEGORIES, COIN_RULES } from './config.js';
import { localDateKey, addDays } from './date.js';
import {
  runTx, getProgress, getProgressByDate, putProgress, pruneProgress,
  updateProfile, getProfile, getPendingWarehouse,
  getLogsByDate, deleteLog,
} from './storage.js';
import { computeMedicineTarget, markExpiredCourses, normalizeName } from './presets.js';

/* ---------------------------------------------------------------------------
   跨日重置
   ------------------------------------------------------------------------- */
/**
 * 檢查是否跨日，並確保今日的進度列存在。
 *
 * @param {string} [todayKey]
 * @returns {Promise<{
 *   todayKey: string,
 *   rolledOver: boolean,
 *   expiredCourses: Array<object>
 * }>}
 */
export async function ensureToday(todayKey = localDateKey()) {
  const profile = await getProfile();
  const rolledOver = Boolean(profile.lastActiveDateKey) && profile.lastActiveDateKey !== todayKey;

  // ★ 藥品療程到期檢查（需求修訂 2）
  const expiredCourses = await markExpiredCourses(todayKey);

  // 確保 6 類別在今日都有進度列
  const existing = await getProgressByDate(todayKey);
  const have = new Set(existing.map((r) => r.type));
  const now = Date.now();

  const toCreate = [];
  for (const category of CATEGORIES) {
    if (have.has(category.type)) continue;
    toCreate.push({
      dateKey: todayKey,
      type: category.type,
      current_count: 0,
      target: category.target,
      targetMode: 'auto',
      granted: false,
      updatedAt: now,
      grantedAt: null,
    });
  }
  if (toCreate.length) {
    await runTx('progressBuffer', 'readwrite', async (s) => {
      for (const row of toCreate) {
        await new Promise((res, rej) => {
          const r = s.progressBuffer.put(row);
          r.onsuccess = () => res();
          r.onerror = () => rej(r.error);
        });
      }
    });
  }

  // ★ 藥局 target 動態計算
  await refreshMedicineTarget(todayKey);

  if (profile.lastActiveDateKey !== todayKey) {
    await updateProfile({ lastActiveDateKey: todayKey });
    // 清理 30 天前的進度列（保留 logs 歷史）
    try {
      await pruneProgress(addDays(todayKey, -30));
    } catch { /* 清理失敗不影響主流程 */ }
  }

  return { todayKey, rolledOver, expiredCourses };
}

/**
 * ★ 重算藥局 target（僅當 targetMode === 'auto' 時才覆蓋）。
 * @param {string} [todayKey]
 */
export async function refreshMedicineTarget(todayKey = localDateKey()) {
  const row = await getProgress(todayKey, 'medicine');
  if (!row) return null;
  if (row.targetMode === 'manual') return row;

  const target = await computeMedicineTarget(todayKey);
  if (row.target === target) return row;

  const next = { ...row, target, updatedAt: Date.now() };
  await putProgress(next);
  return next;
}

/**
 * 取得今日某類別的進度列（不存在就建立）。
 * @param {string} type
 * @param {string} [todayKey]
 */
export async function getTodayProgress(type, todayKey = localDateKey()) {
  let row = await getProgress(todayKey, type);
  if (!row) {
    const category = getCategory(type);
    row = {
      dateKey: todayKey,
      type,
      current_count: 0,
      target: category.target,
      targetMode: 'auto',
      granted: false,
      updatedAt: Date.now(),
      grantedAt: null,
    };
    await putProgress(row);
  }
  return row;
}

/**
 * 手動調整某類別的 target（轉為 'manual'，之後不再被自動計算覆蓋）。
 * @param {string} type
 * @param {number} target
 * @param {string} [todayKey]
 */
export async function setManualTarget(type, target, todayKey = localDateKey()) {
  const row = await getTodayProgress(type, todayKey);
  const next = {
    ...row,
    target: Math.max(1, Number(target) || row.target),
    targetMode: 'manual',
    updatedAt: Date.now(),
  };
  await putProgress(next);
  return next;
}

/* ---------------------------------------------------------------------------
   ★ 核心：寫入一筆紀錄（原子交易）
   ------------------------------------------------------------------------- */
/**
 * 寫入一筆生活紀錄，並在同一個交易裡：
 *   1. 寫 logs
 *   2. 更新 presets 計數
 *   3. 更新 progressBuffer.current_count
 *   4. 達標且尚未發放 → 發放建築（寫入 warehouse）+ 加金幣
 *
 * @param {object} params
 * @param {string} params.type 類別代號
 * @param {string} params.itemName 項目名稱
 * @param {string} [params.source] 'manual' | 'quick' | 'voice'
 * @param {number} [params.amount] 數量（cc / 顆 / 元）
 * @param {string} [params.note] 備註
 * @param {boolean} [params.counted=true] 是否計入當日進度
 *                         （防呆選「新的事件／吃另一種藥」時為 false）
 * @param {boolean} [params.isDuplicateGuard=false] 是否經過防呆確認
 * @param {object} [params.regimen] 藥品方案欄位（medicine 專用）
 * @param {string} [todayKey]
 * @returns {Promise<{
 *   log: object, progress: object, granted: boolean, building: object|null, coinsGained: number
 * }>}
 */
export async function commitRecord(params) {
  const {
    type, itemName, source = 'manual', amount = null, note = '',
    counted = true, isDuplicateGuard = false, regimen = null,
  } = params;
  const todayKey = localDateKey();
  const category = getCategory(type);
  const now = Date.now();

  // 先確保今日的進度列存在（否則 current_count 沒有基準）
  await getTodayProgress(type, todayKey);

  // ★ 嚴格達標：今日「計入進度」的次數必須真的達到 target 才發放建築
  //   （喝水＝每天滿 3 次才算達標；主 App 有事件不再提前解鎖）。

  const result = await runTx(
    ['logs', 'progressBuffer', 'warehouse', 'presets', 'meta'],
    'readwrite',
    async (s) => {
      const p = (request) => new Promise((res, rej) => {
        request.onsuccess = () => res(request.result);
        request.onerror = () => rej(request.error);
      });

      // ── 1. 讀今日進度列 ──
      const progressRow = await p(s.progressBuffer.get([todayKey, type]));
      const row = progressRow || {
        dateKey: todayKey,
        type,
        current_count: 0,
        target: category.target,
        targetMode: 'auto',
        granted: false,
        updatedAt: now,
        grantedAt: null,
      };

      // ── 2. 寫 log ──
      const logRecord = {
        type,
        itemName: String(itemName),
        normalizedName: normalizeName(itemName),
        amount,
        note,
        time_stamp: now,
        dateKey: todayKey,
        source,
        counted: Boolean(counted),
        isDuplicateGuard: Boolean(isDuplicateGuard),
        createdAt: now,
      };
      const logId = await p(s.logs.add(logRecord));

      // ── 3. 更新快捷計數（同一個交易裡一起做）──
      const normalized = logRecord.normalizedName;
      const existingPreset = await p(s.presets.index('by_type_name').get([type, normalized]));
      if (existingPreset) {
        await p(s.presets.put({
          ...existingPreset,
          count: (Number(existingPreset.count) || 0) + 1,
          lastUsedAt: now,
          ...(regimen ? {
            dailyCount: regimen.dailyCount ?? existingPreset.dailyCount ?? null,
            courseDays: regimen.courseDays !== undefined
              ? regimen.courseDays : (existingPreset.courseDays ?? null),
            startDate: regimen.startDate ?? existingPreset.startDate ?? null,
          } : {}),
        }));
      } else {
        await p(s.presets.add({
          type,
          itemName: String(itemName).trim(),
          normalizedName: normalized,
          count: 1,
          lastUsedAt: now,
          createdAt: now,
          dailyCount: regimen?.dailyCount ?? null,
          courseDays: regimen?.courseDays ?? null,
          startDate: regimen?.startDate ?? null,
          courseEndedAt: null,
        }));
      }

      // ── 4. 更新進度 ──
      let currentCount = row.current_count;
      if (counted && !row.granted) {
        currentCount = Math.min(row.target, currentCount + 1);
      }
      const nextProgress = {
        ...row,
        current_count: currentCount,
        updatedAt: now,
      };

      // ── 5. 判斷是否達標發放建築 ──
      //   ★ A25 紅線不變：同一大類當天最多產出 1 棟建築（!row.granted 守住）。
      //   ★ 嚴格門檻：currentCount 必須 >= row.target（喝水＝滿 3 次）才發放。
      //   ★ 藥局「吃另一種藥」counted=false → 仍不計入進度、不發建築。
      let granted = false;
      let building = null;
      const achieved = counted && !row.granted
        && currentCount >= row.target;
      if (achieved) {
        granted = true;
        nextProgress.granted = true;
        nextProgress.grantedAt = now;
        building = {
          type,
          level: 1,
          grantedAt: now,
          sourceLogId: logId,
          // ★ 0 = 待放置 / 1 = 已放置。
          //   IndexedDB 的 key 不能是 boolean（會讓 by_placed 索引查不到），所以用數字。
          placed: 0,
        };
        const whId = await p(s.warehouse.add(building));
        building = { ...building, id: whId };
      }

      await p(s.progressBuffer.put(nextProgress));

      // ── 6. 金幣（★ 純任務產幣：同一交易裡完成，避免「發了建築但沒給錢」）──
      // ★ 規則（Phase 2.5）：當日該類別**已達標**（grained）後，
      //   後續紀錄一律 0 金幣（純任務制，不做掛機產幣）。
      //   藥局「吃另一種藥」counted=false → 也是 0 金幣。
      const alreadyGranted = row.granted === true;
      const coinsGained = (counted && !alreadyGranted)
        ? (granted ? COIN_RULES.logAchieved : COIN_RULES.logPlain)
        : 0;

      const profileRow = await p(s.meta.get('profile'));
      const rawProfile = profileRow ? profileRow.value : {};
      const nextProfile = {
        ...rawProfile,
        coins: Math.max(0, (Number(rawProfile.coins) || 0) + coinsGained),
        // ★ 雙軌：累計值只增不減（里程碑看這個）
        totalCoins: Math.max(0, (Number(rawProfile.totalCoins ?? rawProfile.totalEarned) || 0) + coinsGained),
      };
      delete nextProfile.totalEarned;
      await p(s.meta.put({ key: 'profile', value: nextProfile }));

      return {
        log: { ...logRecord, id: logId },
        progress: nextProgress,
        granted,
        building,
        coinsGained,
        // ★ 當日該類別金幣已領滿（超額紀錄）→ UI 要溫和提示
        coinFull: alreadyGranted || !counted,
      };
    },
  );

  // ★ 本機紀錄事件（小鎮 → 主 App 的雙向同步用）
  //   · 只在「小鎮自己」寫入紀錄時廣播（主 App 同步回來的紀錄不廣播，避免迴圈）
  if (params?.source !== 'main-app' && params?.source !== 'mainapp-sync'
    && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('town:local-record', {
        detail: {
          type: params.type,
          delta: 1,
          title: params.itemName,
          note: params.note,
        },
      }));
    } catch (_) { /* noop */ }
  }

  return result;
}

/**
 * 扣減今日某一類的紀錄（不回收建築、不回收金幣）。
 *
 * ★ 用途：主 App「復原（undo）」時，把小鎮今日該類的次數同步退一格。
 *   · 刪除今日（dateKey === todayKey）該 type 最新的一筆 log
 *   · 當日該 type 的進度 count 減 1（下限 0）
 *   · 嚴禁回收已發放的建築：granted / rewarded 旗標、待蓋背包、金幣一律不動
 *
 * @param {string} type 類別代號
 * @param {string} [todayKey]
 * @returns {Promise<{ok: boolean, count: number}>}
 */
export async function decrementTodayRecord(type, todayKey = localDateKey()) {
  // ★ 1. 今日該 type 最新的一筆紀錄
  const rows = await getLogsByDate(todayKey);
  const todayLogs = (Array.isArray(rows) ? rows : [])
    .filter((row) => row && row.dateKey === todayKey && row.type === type)
    .sort((a, b) => (Number(b.time_stamp) || 0) - (Number(a.time_stamp) || 0));
  const latest = todayLogs[0];
  if (!latest || latest.id === undefined || latest.id === null) {
    return { ok: false, count: 0 };
  }

  // ★ 2. 刪除該筆紀錄
  await deleteLog(latest.id);

  // ★ 3. 進度 count 減 1（下限 0）；granted / rewarded / 背包 / 金幣完全不動
  const row = await getProgress(todayKey, type);
  const current = row ? (Number(row.current_count) || 0) : 0;
  const nextCount = Math.max(0, current - 1);
  if (row) {
    await putProgress({
      ...row,
      current_count: nextCount,
      updatedAt: Date.now(),
    });
  }

  return { ok: true, count: nextCount };
}

/**
 * 取得目前待放置的建築數量（Phase 1 只顯示倉庫數量；Phase 2 才上棋盤）。
 */
export async function getPendingCount() {
  const items = await getPendingWarehouse();
  return items.length;
}
