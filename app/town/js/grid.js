/**
 * grid.js — 7×7 城市棋盤（純邏輯層）
 * ---------------------------------------------------------------------------
 * 規則（AGENTS.md / DATA_SCHEMA.md）：
 *   · 棋盤 7×7 = 49 格，每格最多一棟建築
 *   · ★ 資料層**只存 { type, level }**（外觀由 config.THEMES 即時推導）
 *   · 合併：同類同級 → 升一級，最高 Lv.4；取「放置時間較早」的兩棟，
 *           結果留在「較晚」的那一格；可鏈式合併
 *   · 拆除：任何等級，**不退費**，需二次確認
 *   · 退休：僅 Lv.4 → 永久收藏（collection）+ 金幣
 *
 * 本模組只處理資料與規則，不碰 DOM。
 * ========================================================================= */

import { COIN_RULES, GRID_SIZE } from './config.js';
import {
  getGrid, putGridCell, removeGridCell, getGridCell,
  addCollectionItem, addCoins,
} from './storage.js';

/** ★ 棋盤邊長（唯一來源：config.GRID_SIZE = 7 → 49 格） */
export const BOARD_SIZE = GRID_SIZE;
export const MAX_LEVEL = 4;

/**
 * 取得整座棋盤（含空地）。
 * @returns {Promise<Array<object|null>>} 長度 49，索引 = row * 7 + col
 */
export async function getBoard() {
  const cells = await getGrid();
  const board = new Array(BOARD_SIZE * BOARD_SIZE).fill(null);
  for (const c of cells) {
    if (c.row >= 0 && c.row < BOARD_SIZE && c.col >= 0 && c.col < BOARD_SIZE) {
      board[c.row * BOARD_SIZE + c.col] = c;
    }
  }
  return board;
}

/**
 * 棋盤是否已滿。
 * @param {Array} board
 */
export function isBoardFull(board) {
  return board.every((c) => c !== null);
}

/**
 * 空地數量。
 * @param {Array} board
 */
export function countEmpty(board) {
  return board.filter((c) => c === null).length;
}

/**
 * ★ 找出所有可合併的組合（純函式，不改資料）。
 *
 * 規則：同一 (type, level)、level < 4、數量 ≥ 2。
 * 排序：level 由小到大；同 level 取 placedAt 較早的兩棟。
 *
 * @param {Array} board
 * @returns {Array<{type:string, level:number, a:object, b:object}>}
 */
