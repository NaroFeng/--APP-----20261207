/**
 * milestones.js — 累計金幣里程碑（★ 依 `totalCoins` 判定，花錢不會讓成就倒退）
 * ---------------------------------------------------------------------------
 * 規則：
 *   · 判定基準是**累計**金幣 `totalCoins`（只增不減），不是餘額 `coins`
 *   · 解鎖只解鎖**稱號**等裝飾性內容，**不發放金幣**
 *   · 判定必須冪等：已解鎖者不重複解鎖、不重複提示
 * ========================================================================= */

import { MILESTONES, getTitleFor } from './config.js';
import { getProfile, getMeta, setMeta } from './storage.js';

/**
 * 檢查里程碑，回傳**新解鎖**的項目。
 * @returns {Promise<{newly: Array<object>, all: string[], title: object|null, totalCoins: number}>}
 */
export async function checkMilestones() {
  const profile = await getProfile();
  const totalCoins = Number(profile.totalCoins) || 0;

  const raw = await getMeta('milestones', null);
  const state = {
    unlockedIds: Array.isArray(raw?.unlockedIds) ? [...raw.unlockedIds] : [],
    notifiedIds: Array.isArray(raw?.notifiedIds) ? [...raw.notifiedIds] : [],
  };

  const newly = [];
  for (const m of MILESTONES) {
    if (totalCoins < m.at) break;          // 門檻升冪，後面的也不會到
    if (state.unlockedIds.includes(m.id)) continue;
    state.unlockedIds.push(m.id);
    if (!state.notifiedIds.includes(m.id)) {
      state.notifiedIds.push(m.id);
      newly.push(m);
    }
  }

  if (newly.length) {
    await setMeta('milestones', state);
  }

  return {
    newly,
    all: state.unlockedIds,
    title: getTitleFor(totalCoins),
    totalCoins,
  };
}

/**
 * 取得目前的城市稱號（依累計金幣）。
 * @returns {Promise<object|null>}
 */
export async function getCurrentTitle() {
  const profile = await getProfile();
  return getTitleFor(Number(profile.totalCoins) || 0);
}

/**
 * 已解鎖的里程碑清單。
 * @returns {Promise<Array<object>>}
 */
export async function getUnlockedMilestones() {
  const raw = await getMeta('milestones', null);
  const ids = Array.isArray(raw?.unlockedIds) ? raw.unlockedIds : [];
  return MILESTONES.filter((m) => ids.includes(m.id));
}
