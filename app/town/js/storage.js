/**
 * storage.js — 銀髮生活城市：唯一資料存取層（IndexedDB）
 * ---------------------------------------------------------------------------
 * ★ 全專案只有這個檔案可以碰 indexedDB。其他模組一律透過這裡的 API 存取。
 *
 * Stores（8 個）：
 *   logs            每一筆生活紀錄
 *   grid            7×7 棋盤上的建築（複合主鍵 ['row','col']）
 *   presets         歷史快捷項目 + 藥品方案
 *   progressBuffer  當日進度緩衝（複合主鍵 ['dateKey','type']）
 *   friends         朋友 NPC
 *   warehouse       待放置建築
 *   collection      已退休的 Lv.4 永久收藏
 *   meta            金幣、設定、里程碑、schema 版本
 *
 * 完整 schema 見 DATA_SCHEMA.md。
 * ========================================================================= */

import { APP, COIN_RULES, DEFAULT_THEME_ID, GRID_SIZE } from './config.js';
import { localDateKey } from './date.js';

export const STORES = {
  LOGS: 'logs',
  GRID: 'grid',
  PRESETS: 'presets',
  PROGRESS: 'progressBuffer',
  FRIENDS: 'friends',
  WAREHOUSE: 'warehouse',
  COLLECTION: 'collection',
  META: 'meta',
};

/** 匯出時的 store 順序（固定，方便 diff） */
export const STORE_ORDER = [
  STORES.LOGS, STORES.GRID, STORES.PRESETS, STORES.PROGRESS,
  STORES.FRIENDS, STORES.WAREHOUSE, STORES.COLLECTION, STORES.META,
];

let _dbPromise = null;

/* ---------------------------------------------------------------------------
   開啟資料庫
   ------------------------------------------------------------------------- */
export function getDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(APP.dbName, APP.schemaVersion);

    req.onupgradeneeded = (event) => {
      const db = req.result;
      const tx = req.transaction;

      /** 已存在就取用，不存在就建立 */
      const ensure = (name, options, build) => {
        let store;
        if (db.objectStoreNames.contains(name)) {
          store = tx.objectStore(name);
        } else {
          store = db.createObjectStore(name, options);
        }
        if (build) build(store, db);
        return store;
      };

      /** 索引已存在就不重建（避免 upgrade 報錯） */
      const index = (store, name, keyPath, options) => {
        if (!store.indexNames.contains(name)) store.createIndex(name, keyPath, options);
      };

      ensure(STORES.LOGS, { keyPath: 'id', autoIncrement: true }, (s) => {
        index(s, 'by_date', 'dateKey');
        index(s, 'by_type', 'type');
        index(s, 'by_type_date', ['type', 'dateKey']);
        index(s, 'by_time', 'time_stamp');
        index(s, 'by_type_time', ['type', 'time_stamp']);
      });

      ensure(STORES.GRID, { keyPath: ['row', 'col'] }, (s) => {
        index(s, 'by_type_level', ['type', 'level']);
        index(s, 'by_level', 'level');
        index(s, 'by_placed', 'placedAt');
      });

      ensure(STORES.PRESETS, { keyPath: 'id', autoIncrement: true }, (s) => {
        index(s, 'by_type_name', ['type', 'normalizedName']);
        index(s, 'by_type_count', ['type', 'count']);
        index(s, 'by_type_dailyCount', ['type', 'dailyCount']);
      });

      ensure(STORES.PROGRESS, { keyPath: ['dateKey', 'type'] }, (s) => {
        index(s, 'by_date', 'dateKey');
        index(s, 'by_type_date', ['type', 'dateKey']);
      });

      ensure(STORES.FRIENDS, { keyPath: 'id' }, (s) => {
        index(s, 'by_unlocked', 'unlocked');
      });

      ensure(STORES.WAREHOUSE, { keyPath: 'id', autoIncrement: true }, (s) => {
        index(s, 'by_placed', 'placed');
      });

      ensure(STORES.COLLECTION, { keyPath: 'id', autoIncrement: true });

      ensure(STORES.META, { keyPath: 'key' });
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB 升級被其他分頁阻擋，請關閉其他分頁後重試。'));
  });
  return _dbPromise;
}

/* ---------------------------------------------------------------------------
   交易封裝
   ------------------------------------------------------------------------- */
