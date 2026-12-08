/**
 * presets.js — 歷史快捷項目 + 藥品方案
 * ---------------------------------------------------------------------------
 * 1. 快捷前 3 名：每個類別最常輸入的 3 個項目，一點即成。
 * 2. 藥品方案：擴充於同一張 presets 表（dailyCount / courseDays / startDate），
 *    支援「短期處方（三餐 3 日份）」與「長期藥（無期限）」兩種模板。
 *
 * 本模組不直接寫資料庫，一律透過 storage.js 的 API。
 * ========================================================================= */

import { getCategory, MEDICATION_LIMITS, deriveReminderTimes } from './config.js';
import { localDateKey, addDays, dayIndex } from './date.js';
import {
  getPresetsByType, findPreset, putPreset, getAllPresets,
} from './storage.js';

/* ---------------------------------------------------------------------------
   名稱正規化
   ------------------------------------------------------------------------- */
/**
 * 正規化項目名稱，讓「降血壓藥」與「降血壓 藥」視為同一項。
 * @param {string} s
 * @returns {string}
 */
export function normalizeName(s) {
  return String(s ?? '')
    .trim()
    // 全形英數與標點 → 半形
    .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    // 全形空格
    .replace(/　/g, ' ')
    // 去掉所有空白
    .replace(/\s+/g, '')
    .toLowerCase();
}

/* ---------------------------------------------------------------------------
   快捷前 3 名
   ------------------------------------------------------------------------- */
/**
 * 取某類別最常輸入的 n 個項目。
 * 排序：count 由大到小；count 相同時 lastUsedAt 由大到小。
 *
 * 索引 'by_type_count' 只排序 count，所以取前 5 筆候選後在記憶體做次排序。
 *
 * @param {string} type
 * @param {number} [n=3]
 * @returns {Promise<Array<{id:number,type:string,itemName:string,count:number,lastUsedAt:number}>>}
 */
export async function getTopPresets(type, n = 3) {
  const candidates = await getPresetsByType(type);
  if (!candidates.length) return [];
  candidates.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return (b.lastUsedAt || 0) - (a.lastUsedAt || 0);
  });
  return candidates.slice(0, n);
}

/**
 * 記錄一次使用 → 計數 +1、更新 lastUsedAt。
 * 已存在就累加，不存在就新建。
 *
 * @param {string} type
 * @param {string} itemName
 * @param {object} [regimen] 藥品方案欄位（只有 medicine 會帶）
 * @returns {Promise<object>} 更新後的 preset
 */
export async function touchPreset(type, itemName, regimen = null) {
  const normalizedName = normalizeName(itemName);
  const existing = await findPreset(type, normalizedName);
  const now = Date.now();

  if (existing) {
    const next = {
      ...existing,
      count: (Number(existing.count) || 0) + 1,
      lastUsedAt: now,
      // 藥品方案欄位：只在有提供時才覆蓋，避免一般紀錄把方案洗掉
      ...(regimen ? {
        dailyCount: regimen.dailyCount ?? existing.dailyCount ?? null,
        courseDays: regimen.courseDays !== undefined ? regimen.courseDays : (existing.courseDays ?? null),
        startDate: regimen.startDate ?? existing.startDate ?? null,
      } : {}),
    };
    return putPreset(next);
  }

  return putPreset({
    type,
    itemName: String(itemName).trim(),
    normalizedName,
    count: 1,
    lastUsedAt: now,
    createdAt: now,
    dailyCount: regimen?.dailyCount ?? null,
    courseDays: regimen?.courseDays ?? null,
    startDate: regimen?.startDate ?? null,
    courseEndedAt: null,
  });
}

/* ---------------------------------------------------------------------------
   藥品方案
   ------------------------------------------------------------------------- */
/**
 * 判斷一個藥品方案是否「進行中」。
 *
 * 進行中 = type==='medicine' && dailyCount != null
 *          && (courseDays == null（長期藥） || startDate + courseDays >= todayKey)
 *
 * @param {object} preset
 * @param {string} todayKey 'YYYY-MM-DD'
 * @returns {boolean}
 */
export function isRegimenActive(preset, todayKey) {
  if (!preset || preset.type !== 'medicine') return false;
  if (preset.dailyCount == null) return false;
  if (preset.courseDays == null) return true;                       // 長期藥：無期限
  if (!preset.startDate) return true;                              // 沒有起始日 → 視為進行中
  // ★ 用日期字串比較（dayIndex），不受時區與時刻影響
  return dayIndex(todayKey) <= dayIndex(addDays(preset.startDate, preset.courseDays));
}

