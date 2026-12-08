/**
 * friends.js — 朋友 NPC 的初始化、解鎖與 CRUD
 * ---------------------------------------------------------------------------
 * 規則（DATA_SCHEMA.md §6）：
 *   · 朋友資料存在 `friends` store（★ `unlocked` 用 0/1，boolean 不能當 IDB key）
 *   · 解鎖依據是**累積**（跨日累加）的 `social`（茶館）紀錄筆數
 *   · 首次啟動時把 config.FRIENDS 的六位朋友寫進 store
 *
 * ★ Phase 2.5.1：開放完整編輯（新增／修改／刪除）
 *   · 使用者刪掉的朋友**不會再被重新種回來**（刪除清單存在 meta）
 *   · 使用者改過的朋友（`custom = 1`）**不會被版本更新覆蓋**
 *   · 刪除朋友**不動 logs**（歷史紀錄永久保留）
 *   · 允許名單刪到 0 人（棋盤安全隱藏 NPC，關心朋友頁引導新增）
 * ========================================================================= */

import { FRIENDS, FRIEND_AVATARS, FRIEND_COLORS } from './config.js';
import {
  getFriends, putFriend, deleteFriend, getLogsByType, getMeta, setMeta,
} from './storage.js';

/** meta 鍵：已被刪除的朋友 id 清單 */
const DELETED_KEY = 'friendsDeleted';

/**
 * 讀取「已刪除的朋友 id」清單。
 * @returns {Promise<string[]>}
 */
export async function getDeletedFriendIds() {
  const list = await getMeta(DELETED_KEY, []);
  return Array.isArray(list) ? list : [];
}

/**
 * ★ 把 config.FRIENDS 寫進 store。
 *   · 已被使用者刪除的（friendsDeleted）→ 不再種回來
 *   · 已被使用者改過的（custom = 1）→ 不覆蓋名稱 / 頭像 / 顏色
 * @returns {Promise<Array<object>>} 目前全部的朋友
 */
export async function seedFriends() {
  const existing = await getFriends();
  const byId = new Map(existing.map((f) => [f.id, f]));
  const deleted = new Set(await getDeletedFriendIds());

  for (const f of FRIENDS) {
    if (deleted.has(f.id)) continue;             // ★ 使用者刪掉 → 不再回填
    const cur = byId.get(f.id);
    if (!cur) {
      await putFriend({
        id: f.id,
        name: f.name,
        avatar: f.avatar,
        color: FRIEND_COLORS[FRIENDS.indexOf(f) % FRIEND_COLORS.length],
        unlockAtSocialCount: f.unlockAtSocialCount,
        // ★ 0 = 未解鎖 / 1 = 已解鎖（boolean 不能當 IDB key）
        unlocked: f.unlockAtSocialCount === 0 ? 1 : 0,
        unlockedAt: f.unlockAtSocialCount === 0 ? Date.now() : null,
        interactCount: 0,
        lastInteractAt: null,
        greetings: f.greetings,
        custom: 0,
      });
    } else if (Number(cur.custom) === 1) {
      // ★ 使用者自己改過 → 保留名稱 / 頭像 / 顏色，只補齊缺的欄位
      await putFriend({
        ...cur,
        unlockAtSocialCount: cur.unlockAtSocialCount ?? f.unlockAtSocialCount,
        greetings: Array.isArray(cur.greetings) && cur.greetings.length ? cur.greetings : f.greetings,
        color: cur.color || FRIEND_COLORS[FRIENDS.indexOf(f) % FRIEND_COLORS.length],
      });
    } else {
      // 名稱 / 頭像 / 台詞可能隨版本更新 → 同步回去（保留互動計數）
      const merged = {
        ...cur,
        name: f.name,
        avatar: f.avatar,
        color: cur.color || FRIEND_COLORS[FRIENDS.indexOf(f) % FRIEND_COLORS.length],
        unlockAtSocialCount: f.unlockAtSocialCount,
        greetings: f.greetings,
      };
      await putFriend(merged);
    }
  }
  return getFriends();
}

/**
 * ★ 依累積的茶館紀錄筆數解鎖朋友。
 * @param {number} [socialCount] 累積 social 紀錄筆數（不傳則自己去算）
 * @returns {Promise<Array<object>>} 本次新解鎖的朋友
 */
export async function syncFriends(socialCount = null) {
  let count = socialCount;
  if (count === null) {
    const logs = await getLogsByType('social', 9999);
    count = logs.length;
  }

  const friends = await getFriends();
  const newly = [];
  for (const f of friends) {
    if (Number(f.unlocked) === 1) continue;
    if (count >= (Number(f.unlockAtSocialCount) || 0)) {
      await putFriend({ ...f, unlocked: 1, unlockedAt: Date.now() });
      newly.push({ ...f, unlocked: 1 });
    }
  }
  return newly;
}

/**
 * ★ 新增一位朋友（使用者自訂姓名 + 頭像符號 + 色系）。
 * @param {{name:string, avatar?:string, color?:string}} input
 * @returns {Promise<object>} 新建立的朋友
 */
export async function addFriend({ name, avatar, color } = {}) {
  const cleanName = String(name || '').trim().slice(0, 20) || '新朋友';
  const id = `friend_u${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
  const friend = {
    id,
    name: cleanName,
    avatar: FRIEND_AVATARS.includes(avatar) ? avatar : FRIEND_AVATARS[0],
    color: FRIEND_COLORS.includes(color) ? color : FRIEND_COLORS[0],
    unlockAtSocialCount: 0,
    unlocked: 1,               // ★ 自己加的朋友 → 立刻可以互動
    unlockedAt: Date.now(),
    interactCount: 0,
    lastInteractAt: null,
    greetings: ['你好呀～', '今天有喝水嗎？', '有空一起走走吧！'],
    custom: 1,                // ★ 使用者自訂 → 永不被版本更新覆蓋
  };
  await putFriend(friend);
  return friend;
}

/**
 * ★ 修改一位朋友（姓名 / 頭像 / 顏色）。
 * @param {string} id
 * @param {{name?:string, avatar?:string, color?:string}} patch
 * @returns {Promise<object|null>} 更新後的朋友（找不到回 null）
 */
export async function updateFriend(id, patch = {}) {
  const friends = await getFriends();
  const cur = friends.find((f) => f.id === id);
  if (!cur) return null;
  const next = {
    ...cur,
    name: patch.name !== undefined ? String(patch.name).trim().slice(0, 20) || cur.name : cur.name,
    avatar: FRIEND_AVATARS.includes(patch.avatar) ? patch.avatar : cur.avatar,
    color: FRIEND_COLORS.includes(patch.color) ? patch.color : cur.color,
    custom: 1,                // ★ 標記為使用者改過 → 種子不再覆蓋
  };
  await putFriend(next);
  return next;
}

/**
 * ★ 刪除一位朋友。
 *   · 只刪 friends store 的一筆 → **logs 歷史紀錄完全不動**
 *   · 預設的六位朋友要記在 meta 的刪除清單，否則下次啟動會被種回來
 * @param {string} id
 * @returns {Promise<boolean>} 是否刪掉
 */
export async function removeFriend(id) {
  const ok = await deleteFriend(id);
  if (!ok) return false;
  const deleted = await getDeletedFriendIds();
  if (!deleted.includes(id)) {
    await setMeta(DELETED_KEY, [...deleted, id]);
  }
  return true;
}

export { FRIEND_AVATARS, FRIEND_COLORS };