/**
 * 執行一個交易。
 * @param {string|string[]} storeNames
 * @param {'readonly'|'readwrite'} mode
 * @param {(stores: object) => any} work 同步函式；回傳值會在交易完成後 resolve
 * @returns {Promise<any>}
 */
export function runTx(storeNames, mode, work) {
  const names = Array.isArray(storeNames) ? storeNames : [storeNames];
  return getDB().then((db) => new Promise((resolve, reject) => {
    let t;
    try {
      t = db.transaction(names, mode);
    } catch (err) {
      reject(err);
      return;
    }
    const stores = {};
    for (const n of names) stores[n] = t.objectStore(n);

    let result;
    let failed = null;
    try {
      const r = work(stores);
      if (r && typeof r.then === 'function') {
        r.then((v) => { result = v; }, (e) => { failed = e; });
      } else {
        result = r;
      }
    } catch (err) {
      failed = err;
      try { t.abort(); } catch { /* 已在中止中 */ }
    }

    t.oncomplete = () => (failed ? reject(failed) : resolve(result));
    t.onerror = () => reject(failed || t.error);
    t.onabort = () => reject(failed || t.error || new Error('交易被中止'));
  }));
}

/** 把一個 request 包成 Promise */
function reqP(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/* ---------------------------------------------------------------------------
   meta / profile / settings
   ------------------------------------------------------------------------- */
export async function getMeta(key, fallback = null) {
  const row = await runTx(STORES.META, 'readonly', (s) => reqP(s[STORES.META].get(key)));
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  await runTx(STORES.META, 'readwrite', (s) => reqP(s[STORES.META].put({ key, value })));
  return value;
}

const DEFAULT_PROFILE = {
  coins: 0,          // 可花費金幣（主題館餘額）—— 購買主題時會減少
  totalCoins: 0,     // ★ 歷史累計金幣（只增不減）—— 里程碑一律看這個
  cityName: '',      // ★ 城鎮自訂名稱（留空 = 顯示預設「我的城市」）
  // ★ 城市場景背景（見 js/backgrounds.js）
  background: 'paper',           // 目前使用的場景背景 id
  unlockedBackgrounds: ['paper'], // 已解鎖的場景背景 id 清單
  lastActiveDateKey: null,
  installedAt: 0,
  schemaVersion: APP.schemaVersion,
};

/** ★ 免費場景背景 id（相容舊存檔時自動補齊，見 js/backgrounds.js） */
const DEFAULT_BACKGROUND_ID = 'paper';

export async function getProfile() {
  const p = await getMeta('profile', null);
  const merged = { ...DEFAULT_PROFILE, ...(p || {}) };
  // ★ 相容舊存檔：totalEarned → totalCoins
  if (p && p.totalEarned != null && merged.totalCoins === 0) {
    merged.totalCoins = Number(p.totalEarned) || 0;
  }
  delete merged.totalEarned;
  // ★ 相容舊存檔：場景背景清單一律補上免費的 'paper'（且不共用同一個陣列參考）
  const unlockedBg = Array.isArray(merged.unlockedBackgrounds) ? [...merged.unlockedBackgrounds] : [];
  if (!unlockedBg.includes(DEFAULT_BACKGROUND_ID)) unlockedBg.unshift(DEFAULT_BACKGROUND_ID);
  merged.unlockedBackgrounds = unlockedBg;
  if (typeof merged.background !== 'string' || !merged.background) {
    merged.background = DEFAULT_BACKGROUND_ID;
  }
  return merged;
}

/** 更新 profile（淺合併） */
export async function updateProfile(patch) {
  const cur = await getProfile();
  const next = { ...cur, ...patch };
  delete next.totalEarned;
  await setMeta('profile', next);
  return next;
}

/**
 * ★ 城鎮自訂名稱（存於 meta.profile.cityName）。
 * @returns {Promise<string>} 未命名時回傳空字串（畫面顯示預設「我的城市」）
 */
export async function getCityName() {
  const p = await getProfile();
  return typeof p.cityName === 'string' ? p.cityName.trim() : '';
}

/**
 * ★ 設定城鎮名稱（自動 trim + 上限 12 字；留空 = 恢復預設名稱）。
 * @param {string} name
 * @returns {Promise<string>} 實際儲存的名稱
 */
export async function setCityName(name) {
  const clean = String(name ?? '').trim().slice(0, 12);
  await updateProfile({ cityName: clean });
  return clean;
}

/**
 * 加金幣（★ 雙軌：coins 與 totalCoins 同時增加）。
 * @param {number} amount
 * @returns {Promise<{coins:number, totalCoins:number}>}
 */
export async function addCoins(amount) {
  return runTx(STORES.META, 'readwrite', async (s) => {
    const cur = await reqP(s[STORES.META].get('profile'));
    const raw = cur ? cur.value : {};
    const profile = {
      ...DEFAULT_PROFILE,
      ...raw,
      totalCoins: Number(raw.totalCoins ?? raw.totalEarned ?? 0) || 0,
    };
    delete profile.totalEarned;
    const gain = Math.max(0, Number(amount) || 0);
    profile.coins = Math.max(0, (Number(profile.coins) || 0) + gain);
    profile.totalCoins = Math.max(0, (Number(profile.totalCoins) || 0) + gain);
    await reqP(s[STORES.META].put({ key: 'profile', value: profile }));
    return { coins: profile.coins, totalCoins: profile.totalCoins };
  });
}

/* ---------------------------------------------------------------------------
   ★ 主題包狀態
   ------------------------------------------------------------------------- */

/** 目前使用的主題 id（預設 'kinmen'） */
export async function getActiveTheme() {
  const id = await getMeta('activeTheme', DEFAULT_THEME_ID);
  return typeof id === 'string' && id ? id : DEFAULT_THEME_ID;
}

/** 切換主題（只改 activeTheme，資料不動 → 畫面即時反映） */
export async function setActiveTheme(themeId) {
  await setMeta('activeTheme', themeId);
  return themeId;
}

/** 已解鎖（免費或已購買）的主題 id 清單 */
export async function getUnlockedThemes() {
  const list = await getMeta('unlockedThemes', [DEFAULT_THEME_ID]);
  if (!Array.isArray(list) || !list.length) return [DEFAULT_THEME_ID];
  return list;
}

/**
 * ★ 購買主題：扣 `coins` ＋ 把主題 id 寫入 `unlockedThemes`，
 * **同一個交易**裡完成（失敗整筆回滾，不會「扣了錢沒買到」）。
 *
 * ★ `totalCoins` **完全不動** → 里程碑（稱號）不會倒退。
 *
 * @param {string} themeId
 * @param {number} cost
 * @returns {Promise<{ok:boolean, reason?:string, coins?:number, totalCoins?:number}>}
 */
export async function purchaseTheme(themeId, cost) {
  return runTx(STORES.META, 'readwrite', async (s) => {
    const cur = await reqP(s[STORES.META].get('profile'));
    const raw = cur ? cur.value : {};
    const profile = {
      ...DEFAULT_PROFILE,
      ...raw,
      totalCoins: Number(raw.totalCoins ?? raw.totalEarned ?? 0) || 0,
    };
    delete profile.totalEarned;

    const price = Math.max(0, Number(cost) || 0);
    const coins = Number(profile.coins) || 0;
    if (coins < price) {
      return { ok: false, reason: 'not-enough', coins, totalCoins: profile.totalCoins };
    }

    const unlockedRaw = await reqP(s[STORES.META].get('unlockedThemes'));
    const unlocked = Array.isArray(unlockedRaw?.value) && unlockedRaw.value.length
      ? [...unlockedRaw.value]
      : [DEFAULT_THEME_ID];
    if (!unlocked.includes(themeId)) unlocked.push(themeId);

    profile.coins = coins - price;
    // ★ totalCoins 不變（里程碑只看累計值）
    await reqP(s[STORES.META].put({ key: 'profile', value: profile }));
    await reqP(s[STORES.META].put({ key: 'unlockedThemes', value: unlocked }));

    return {
      ok: true, coins: profile.coins, totalCoins: profile.totalCoins, unlockedThemes: unlocked,
    };
  });
}

/* ---------------------------------------------------------------------------
   ★ 場景背景（背景 id 存在 meta.profile.background）
   ------------------------------------------------------------------------- */

/** 目前使用的場景背景 id（預設 'paper'） */
export async function getActiveBackground() {
  const p = await getProfile();
  return p.background || DEFAULT_BACKGROUND_ID;
}

/** 切換場景背景（只改 background，不動金幣） */
export async function setActiveBackground(backgroundId) {
  const id = String(backgroundId || DEFAULT_BACKGROUND_ID);
  await updateProfile({ background: id });
  return id;
}

/**
 * ★ 購買場景背景：扣 `coins` ＋ 把背景 id 寫入 `unlockedBackgrounds`，
 * **同一個交易**裡完成（失敗整筆回滾，不會「扣了錢沒買到」）。
 *
 * ★ `totalCoins` **完全不動** → 里程碑（稱號）不會倒退。
 *
 * @param {string} backgroundId
 * @param {number} cost
 * @returns {Promise<{ok:boolean, reason?:string, need?:number, coins?:number, totalCoins?:number}>}
 */
export async function purchaseBackground(backgroundId, cost) {
  return runTx(STORES.META, 'readwrite', async (s) => {
    const cur = await reqP(s[STORES.META].get('profile'));
    const raw = cur ? cur.value : {};
    const profile = {
      ...DEFAULT_PROFILE,
      ...raw,
      totalCoins: Number(raw.totalCoins ?? raw.totalEarned ?? 0) || 0,
    };
    delete profile.totalEarned;

    const price = Math.max(0, Number(cost) || 0);
    const coins = Number(profile.coins) || 0;

    const unlocked = Array.isArray(profile.unlockedBackgrounds)
      ? [...profile.unlockedBackgrounds]
      : [DEFAULT_BACKGROUND_ID];
    if (!unlocked.includes(DEFAULT_BACKGROUND_ID)) unlocked.unshift(DEFAULT_BACKGROUND_ID);

    // ★ 已解鎖者不重複收費（避免重複點擊造成二次扣款）
    if (unlocked.includes(backgroundId)) {
      profile.background = backgroundId;
      await reqP(s[STORES.META].put({ key: 'profile', value: profile }));
      return {
        ok: true, alreadyOwned: true, coins,
        totalCoins: profile.totalCoins, unlockedBackgrounds: unlocked, background: backgroundId,
      };
    }

    if (coins < price) {
      return {
        ok: false,
        reason: 'not-enough',
        need: price - coins,
        coins,
        totalCoins: profile.totalCoins,
      };
    }

    unlocked.push(backgroundId);

    profile.coins = coins - price;
    profile.unlockedBackgrounds = unlocked;
    profile.background = backgroundId;   // ★ 購買後立即成為使用中的背景
    // ★ totalCoins 不變（里程碑只看累計值）
    await reqP(s[STORES.META].put({ key: 'profile', value: profile }));

    return {
      ok: true,
      coins: profile.coins,
      totalCoins: profile.totalCoins,
      unlockedBackgrounds: unlocked,
      background: backgroundId,
    };
  });
}

/* ---------------------------------------------------------------------------
   ★ 棋盤（grid）
   ------------------------------------------------------------------------- */
export async function getGrid() {
  return runTx(STORES.GRID, 'readonly', (s) => reqP(s[STORES.GRID].getAll()));
}

/** 放入／更新一格（★ 只存 { row, col, type, level, ... }，不存圖片路徑或名稱） */
export async function putGridCell(cell) {
  await runTx(STORES.GRID, 'readwrite', (s) => reqP(s[STORES.GRID].put(cell)));
  return cell;
}

/** 移除一格 */
export async function removeGridCell(row, col) {
  await runTx(STORES.GRID, 'readwrite', (s) => reqP(s[STORES.GRID].delete([row, col])));
  return true;
}

/** 取得一格 */
export async function getGridCell(row, col) {
  const cell = await runTx(STORES.GRID, 'readonly', (s) => reqP(s[STORES.GRID].get([row, col])));
  return cell || null;
}

/**
 * ★ 搬家／互換（單一原子交易）。
 *
 * · 目標是空地 → **move**：把建築搬到目標格
 * · 目標有建築 → **swap**：兩棟直接互換位置（49 格全滿時也能自由佈置）
 * · 同一格 → 不動作
 *
 * 全程在同一個交易內完成 → 不會出現「搬了一半」的狀態。
 *
 * @param {{row:number,col:number}} fromPos
 * @param {{row:number,col:number}} toPos
 * @returns {Promise<{ok:boolean, mode?:'move'|'swap', reason?:string}>}
 */
export async function moveOrSwapBuilding(fromPos, toPos) {
  const fr = Number(fromPos?.row);
  const fc = Number(fromPos?.col);
  const tr = Number(toPos?.row);
  const tc = Number(toPos?.col);

  if (![fr, fc, tr, tc].every(Number.isInteger)) return { ok: false, reason: 'invalid' };
  // ★ 座標範圍 0..GRID_SIZE-1（7×7 = 49 格）
  if (fr < 0 || fr >= GRID_SIZE || fc < 0 || fc >= GRID_SIZE
    || tr < 0 || tr >= GRID_SIZE || tc < 0 || tc >= GRID_SIZE) {
    return { ok: false, reason: 'out-of-range' };
  }
  if (fr === tr && fc === tc) return { ok: false, reason: 'same-cell' };

  return runTx(STORES.GRID, 'readwrite', async (s) => {
    const p = (request) => new Promise((res, rej) => {
      request.onsuccess = () => res(request.result);
      request.onerror = () => rej(request.error);
    });

    const from = await p(s[STORES.GRID].get([fr, fc]));
    if (!from) return { ok: false, reason: 'no-source' };
    const target = await p(s[STORES.GRID].get([tr, tc]));

    if (!target) {
      // ── move ──
      await p(s[STORES.GRID].delete([fr, fc]));
      await p(s[STORES.GRID].put({ ...from, row: tr, col: tc }));
      return { ok: true, mode: 'move' };
    }

    // ── swap ──
    await p(s[STORES.GRID].put({ ...from, row: tr, col: tc }));
    await p(s[STORES.GRID].put({ ...target, row: fr, col: fc }));
    return { ok: true, mode: 'swap' };
  });
}

/* ---------------------------------------------------------------------------
   ★ 合併單一組（原子交易）
   ------------------------------------------------------------------------- */
/**
 * ★ 合併「一組」的其中 1 對建築（方案 B：選擇合併）。
 *
 * 規則：同一 (type, level) 的兩棟 → 較早放置的那棟移除、較晚的那棟升一級；
 *      同時發放金幣（**雙軌**：coins 與 totalCoins 一起加）。
 *
 * ★ 全程在**同一個交易**（grid + meta）內完成 → 不會出現「升級了但沒發幣」
 *   或「發了幣但沒升級」的半套狀態。
 *
 * @param {string} type  類別代號（medicine / water / vault / garden / social / wellness）
 * @param {number} level 目前等級（1～3；Lv.4 不可再合併）
 * @returns {Promise<{ok:boolean, reason?:string, coins?:number, row?:number, col?:number, level?:number}>}
 */
export async function mergeOnePair(type, level) {
  const lv = Number(level);
  if (!type || !Number.isInteger(lv) || lv < 1) return { ok: false, reason: 'invalid' };

  return runTx([STORES.GRID, STORES.META], 'readwrite', async (s) => {
    const p = (request) => new Promise((res, rej) => {
      request.onsuccess = () => res(request.result);
      request.onerror = () => rej(request.error);
    });

    const all = await p(s[STORES.GRID].getAll());
    const list = all
      .filter((c) => c && c.type === type && Number(c.level) === lv)
      .sort((a, b) => (a.placedAt || 0) - (b.placedAt || 0));
    if (list.length < 2) return { ok: false, reason: 'not-enough' };

    const a = list[0];        // 較早放置 → 移除
    const b = list[1];        // 較晚放置 → 留下並升級
    const newLevel = lv + 1;

    await p(s[STORES.GRID].delete([a.row, a.col]));
    await p(s[STORES.GRID].put({
      ...b,
      level: newLevel,
      mergedCount: (Number(b.mergedCount) || 0) + 1,
      placedAt: Date.now(),
    }));

    // ── 金幣（雙軌：coins 與 totalCoins 同時增加）──
    const cur = await p(s[STORES.META].get('profile'));
    const raw = cur ? cur.value : {};
    const profile = {
      ...DEFAULT_PROFILE,
      ...raw,
      totalCoins: Number(raw.totalCoins ?? raw.totalEarned ?? 0) || 0,
    };
    delete profile.totalEarned;
    const gain = Math.max(0, Number(COIN_RULES.merge?.[lv]) || 0);
    profile.coins = Math.max(0, (Number(profile.coins) || 0) + gain);
    profile.totalCoins = Math.max(0, (Number(profile.totalCoins) || 0) + gain);
    await p(s[STORES.META].put({ key: 'profile', value: profile }));

    return { ok: true, coins: gain, row: b.row, col: b.col, type, level: newLevel };
  });
}

/* ---------------------------------------------------------------------------
   ★ 延後服藥提醒（Phase 2.5）
   ------------------------------------------------------------------------- */
/** 讀取延後提醒狀態 */
export async function getMedicineSnooze() {
  const v = await getMeta('medicineSnooze', null);
  if (!v || typeof v !== 'object' || !v.snoozeUntil) return null;
  return v;
}

/** 寫入延後提醒狀態 */
export async function setMedicineSnooze(snooze) {
  await setMeta('medicineSnooze', snooze);
  return snooze;
}

/** 清除延後提醒狀態 */
export async function clearMedicineSnooze() {
  await setMeta('medicineSnooze', null);
  return true;
}

export async function getSettings() {
  return getMeta('settings', { soundOn: true, voiceOn: true, showTutorial: true });
}

export async function updateSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  await setMeta('settings', next);
  return next;
}