/**
 * 取得目前「進行中」的藥品方案。
 * @param {string} [todayKey]
 * @returns {Promise<Array<object>>}
 */
export async function getActiveRegimens(todayKey = localDateKey()) {
  const all = await getAllPresets();
  return all.filter((p) => isRegimenActive(p, todayKey));
}

/**
 * ★ 藥局當日 target 的動態計算。
 *
 * target = max(dailyCount of 所有進行中藥品方案)
 * 若沒有任何進行中方案 → 預設 2（需求修訂 2）
 *
 * @param {string} [todayKey]
 * @returns {Promise<number>}
 */
export async function computeMedicineTarget(todayKey = localDateKey()) {
  const active = await getActiveRegimens(todayKey);
  if (!active.length) return getCategory('medicine').target;
  return Math.max(...active.map((p) => Number(p.dailyCount) || 1));
}

/**
 * 療程到期檢查：把逾期的短期藥標記為結束（courseEndedAt），
 * 並從「進行中方案」移除。歷史紀錄與 presets 列一律保留。
 *
 * @param {string} [todayKey]
 * @returns {Promise<Array<object>>} 本次被標記為結束的方案
 */
export async function markExpiredCourses(todayKey = localDateKey()) {
  const all = await getAllPresets();
  const expired = [];
  for (const p of all) {
    if (p.type !== 'medicine') continue;
    if (p.dailyCount == null) continue;
    if (p.courseDays == null) continue;          // 長期藥永不結束
    if (!p.startDate) continue;
    if (p.courseEndedAt) continue;                // 已標記過
    const endKey = addDays(p.startDate, p.courseDays);
    if (dayIndex(todayKey) > dayIndex(endKey)) {
      const next = { ...p, courseEndedAt: Date.now() };
      await putPreset(next);
      expired.push(next);
    }
  }
  return expired;
}

/**
 * 建立／更新一個藥品方案。
 *
 * @param {object} params
 * @param {string} params.itemName 藥品名稱
 * @param {number} params.dailyCount 每日次數 1–4
 * @param {number|null} params.courseDays 療程天數 1–14，null = 無期限
 * @param {string} [params.startDate] 'YYYY-MM-DD'，預設今天
 * @returns {Promise<object>} preset
 */
export async function saveRegimen({ itemName, dailyCount, courseDays, startDate, reminderTimes }) {
  const { min: dMin, max: dMax } = MEDICATION_LIMITS.dailyCount;
  const { min: cMin, max: cMax } = MEDICATION_LIMITS.courseDays;

  const daily = Math.min(dMax, Math.max(dMin, Number(dailyCount) || 1));
  let course = null;
  if (courseDays !== null && courseDays !== undefined && courseDays !== '') {
    course = Math.min(cMax, Math.max(cMin, Number(courseDays) || 1));
  }
  const start = startDate || localDateKey();

  const normalizedName = normalizeName(itemName);
  const existing = await findPreset('medicine', normalizedName);
  const now = Date.now();

  // ★ 服藥時間：優先用傳入的；沒有就用「既有的」；再沒有就依 dailyCount 推導
  const times = Array.isArray(reminderTimes) && reminderTimes.length
    ? [...reminderTimes]
    : (Array.isArray(existing?.reminderTimes) && existing.reminderTimes.length
      ? [...existing.reminderTimes]
      : deriveReminderTimes(daily));

  const next = {
    ...(existing || {}),
    type: 'medicine',
    itemName: String(itemName).trim(),
    normalizedName,
    count: existing ? (Number(existing.count) || 0) : 0,
    lastUsedAt: existing?.lastUsedAt ?? now,
    createdAt: existing?.createdAt ?? now,
    dailyCount: daily,
    courseDays: course,
    startDate: start,
    reminderTimes: times,
    // 設定新方案 → 重新啟動療程
    courseEndedAt: null,
  };
  return putPreset(next);
}

/**
 * 取得藥品清單（進行中的方案 + 已結束的方案），供「吃另一種藥」視窗使用。
 * @param {string} [todayKey]
 */
export async function getMedicationList(todayKey = localDateKey()) {
  const all = (await getAllPresets()).filter((p) => p.type === 'medicine' && p.dailyCount != null);
  const active = [];
  const ended = [];
  for (const p of all) {
    if (isRegimenActive(p, todayKey)) active.push(p);
    else ended.push(p);
  }
  active.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  ended.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  return { active, ended };
}