export function findMergeCandidates(board) {
  const groups = new Map();
  for (const cell of board) {
    if (!cell) continue;
    if (cell.level >= MAX_LEVEL) continue;
    const key = `${cell.type}_${cell.level}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(cell);
  }

  const candidates = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => (a.placedAt || 0) - (b.placedAt || 0));
    // 每組可合併的對數 = floor(n / 2)
    for (let i = 0; i + 1 < list.length; i += 2) {
      candidates.push({
        type: list[i].type,
        level: list[i].level,
        a: list[i],        // 較早放置 → 移除
        b: list[i + 1],    // 較晚放置 → 留下並升級
      });
    }
  }
  // level 由小到大（先合併低的，才能鏈式往上）
  candidates.sort((x, y) => x.level - y.level);
  return candidates;
}

/**
 * ★ 找出所有「可合併的組別」（方案 B：選擇合併彈窗用）。
 *
 * 規則：同一 (type, level)、level < 4、數量 ≥ 2 → 一組。
 *
 * @param {Array} board
 * @returns {Array<{type:string, level:number, count:number, pairs:number, gain:number}>}
 */
export function findMergeGroups(board) {
  const groups = new Map();
  for (const cell of board) {
    if (!cell) continue;
    if (cell.level >= MAX_LEVEL) continue;
    const key = `${cell.type}_${cell.level}`;
    if (!groups.has(key)) groups.set(key, { type: cell.type, level: Number(cell.level), count: 0 });
    groups.get(key).count += 1;
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.count < 2) continue;
    out.push({
      type: g.type,
      level: g.level,
      count: g.count,
      pairs: Math.floor(g.count / 2),
      gain: Number(COIN_RULES.merge?.[g.level]) || 0,
    });
  }
  // level 由小到大（先合併低的，才能鏈式往上）
  out.sort((x, y) => x.level - y.level);
  return out;
}

/**
 * 是否還有可合併的組合。
 * @param {Array} board
 */
export function hasMergeable(board) {
  return findMergeCandidates(board).length > 0;
}

/**
 * ★ 放置一棟建築到棋盤。
 * @param {number} row 0–4
 * @param {number} col 0–4
 * @param {string} type
 * @param {number} level 1–4
 * @returns {Promise<{ok:boolean, reason?:string, cell?:object}>}
 */
export async function placeBuilding(row, col, type, level = 1) {
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) {
    return { ok: false, reason: 'out-of-range' };
  }
  const existing = await getGridCell(row, col);
  if (existing) return { ok: false, reason: 'occupied' };

  const cell = {
    row,
    col,
    type,
    level,
    placedAt: Date.now(),
    mergedCount: 0,
    sourceLogId: null,
  };
  await putGridCell(cell);
  return { ok: true, cell };
}

/**
 * ★ 自動合併（可鏈式）。
 *
 * 流程：取最早可合併的一組 → 移除較早的那棟 → 較晚的那棟升一級
 *      → 重複，直到沒有可合併的組合。
 *
 * @returns {Promise<{
 *   merged: number, coins: number, steps: Array<{type:string, from:number, to:number}>,
 *   board: Array
 * }>}
 */
export async function autoMerge() {
  let board = await getBoard();
  let merged = 0;
  let coins = 0;
  const steps = [];

  // 上限保護：25 格最多 12 次合併
  for (let guard = 0; guard < 32; guard++) {
    const candidates = findMergeCandidates(board);
    if (!candidates.length) break;

    const { a, b } = candidates[0];
    const newLevel = b.level + 1;

    await removeGridCell(a.row, a.col);
    const upgraded = {
      ...b,
      level: newLevel,
      mergedCount: (Number(b.mergedCount) || 0) + 1,
      placedAt: Date.now(),
    };
    await putGridCell(upgraded);

    const gain = COIN_RULES.merge[b.level] || 0;
    coins += gain;
    merged += 1;
    steps.push({ type: b.type, from: b.level, to: newLevel, row: b.row, col: b.col });

    board = await getBoard();
  }

  if (coins > 0) {
    // ★ 雙軌：coins 與 totalCoins 同時增加
    await addCoins(coins);
  }

  return { merged, coins, steps, board };
}

/**
 * ★ 拆除一棟建築（不退費）。
 * @param {number} row
 * @param {number} col
 * @returns {Promise<{ok:boolean, cell?:object}>}
 */
export async function demolish(row, col) {
  const cell = await getGridCell(row, col);
  if (!cell) return { ok: false };
  await removeGridCell(row, col);
  // ★ 不退費（COIN_RULES.demolish = 0）
  return { ok: true, cell };
}

/**
 * ★ 退休一棟 Lv.4 建築 → 永久收藏 + 金幣。
 * @param {number} row
 * @param {number} col
 * @returns {Promise<{ok:boolean, reason?:string, cell?:object, coins?:number}>}
 */
export async function retire(row, col) {
  const cell = await getGridCell(row, col);
  if (!cell) return { ok: false, reason: 'empty' };
  if (cell.level !== MAX_LEVEL) return { ok: false, reason: 'not-max-level' };

  const reward = COIN_RULES.retire;
  await addCollectionItem({
    type: cell.type,
    level: cell.level,
    retiredAt: Date.now(),
    coinReward: reward,
    sourceLogId: cell.sourceLogId ?? null,
  });
  await removeGridCell(row, col);
  // ★ 雙軌：coins 與 totalCoins 同時增加（累計只增不減）
  await addCoins(reward);

  return { ok: true, cell, coins: reward };
}

/**
 * 棋盤統計（給標題列顯示）。
 * @param {Array} board
 */
export function boardStats(board) {
  const filled = board.filter((c) => c !== null);
  const byLevel = {};
  for (const c of filled) byLevel[c.level] = (byLevel[c.level] || 0) + 1;
  return {
    filled: filled.length,
    empty: BOARD_SIZE * BOARD_SIZE - filled.length,
    total: BOARD_SIZE * BOARD_SIZE,
    byLevel,
  };
}