/* ---------------------------------------------------------------------------
   logs
   ------------------------------------------------------------------------- */
/** 新增一筆紀錄。回傳含 id 的完整紀錄 */
export async function addLog(log) {
  const now = Date.now();
  const record = {
    type: log.type,
    itemName: log.itemName,
    normalizedName: log.normalizedName ?? log.itemName,
    amount: log.amount ?? null,
    note: log.note ?? '',
    time_stamp: log.time_stamp ?? now,
    dateKey: log.dateKey ?? localDateKey(new Date(log.time_stamp ?? now)),
    source: log.source ?? 'manual',
    counted: log.counted !== false,
    isDuplicateGuard: Boolean(log.isDuplicateGuard),
    createdAt: now,
  };
  const id = await runTx(STORES.LOGS, 'readwrite', (s) => reqP(s[STORES.LOGS].add(record)));
  return { ...record, id };
}

export async function getLogsByDate(dateKey) {
  const rows = await runTx(STORES.LOGS, 'readonly', (s) =>
    reqP(s[STORES.LOGS].index('by_date').getAll(dateKey)));
  return rows.sort((a, b) => b.time_stamp - a.time_stamp);
}

export async function getLogsByType(type, limit = 100) {
  const rows = await runTx(STORES.LOGS, 'readonly', (s) =>
    reqP(s[STORES.LOGS].index('by_type').getAll(type)));
  return rows.sort((a, b) => b.time_stamp - a.time_stamp).slice(0, limit);
}

