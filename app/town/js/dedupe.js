/**
 * dedupe.js — 分流防呆冷卻（依類別設定）
 * ---------------------------------------------------------------------------
 * 需求修訂 1：
 *   · 冷卻時間是「依類別」的參數（config.CATEGORIES[type].cooldownMinutes）
 *   · medicine = 240 分鐘（4 小時），其餘 5 類 = 30 分鐘
 *   · 判定依據是 logs.time_stamp（真實經過時間，跨日也照算）
 *
 * 本模組只做「判定」，不寫資料庫、不碰 DOM。
 * ========================================================================= */

import { getCategory } from './config.js';
import { humanizeMinutes } from './date.js';
import { getLastLogOfType } from './storage.js';

/**
 * 檢查這次新增是否會被防呆攔截。
 *
 * @param {string} type 類別代號
 * @param {number} [now] 目前時間（測試可注入）
 * @returns {Promise<{
 *   blocked: boolean,
 *   lastLog: object|null,
 *   cooldownMinutes: number,
 *   elapsedMinutes: number,
 *   isMedicine: boolean
 * }>}
 */
export async function checkDuplicate(type, now = Date.now()) {
  const category = getCategory(type);
  const cooldownMinutes = Number(category.cooldownMinutes) || 30;
  const lastLog = await getLastLogOfType(type);

  if (!lastLog) {
    return {
      blocked: false, lastLog: null, cooldownMinutes, elapsedMinutes: Infinity, isMedicine: false,
    };
  }

  const elapsedMs = now - (lastLog.time_stamp || 0);
  const elapsedMinutes = elapsedMs / 60000;

  return {
    // ★ 醫療安全優先：即使當日額度已用完，只要在冷卻期內就一律要問
    blocked: elapsedMs < cooldownMinutes * 60000,
    lastLog,
    cooldownMinutes,
    elapsedMinutes,
    isMedicine: Boolean(category.isMedicine),
  };
}

/**
 * ★ 防呆確認後，這一筆要不要計入「當日進度」。
 *
 * 兩種情況的語意不同，刻意區分：
 *
 *  · 一般類別（water / vault / garden / social / wellness）
 *      使用者選「不同的新藥物/新事件」＝ 明確確認「這是另一件事」，
 *      所以這一筆**照常計入**當日進度。
 *      防呆的目的是擋下「無意識連點」造成的垃圾紀錄；
 *      使用者既然主動確認了，就不該浪費這一次機會。
 *      （「避免洗建築」改由 `granted` 旗標把關：同一大類每天最多 1 棟建築。）
 *
 *  · 藥局（medicine）
 *      使用者選「吃另一種藥」＝ 這是「同一服藥時段」裡的另一種藥，
 *      所以**不計入**進度，避免同一餐吞多種藥就把進度灌水。
 *      （需求修訂 1 明訂）
 */
export const DEDUPE_COUNTS_TOWARD_PROGRESS = {
  general: true,
  medicine: false,
};

/**
 * 取得這次防呆確認後，該不該計入當日進度。
 * @param {{isMedicine: boolean}} info checkDuplicate 的結果
 * @returns {boolean}
 */
export function shouldCountAfterDedupe(info) {
  return info.isMedicine
    ? DEDUPE_COUNTS_TOWARD_PROGRESS.medicine
    : DEDUPE_COUNTS_TOWARD_PROGRESS.general;
}

/**
 * 產生防呆視窗的文案。
 *
 * @param {object} info checkDuplicate 的結果
 * @param {string} lastItemName 上一筆紀錄的項目名稱
 * @returns {{title: string, message: string, primaryLabel: string, cancelLabel: string}}
 */
export function buildDedupeCopy(info, lastItemName) {
  const hhmm = formatHHMM(info.lastLog?.time_stamp);
  // 還要等多久才能再記一次（讓長者知道不是故障）
  const remain = humanizeMinutes(info.cooldownMinutes - Math.max(0, info.elapsedMinutes));

  if (info.isMedicine) {
    return {
      title: '等等，剛剛有記過藥喔！',
      message:
        `您在 ${hhmm} 已經紀錄過 ${lastItemName} 囉！\n` +
        '請問這是：\n' +
        '① 吃另一種藥（可從藥品清單選取或登記新藥）\n' +
        '② 不小心按錯了\n' +
        `（同一服藥時段再記一次要等 ${remain}）`,
      primaryLabel: '💊 吃另一種藥',
      cancelLabel: '❌ 不小心按錯了',
    };
  }

  return {
    title: '等等，好像剛剛記過了！',
    message:
      `您在 ${hhmm} 剛才記過 ${lastItemName} 囉！\n` +
      '請問這是一筆【💊 不同的新藥物/新事件】，\n' +
      '　　　還是【❌ 不小心按錯了】？\n' +
      `（再記一次要等 ${remain}）`,
    primaryLabel: '💊 不同的新藥物/新事件',
    cancelLabel: '❌ 不小心按錯了',
  };
}

/** 'HH:MM'（本地時間） */
function formatHHMM(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
