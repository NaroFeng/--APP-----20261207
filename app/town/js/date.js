/**
 * date.js — 本地日期與時間工具
 * ---------------------------------------------------------------------------
 * ★ 核心規則：日期一律使用「裝置本地時間」。
 *   · dateKey  = 'YYYY-MM-DD'（local）→ 用來分組「哪一天」
 *   · time_stamp = Date.now()（epoch ms）→ 用來算「差幾分鐘」
 *
 * ⚠️ 絕對不可用 toISOString().slice(0, 10) 產生 dateKey：
 *    那是 UTC，在台灣的早上 8 點前會算成「前一天」，整天進度都會錯。
 * ========================================================================= */

/** 取得本地日期字串 'YYYY-MM-DD' */
export function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * 把 'YYYY-MM-DD' 轉成「自 1970-01-01 起的天數序號」。
 * 用 Date.UTC 純粹當數字運算（不受時區影響），只比較日期、不看時刻。
 */
export function dayIndex(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

/** dateKey 加減天數（回傳 'YYYY-MM-DD'） */
export function addDays(dateKey, n) {
  const [y, m, d] = dateKey.split('-').map(Number);
  // 用當地中午計算，避免跨夏令時間造成 ±1 天
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  dt.setDate(dt.getDate() + n);
  return localDateKey(dt);
}

/** 兩個 dateKey 相隔幾天（b - a） */
export function diffDays(a, b) {
  return dayIndex(b) - dayIndex(a);
}

/** 'YYYY-MM-DD' → 本地 Date（當天 00:00） */
export function dateKeyToDate(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/** 是否為有效的 'YYYY-MM-DD' */
export function isValidDateKey(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/** 'HH:MM'（24 小時制，本地時間） */
export function formatClock(ts = Date.now()) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** '2026 年 11 月 26 日' */
export function formatChineseDate(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return `${y} 年 ${m} 月 ${d} 日`;
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

/** '星期四' */
export function formatWeekday(dateKey) {
  return WEEKDAYS[dateKeyToDate(dateKey).getDay()];
}

/** '2026 年 11 月 26 日 星期四' */
export function formatFullDate(dateKey) {
  return `${formatChineseDate(dateKey)} ${formatWeekday(dateKey)}`;
}

/**
 * 頂列用的精簡日期：'11 月 26 日 星期四'（省略年份，避免在窄螢幕折行）
 */
export function formatHeaderDate(dateKey) {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${m} 月 ${d} 日 ${formatWeekday(dateKey)}`;
}

/**
 * ★ 頂列單排用的極簡日期：'11/27 週五'（最短、不折行）
 */
export function formatCompactDate(dateKey) {
  const [, m, d] = dateKey.split('-').map(Number);
  const wd = formatWeekday(dateKey).replace('星期', '週');
  return `${m}/${d} ${wd}`;
}

/** 人性化的分鐘數：「4 小時」「30 分鐘」 */
export function humanizeMinutes(minutes) {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} 分鐘`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (rest === 0) return `${h} 小時`;
  return `${h} 小時 ${rest} 分鐘`;
}