/**
 * ★ 防呆核心：取「同大類」最近一筆已儲存紀錄。
 * 用 'by_type_time' 索引 + 反向游標 → 直接拿到最新一筆。
 */
export async function getLastLogOfType(type) {
  return runTx(STORES.LOGS, 'readonly', (s) => new Promise((resolve, reject) => {
    const range = IDBKeyRange.bound([type, -Infinity], [type, Infinity]);
    const req = s[STORES.LOGS].index('by_type_time').openCursor(range, 'prev');
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => reject(req.error);
  }));
}

export async function deleteLog(id) {
  await runTx(STORES.LOGS, 'readwrite', (s) => reqP(s[STORES.LOGS].delete(id)));
  return true;
}

export async function getAllLogs() {
  return runTx(STORES.LOGS, 'readonly', (s) => reqP(s[STORES.LOGS].getAll()));
}

/* ---------------------------------------------------------------------------
   progressBuffer
   ------------------------------------------------------------------------- */
export async function getProgress(dateKey, type) {
  const row = await runTx(STORES.PROGRESS, 'readonly', (s) =>
    reqP(s[STORES.PROGRESS].get([dateKey, type])));
  return row || null;
}

export async function getProgressByDate(dateKey) {
  const rows = await runTx(STORES.PROGRESS, 'readonly', (s) =>
    reqP(s[STORES.PROGRESS].index('by_date').getAll(dateKey)));
  return rows;
}

