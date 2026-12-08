/**
 * theme.js — 主題包執行期管理
 * ---------------------------------------------------------------------------
 * 架構修訂 2：外觀與資料徹底解耦。
 *   · 資料層只存 { type, level }
 *   · 圖片與名稱一律從 config.THEMES 即時推導
 *   · 切換主題 → 棋盤 / 倉庫 / 收藏圖鑑 / 放大詳情視窗即時反映，不重整頁面
 * ========================================================================= */

import { THEMES, DEFAULT_THEME_ID, getTheme, getThemeList } from './config.js';
import {
  getActiveTheme, setActiveTheme, getUnlockedThemes, purchaseTheme,
} from './storage.js';

/**
 * 取得目前的完整主題狀態。
 * @returns {Promise<{activeId:string, active:object, unlocked:string[], list:object[]}>}
 */
export async function getThemeState() {
  const activeId = await getActiveTheme();
  const unlocked = await getUnlockedThemes();
  return {
    activeId,
    active: getTheme(activeId),
    unlocked,
    list: getThemeList(),
  };
}

/**
 * 切換到某個已解鎖的主題。
 * @param {string} themeId
 * @returns {Promise<{ok:boolean, reason?:string}>}
 */
export async function switchTheme(themeId) {
  const unlocked = await getUnlockedThemes();
  if (!unlocked.includes(themeId)) return { ok: false, reason: 'locked' };
  await setActiveTheme(themeId);
  return { ok: true };
}

/**
 * ★ 購買主題（扣 coins，totalCoins 不動 → 里程碑不會倒退）。
 * @param {string} themeId
 * @returns {Promise<{ok:boolean, reason?:string, coins?:number, totalCoins?:number}>}
 */
export async function buyTheme(themeId) {
  const theme = THEMES[themeId];
  if (!theme) return { ok: false, reason: 'unknown-theme' };
  return purchaseTheme(themeId, theme.cost);
}

/**
 * 把主題的棋盤配色套用到某个元素（CSS 變數覆寫）。
 * @param {HTMLElement} el
 * @param {object} theme
 */
export function applyBoardPalette(el, theme) {
  if (!el || !theme?.boardPalette) return;
  for (const [key, value] of Object.entries(theme.boardPalette)) {
    el.style.setProperty(key, value);
  }
}

/** 移除主題配色覆寫（回到預設） */
export function clearBoardPalette(el) {
  if (!el) return;
  for (const key of Object.keys(THEMES[DEFAULT_THEME_ID]?.boardPalette || {})) {
    el.style.removeProperty(key);
  }
}

export { DEFAULT_THEME_ID, getTheme, getThemeList };