export async function putProgress(row) {
  await runTx(STORES.PROGRESS, 'readwrite', (s) => reqP(s[STORES.PROGRESS].put(row)));
  return row;
}

export async function putProgressMany(rows) {
  await runTx(STORES.PROGRESS, 'readwrite', (s) =>
    Promise.all(rows.map((r) => reqP(s[STORES.PROGRESS].put(r)))));
  return rows;
}

/** 刪除 dateKey 之前的進度列（保留 30 天） */
export async function pruneProgress(beforeDateKey) {
  return runTx(STORES.PROGRESS, 'readwrite', (s) => new Promise((resolve, reject) => {
    const range = IDBKeyRange.upperBound(beforeDateKey, true);
    const req = s[STORES.PROGRESS].index('by_date').openCursor(range);
    let removed = 0;
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) { resolve(removed); return; }
      cursor.delete();
      removed += 1;
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  }));
}

/* ---------------------------------------------------------------------------
   presets（含藥品方案）
   ------------------------------------------------------------------------- */
/**
 * 取某類別的所有 preset。
 *
 * ★ 注意：`by_type_name` 是**複合索引** `['type', 'normalizedName']`，
 *   不能用 `getAll(type)`（單一 key 對複合索引不合法）。
 *   要用「範圍」把 type 固定、第一個欄位用 [type] 起、['type', []] 訖
 *   （IndexedDB 的 key 排序中，陣列排在字串之後，所以 [type, []] 會涵蓋所有字串）。
 */
export async function getPresetsByType(type) {
  const range = IDBKeyRange.bound([type], [type, []], false, false);
  const rows = await runTx(STORES.PRESETS, 'readonly', (s) =>
    reqP(s[STORES.PRESETS].index('by_type_name').getAll(range)));
  return rows;
}

/** 找一筆 preset（by type + normalizedName） */
export async function findPreset(type, normalizedName) {
  const row = await runTx(STORES.PRESETS, 'readonly', (s) =>
    reqP(s[STORES.PRESETS].index('by_type_name').get([type, normalizedName])));
  return row || null;
}

/** 新增或更新一筆 preset */
export async function putPreset(preset) {
  const id = await runTx(STORES.PRESETS, 'readwrite', (s) => reqP(s[STORES.PRESETS].put(preset)));
  return { ...preset, id };
}

export async function getAllPresets() {
  return runTx(STORES.PRESETS, 'readonly', (s) => reqP(s[STORES.PRESETS].getAll()));
}

/* ---------------------------------------------------------------------------
   warehouse（待放置建築）
   ------------------------------------------------------------------------- */
export async function addWarehouseItem(item) {
  const record = {
    type: item.type,
    level: item.level ?? 1,
    grantedAt: item.grantedAt ?? Date.now(),
    sourceLogId: item.sourceLogId ?? null,
    // ★ 0 = 待放置 / 1 = 已放置。
    //   IndexedDB 的 key 不能是 boolean（會丟 DataError），所以用數字。
    placed: 0,
  };
  const id = await runTx(STORES.WAREHOUSE, 'readwrite', (s) => reqP(s[STORES.WAREHOUSE].add(record)));
  return { ...record, id };
}

export async function getPendingWarehouse() {
  const rows = await runTx(STORES.WAREHOUSE, 'readonly', (s) =>
    reqP(s[STORES.WAREHOUSE].index('by_placed').getAll(0)));
  return rows.sort((a, b) => a.grantedAt - b.grantedAt);
}

/**
 * ★ 取「全部」倉庫建築（含已放置的）。
 * 生活紀錄時間軸要統計「今天新增了幾棟建築」→ 需要看已放置的產出時間。
 * @returns {Promise<Array<object>>}
 */
export async function getAllWarehouse() {
  const rows = await runTx(STORES.WAREHOUSE, 'readonly', (s) =>
    reqP(s[STORES.WAREHOUSE].getAll()));
  return rows.sort((a, b) => (a.grantedAt || 0) - (b.grantedAt || 0));
}

export async function markWarehousePlaced(id) {
  const cur = await runTx(STORES.WAREHOUSE, 'readonly', (s) => reqP(s[STORES.WAREHOUSE].get(id)));
  if (!cur) return null;
  const next = { ...cur, placed: 1, placedAt: Date.now() };
  await runTx(STORES.WAREHOUSE, 'readwrite', (s) => reqP(s[STORES.WAREHOUSE].put(next)));
  return next;
}

/* ---------------------------------------------------------------------------
   collection（已退休的 Lv.4 永久收藏）
   ------------------------------------------------------------------------- */
export async function addCollectionItem(item) {
  const record = {
    type: item.type,
    level: item.level ?? 4,
    retiredAt: item.retiredAt ?? Date.now(),
    coinReward: item.coinReward ?? 0,
    sourceLogId: item.sourceLogId ?? null,
  };
  const id = await runTx(STORES.COLLECTION, 'readwrite', (s) => reqP(s[STORES.COLLECTION].add(record)));
  return { ...record, id };
}

export async function getCollection() {
  return runTx(STORES.COLLECTION, 'readonly', (s) => reqP(s[STORES.COLLECTION].getAll()));
}

/* ---------------------------------------------------------------------------
   friends
   ------------------------------------------------------------------------- */
export async function getFriends() {
  return runTx(STORES.FRIENDS, 'readonly', (s) => reqP(s[STORES.FRIENDS].getAll()));
}

export async function getUnlockedFriends() {
  // ★ IndexedDB 的 key 不能是 boolean → unlocked 用 0/1 表示
  const rows = await runTx(STORES.FRIENDS, 'readonly', (s) =>
    reqP(s[STORES.FRIENDS].index('by_unlocked').getAll(1)));
  return rows;
}

export async function putFriend(friend) {
  await runTx(STORES.FRIENDS, 'readwrite', (s) => reqP(s[STORES.FRIENDS].put(friend)));
  return friend;
}

/**
 * ★ 刪除一位朋友（只刪 friends store 的那一筆）。
 * 注意：**不動 logs**（歷史紀錄要留著），也不動 presets / progressBuffer。
 * @param {string} id 朋友 id
 * @returns {Promise<boolean>} 是否真的刪掉了
 */
export async function deleteFriend(id) {
  const before = await runTx(STORES.FRIENDS, 'readonly', (s) => reqP(s[STORES.FRIENDS].get(id)));
  if (!before) return false;
  await runTx(STORES.FRIENDS, 'readwrite', (s) => reqP(s[STORES.FRIENDS].delete(id)));
  return true;
}

/* ---------------------------------------------------------------------------
   匯出 / 匯入
   ------------------------------------------------------------------------- */
/** 匯出整個資料庫為可攜 JSON */
export async function exportAll() {
  const stores = {};
  const counts = {};
  for (const name of STORE_ORDER) {
    const rows = await runTx(name, 'readonly', (s) => reqP(s[name].getAll()));
    stores[name] = rows;
    counts[name] = rows.length;
  }
  return {
    format: APP.exportFormat,
    schemaVersion: APP.schemaVersion,
    exportedAt: Date.now(),
    app: { name: APP.name, version: APP.version },
    counts,
    stores,
  };
}

/**
 * 匯入備份。
 * @param {object} data 匯出檔案的內容
 * @param {'replace'|'merge'} mode
 */
export async function importAll(data, mode = 'replace') {
  if (!data || data.format !== APP.exportFormat) {
    throw new Error('這不是「銀髮生活城市」的備份檔案。');
  }
  if (Number(data.schemaVersion) > APP.schemaVersion) {
    throw new Error('這個備份檔是新版建立的，請先更新 App 再匯入。');
  }
  const stores = data.stores || {};

  await runTx(STORE_ORDER, 'readwrite', async (s) => {
    if (mode === 'replace') {
      for (const name of STORE_ORDER) {
        await reqP(s[name].clear());
      }
    }
    for (const name of STORE_ORDER) {
      const rows = Array.isArray(stores[name]) ? stores[name] : [];
      for (const row of rows) {
        if (mode === 'merge' && name === STORES.LOGS && row.id != null) {
          const exists = await reqP(s[name].get(row.id));
          if (exists) continue;   // 合併模式以 id 去重
        }
        try {
          await reqP(s[name].put(row));
        } catch (err) {
          // autoIncrement 的 store 在匯入時 id 衝突 → 讓 DB 重新編號
          const copy = { ...row };
          delete copy.id;
          await reqP(s[name].put(copy));
        }
      }
    }
  });

  return true;
}

/** 清空所有資料（設定頁的「清除全部資料」） */
export async function clearAll() {
  await runTx(STORE_ORDER, 'readwrite', async (s) => {
    for (const name of STORE_ORDER) {
      await reqP(s[name].clear());
    }
  });
  return true;
}

/**
 * 請求持久化儲存（避免瀏覽器在空間不足時自動清除）。
 * @returns {Promise<boolean>} 是否已取得持久化權限
 */
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch { /* 不支援就略過 */ }
  return false;
}
