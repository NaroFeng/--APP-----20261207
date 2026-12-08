/**
 * ui.js — 渲染層（Phase 2.5）
 * ---------------------------------------------------------------------------
 * Phase 2.5 主軸：
 *   · 首頁極簡化 → **城市為主角**，6 顆分類大按鈕收進「＋ 記事」兩步彈窗
 *   · 底部固定三鍵拇指列（蓋房子/合併 ・ ＋記事 ・ 選單）
 *   · 建築自由搬家（點選式・支援互換 Swap）
 *   · 雙層輕量提醒（建築頭頂進度框 + 朋友 NPC 隨機氣泡）
 *   · 純任務產幣（當日已達標 → 後續紀錄 0 金幣）
 *   · 吃藥 4 小時安全間隔 + 「延後 30 分鐘再提醒」雙軌
 *
 * ★ 不直接碰資料庫，一律呼叫 storage / buffer / presets / dedupe / grid / theme。
 * ========================================================================= */

import {
  CATEGORIES, getCategory, getBuilding, getBuildingName, getBuildingImagePath,
  getTheme, getThemeList, CHEERS, MEDICATION_TEMPLATES, MEDICATION_LIMITS,
  MEDICINE_SAFE_INTERVAL_MINUTES, SNOOZE_MINUTES, VAULT_QUICK_AMOUNTS, WATER_QUICK_CC,
  SOCIAL_METHODS, getReminderTimes, syncReminderTimes,
  FRIEND_AVATARS, FRIEND_COLORS, FRIEND_COLOR_NAMES,
} from './config.js';
import { formatHeaderDate, formatCompactDate, formatClock, localDateKey, addDays } from './date.js';
import {
  getProfile, getSettings, updateSettings, getPendingWarehouse, getLogsByType,
  getCollection, getFriends, putFriend, markWarehousePlaced,
  moveOrSwapBuilding, mergeOnePair, getMedicineSnooze, setMedicineSnooze, clearMedicineSnooze,
  getProgressByDate, getAllLogs, getAllWarehouse, getGrid,
  exportAll, importAll, getCityName, setCityName, updateProfile,
} from './storage.js';
import {
  getTodayProgress, ensureToday, commitRecord, refreshMedicineTarget, setManualTarget,
} from './buffer.js';
import { getMainAppTodayCompletedCount } from './main-app-bridge.js';
import { checkDuplicate, buildDedupeCopy, shouldCountAfterDedupe } from './dedupe.js';
import { getTopPresets, getMedicationList, saveRegimen } from './presets.js';
import {
  getBoard, placeBuilding, autoMerge, demolish, retire, boardStats,
  findMergeCandidates, findMergeGroups, BOARD_SIZE,
} from './grid.js';
import { getThemeState, switchTheme, buyTheme, applyBoardPalette } from './theme.js';
import {
  applyStoredBackground, switchBackground, buyBackground, renderBackgroundSection,
} from './backgrounds.js';
import { checkMilestones, getCurrentTitle } from './milestones.js';
import { seedFriends, syncFriends, addFriend, updateFriend, removeFriend } from './friends.js';
import {
  buildMedicationIcs, buildSnoozeIcs, downloadTextFile, medicationIcsFilename,
} from './ics.js';
import {
  sfxTap, sfxRecord, sfxReward, sfxError, sfxMerge, sfxMilestone, vibrate, setSoundOn,
} from './audio.js';
import {
  mountVoiceSlot, createSlowVoiceSession, buildDictationFill, isVoiceSupported,
  VOICE_UNSUPPORTED_TEXT, VOICE_DONE_TEXT,
} from './voice.js';
import { initPostcard, sharePostcardCanvas, renderPostcardCanvas, POSTCARD_MODE_ACTUAL, POSTCARD_MODE_COMPACT } from './postcard.js';
import { initBoardIso, ISO } from './board-iso.js';
import { initBackup, openBackupPage } from './backup.js';
import { initOnboarding, maybeShowOnboarding, showOnboarding } from './onboarding.js';
import { initExtras, renderCheckin } from './extras.js';

/* ---------------------------------------------------------------------------
   DOM 參考
   ------------------------------------------------------------------------- */
const $ = (id) => document.getElementById(id);

const el = {
  boot: $('boot-screen'),
  bootText: $('boot-text'),

  // 頂列
  todayLabel: $('today-label'),
  coinLabel: $('coin-label'),
  cityTitle: $('city-title'),

  // 城市
  board: $('board'),
  cityMeta: $('city-meta'),
  cityBanner: $('city-banner'),
  friends: $('friends'),
  npcWalkway: $('npc-walkway'),

  // 城鎮自訂命名
  cityNameText: $('city-name-text'),
  btnCityName: $('btn-city-name'),
  cityNameModal: $('city-name-modal'),
  cityNameInput: $('city-name-input'),
  cityNameSave: $('city-name-save'),
  cityNameCancel: $('city-name-cancel'),

  // 底部三鍵
  btnLeft: $('btn-left'),
  btnNote: $('btn-note'),
  btnMenu: $('btn-menu'),

  // 記事（兩步）
  noteModal: $('note-modal'),
  noteTitle: $('note-title'),
  noteStep1: $('note-step1'),
  noteStep2: $('note-step2'),
  noteStep2Body: $('note-step2-body'),
  noteCats: $('note-cats'),
  noteVoiceSlot: $('note-voice-slot'),
  noteBack: $('note-back'),
  noteFoot: $('note-foot'),
  noteBtnBuild: $('note-btn-build'),
  noteBtnWarehouse: $('note-btn-warehouse'),

  // 防呆
  dedupeModal: $('dedupe-modal'),
  dedupeTitle: $('dedupe-title'),
  dedupeText: $('dedupe-text'),
  dedupePrimary: $('dedupe-primary'),
  dedupeSnooze: $('dedupe-snooze'),
  dedupeCancel: $('dedupe-cancel'),

  // 藥品清單（「吃另一種藥」）
  medPickModal: $('med-pick-modal'),
  medPickList: $('med-pick-list'),
  medPickNew: $('med-pick-new'),

  // 建築詳情
  buildingModal: $('building-modal'),
  buildingImg: $('building-img'),
  buildingEmoji: $('building-emoji'),
  buildingName: $('building-name'),
  buildingLevel: $('building-level'),
  buildingType: $('building-type'),
  buildingTheme: $('building-theme'),
  btnMove: $('btn-move'),
  btnDemolish: $('btn-demolish'),
  btnRetire: $('btn-retire'),

  // 主題館
  themeModal: $('theme-modal'),
  themeCoins: $('theme-coins'),
  themeList: $('theme-list'),

  // 城市場景背景（js/backgrounds.js）
  bgList: $('bg-list'),

  // 通用確認
  confirmModal: $('confirm-modal'),
  confirmTitle: $('confirm-title'),
  confirmText: $('confirm-text'),
  confirmOk: $('confirm-ok'),
  confirmCancel: $('confirm-cancel'),

  // 收藏 / 倉庫 / 選單
  collectionModal: $('collection-modal'),
  collectionList: $('collection-list'),
  warehouseModal: $('warehouse-modal'),
  warehouseList: $('warehouse-list'),
  warehouseHint: $('warehouse-hint'),

  mergeModal: $('merge-modal'),
  mergeList: $('merge-list'),
  mergeHint: $('merge-hint'),
  mergeAll: $('merge-all'),
  mergeClose: $('merge-close'),
  menuModal: $('menu-modal'),
  menuList: $('menu-list'),

  // 生活紀錄時間軸
  historyModal: $('history-modal'),
  historyStats: $('history-stats'),
  historyList: $('history-list'),
  historyCheckin: $('history-checkin'),
  btnPostcard: $('btn-postcard'),

  // ★ 明信片預覽確認彈窗
  postcardModal: $('postcard-modal'),
  postcardPreview: $('postcard-preview'),
  postcardModeActual: $('postcard-mode-actual'),
  postcardModeCompact: $('postcard-mode-compact'),
  postcardShuffle: $('postcard-shuffle'),
  postcardShare: $('postcard-share'),
  postcardClose: $('postcard-close'),

  // 朋友名單（新增／編輯／刪除）
  friendsModal: $('friends-modal'),
  friendsList: $('friends-list'),
  friendsAdd: $('friends-add'),
  friendEditModal: $('friend-edit-modal'),
  friendEditTitle: $('friend-edit-title'),
  friendName: $('friend-name'),
  friendAvatars: $('friend-avatars'),
  friendColors: $('friend-colors'),
  friendSave: $('friend-save'),
  friendEditNote: $('friend-edit-note'),

  // 藥品方案
  medSetupModal: $('med-setup-modal'),
  medSetupName: $('med-setup-name'),
  medSetupDictation: $('med-setup-dictation'),
  medSetupShort: $('med-setup-short'),
  medSetupLong: $('med-setup-long'),
  medSetupDaily: $('med-setup-daily'),
  medSetupCourse: $('med-setup-course'),
  medSetupCourseField: $('med-setup-course-field'),
  medSetupTimes: $('med-setup-times'),
  medSetupTimesField: $('med-setup-times-field'),
  medSetupBedtime: $('med-setup-bedtime'),
  medSetupBedtimeWrap: $('med-setup-bedtime-wrap'),
  medSetupIcs: $('med-setup-ics'),
  medSetupActionsField: $('med-setup-actions-field'),
  medSetupSave: $('med-setup-save'),

  // 延後提醒
  snoozeModal: $('snooze-modal'),
  snoozeText: $('snooze-text'),
  snoozeOk: $('snooze-ok'),

  friendTalk: $('friend-talk'),
  toast: $('toast'),
  live: $('live-region'),
};

/* ---------------------------------------------------------------------------
   模組層狀態
   ------------------------------------------------------------------------- */
let currentThemeId = 'kinmen';
let placingItem = null;        // 放置模式：待放的建築
let movingCell = null;         // 搬家模式：來源格
let detailCell = null;         // 詳情視窗操作的格子（含 type / level）
let pendingDedupe = null;      // 防呆確認待寫入的資料
let pendingNoteBuilding = null;// 零斷點蓋房：剛拿到的建築
let medDraft = null;           // 藥品方案草稿
let confirmAction = null;
let confirmCancelAction = null;
let friendTalkTimer = null;
let npcRemindTimer = null;
let snoozeShown = false;       // 延後提醒是否已彈過
let friendDraft = null;        // 朋友編輯草稿（新增／修改）
let voiceController = null;    // 語音槽位控制器（js/voice.js）

/* ---------------------------------------------------------------------------
   ★ 2.5D 浮空島棋盤控制器（js/board-iso.js）
   · 純視圖層：ui.js 只提供「資料 + 回呼」，幾何與繪製全在 board-iso.js
   ------------------------------------------------------------------------- */
const iso = initBoardIso({
  boardEl: el.board,
  getThemeId: () => currentThemeId,
  getTileInfo: (row, col, cell) => {
    if (!cell) return { label: `空格（第 ${row + 1} 排 第 ${col + 1} 格）`, name: '' };
    const displayName = buildingDisplayName(cell.type, cell.level);
    const category = getCategory(cell.type);
    return { label: `${displayName}，${category.name}。點一下查看`, name: displayName };
  },
  getBuildingImagePath: (type, level) => getBuildingImagePath(currentThemeId, type, level),
  getBuildingEmoji: (type, level) => getBuilding(type, level).emoji,
  onTileClick: (row, col, cell) => onCellClick(cell, row * BOARD_SIZE + col),
  getMovingPos: () => (movingCell ? { row: movingCell.row, col: movingCell.col } : null),
  getFriendsEl: () => el.friends,
});

/* ---------------------------------------------------------------------------
   Toast / announce
   ------------------------------------------------------------------------- */
let toastTimer = null;

export function toast(message, kind = '') {
  clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.className = 'toast' + (kind ? ` is-${kind}` : '');
  el.toast.hidden = false;
  toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2800);
}

export function announce(message) {
  if (!el.live) return;
  el.live.textContent = '';
  setTimeout(() => { el.live.textContent = message; }, 60);
}

/* ---------------------------------------------------------------------------
   Modal 開關
   ------------------------------------------------------------------------- */
/**
 * ★ Modal 疊層計數器：後開的視窗一定蓋在先開的上面。
 * （朋友名單 → 刪除確認、朋友名單 → 編輯，都會疊兩層視窗）
 */
let modalZ = 60;

function openModal(node, trigger) {
  node.__returnFocus = trigger || document.activeElement;
  node.hidden = false;
  modalZ += 1;
  if (modalZ > 200) modalZ = 61;
  node.style.zIndex = String(modalZ);
  document.body.style.overflow = 'hidden';
  // ★ 彈窗開啟 → 清掉棋盤的殘留指標狀態（避免幽靈指標讓拖移失效）
  if (iso && typeof iso.resetInputState === 'function') iso.resetInputState();
  const first = node.querySelector('button, input, [tabindex]');
  if (first) first.focus({ preventScroll: true });
}

function closeModal(node) {
  // ★ 關閉記事視窗時一定要停掉收音（麥克風不該在背景繼續開著）
  if (node === el.noteModal) {
    if (voiceController) voiceController.reset();
    destroyDictations();
  }
  if (node === el.medSetupModal) {
    destroyDictations('med-setup');
    if (medSetupDictation) {
      try { medSetupDictation.destroy(); } catch { /* 已停止 */ }
      medSetupDictation = null;
    }
  }
  node.hidden = true;
  node.style.zIndex = '';
  if (!document.querySelector('.modal:not([hidden])')) {
    document.body.style.overflow = '';
    modalZ = 60;
  }
  const back = node.__returnFocus;
  if (back && back.focus) back.focus({ preventScroll: true });
  node.__returnFocus = null;
}

/* ---------------------------------------------------------------------------
   頂列（單排・極簡）
   ------------------------------------------------------------------------- */
async function renderTopbar() {
  const todayKey = localDateKey();
  el.todayLabel.textContent = formatCompactDate(todayKey);
  const profile = await getProfile();
  el.coinLabel.textContent = `🪙 ${profile.coins}`;
  syncTopbarHeight();
}

/** 量測頂列高度 → Toast 才知道要貼在哪 */
function syncTopbarHeight() {
  const bar = document.querySelector('.topbar');
  if (!bar) return;
  const h = Math.round(bar.getBoundingClientRect().height);
  if (h > 0) document.documentElement.style.setProperty('--topbar-h', `${h}px`);
}

/**
 * ★ 量測底部三鍵列的**完整**高度（含自己的 padding 與 iOS 安全區）
 *   → .main 的 padding-bottom 直接用這個值 → 三鍵列永遠不會蓋到棋盤。
 */
function syncThumbbarHeight() {
  const bar = document.querySelector('.thumbbar');
  if (!bar) return;
  const h = Math.round(bar.getBoundingClientRect().height);
  if (h > 0) document.documentElement.style.setProperty('--thumbbar-h', `${h}px`);
}

/** ★ 浮空島的最小高度：每格觸控寬度 ≥ 48px（2.5D 斜視：高 = 0.55W） */
const MIN_BOARD_SIZE = Math.ceil((ISO.TOP_PAD + BOARD_SIZE * ISO.H_RATIO + ISO.BOTTOM_PAD) * ISO.MIN_W);

/**
 * ★ 2.5D 浮空島等比縮放：依「頂列 + 底部三鍵之間的剩餘寬高」計算單格寬度 W。
 *   W = min(availW / 7.15, availH / 5.25) → 整座 7×7 棋盤（49 格）剛好塞滿，
 *   因此 375×667 / 390×844 / 320×568 都能「剛好一屏、零捲動、零屋頂截切」。
 *
 * ★ 高度一律由「.city 容器高度 − 標題 − 橫幅」算出來，不依賴棋盤自己的尺寸
 *   → 不會互相影響、沒有回饋迴圈。
 * ★ 朋友 NPC 改成疊在島上的浮層 → 不再佔用版面高度。
 */
function fitBoard() {
  const board = el.board;
  const wrap = board ? board.parentElement : null;
  if (!wrap) return;
  const w = wrap.clientWidth;
  if (!w) return;

  const city = wrap.parentElement;              // .city
  if (!city) return;
  const cityH = city.clientHeight;
  if (!cityH) return;

  const head = city.querySelector('.city__head');
  const headMB = head ? (parseFloat(getComputedStyle(head).marginBottom) || 0) : 0;
  const headH = head ? head.offsetHeight + headMB : 0;

  const banner = el.cityBanner;
  const bannerH = banner && !banner.hidden
    ? banner.offsetHeight + (parseFloat(getComputedStyle(banner).marginTop) || 0)
    : 0;

  const avail = Math.max(MIN_BOARD_SIZE, cityH - headH - bannerH);
  document.documentElement.style.setProperty('--board-size', `${Math.floor(Math.min(w, avail))}px`);
  // ★ 交給 board-iso.js 算單格寬度並重畫
  iso.fit(w, avail);
}

/** 量測版面尺寸（頂列、底部三鍵、棋盤） */
function syncLayout() {
  syncTopbarHeight();
  syncThumbbarHeight();
  fitBoard();
}

/* =========================================================================
   ★ 7×7 棋盤
   ========================================================================= */

/**
 * ★ 純建築顯示名稱（**不含**任何無障礙操作提示）。
 *
 * 例：紅磚豬公與酒甕（Lv.1）
 *
 * ★ 為什麼要獨立一個函式？
 *   格子（.cell）的 `aria-label` 為了讓螢幕閱讀器讀懂操作，會多帶一句
 *   「點一下查看」。如果彈窗文案直接拿 `aria-label` 來用，就會出現
 *   「確定要拆除【紅磚豬公與酒甕，金庫 Lv.1。點一下查看】嗎？」這種
 *   把操作提示外洩到文案裡的怪字串。
 *   → **彈窗文案一律呼叫本函式**，不可直接讀 aria-label。
 */
function buildingDisplayName(type, level) {
  const name = getBuildingName(currentThemeId, type, level);
  return `${name}（Lv.${level}）`;
}

/** 點格子（依目前模式分流） */
function onCellClick(cell, index) {
  // 搬家模式
  if (movingCell) {
    const row = Math.floor(index / BOARD_SIZE);
    const col = index % BOARD_SIZE;
    doMoveOrSwap(row, col);
    return;
  }
  // 放置模式
  if (placingItem) {
    const row = Math.floor(index / BOARD_SIZE);
    const col = index % BOARD_SIZE;
    doPlace(row, col);
    return;
  }
  if (cell) onBuildingClick(cell);
}

/**
 * ★ 渲染棋盤（2.5D 無縫浮空島：幾何與繪製全在 js/board-iso.js）。
 */
async function renderBoard() {
  const board = await getBoard();
  // ★ 更新 island 上建築與 Lv 角標狀態（不重繪整張圖）
  iso.setData(board);

  const stats = boardStats(board);
  const candidates = findMergeCandidates(board);
  el.cityMeta.textContent =
    `已蓋 ${stats.filled} / ${stats.total} 棟` +
    (candidates.length ? `　·　可合併 ${candidates.length} 組` : '');

  // ★ 底部左鍵：狀態機（避免 49 格全滿時被「蓋房子(1)」卡死）
  //   freeSlots > 0 且倉庫有件        → 📦 蓋房子 (N)
  //   freeSlots === 0 且有可合併組    → 🤝 合併 (M)   ★ 強制切換（騰出空位）
  //   freeSlots === 0 且無可合併、有件 → 📦 地已滿     ★ 溫和提示如何騰空位
  //   其餘（倉庫沒件）                → 🤝 合併（有可合併組時高亮並顯示組數）
  const pending = await getPendingWarehouse();
  const inventoryCount = pending.length;
  const mergeableCount = candidates.length;
  const freeSlots = (BOARD_SIZE * BOARD_SIZE) - stats.filled;

  if (freeSlots > 0 && inventoryCount > 0) {
    el.btnLeft.textContent = `📦 蓋房子 (${inventoryCount})`;
    el.btnLeft.classList.add('is-primary');
    el.btnLeft.setAttribute('aria-label', `蓋房子，倉庫有 ${inventoryCount} 棟待放置`);
  } else if (freeSlots === 0 && mergeableCount > 0) {
    el.btnLeft.textContent = `🤝 合併 (${mergeableCount})`;
    el.btnLeft.classList.add('is-primary');
    el.btnLeft.setAttribute('aria-label', `地已滿，合併 ${mergeableCount} 組建築可以騰出空位`);
  } else if (freeSlots === 0 && mergeableCount === 0 && inventoryCount > 0) {
    el.btnLeft.textContent = '📦 地已滿';
    el.btnLeft.classList.remove('is-primary');
    el.btnLeft.setAttribute('aria-label', '地已滿，請拆除或退休一棟建築以騰出空位');
  } else {
    el.btnLeft.textContent = mergeableCount
      ? `🤝 合併 (${mergeableCount})`
      : '🤝 合併';
    el.btnLeft.classList.toggle('is-primary', mergeableCount > 0);
    el.btnLeft.setAttribute('aria-label',
      mergeableCount ? `合併建築，有 ${mergeableCount} 組可以合併` : '合併建築，目前沒有可以合併的');
  }
  // ★ 棋盤要依「頂列 + 底部三鍵的剩餘高度」等比縮放（會重畫整座浮空島）
  fitBoard();
}

/* =========================================================================
   ★ 建築放大詳情 / 搬家 / 拆除 / 退休
   ========================================================================= */
function onBuildingClick(cell) {
  // ★ 連 type / level 一起存下來 → 彈窗文案不必再去 DOM 挖 aria-label
  detailCell = { row: cell.row, col: cell.col, type: cell.type, level: cell.level };
  const category = getCategory(cell.type);
  const name = getBuildingName(currentThemeId, cell.type, cell.level);
  const theme = getTheme(currentThemeId);

  el.buildingName.textContent = name;
  el.buildingLevel.textContent = `Lv.${cell.level}`;
  el.buildingType.textContent = `${category.emoji} ${category.name}`;
  el.buildingTheme.textContent = `🎨 ${theme.name}`;

  el.buildingEmoji.textContent = getBuilding(cell.type, cell.level).emoji;
  el.buildingEmoji.style.display = '';
  el.buildingImg.style.display = '';
  el.buildingImg.alt = `${name}（${theme.name}）`;
  el.buildingImg.src = getBuildingImagePath(currentThemeId, cell.type, cell.level);
  el.buildingImg.onload = () => { el.buildingEmoji.style.display = 'none'; };
  el.buildingImg.onerror = () => { el.buildingImg.style.display = 'none'; el.buildingEmoji.style.display = ''; };

  el.btnRetire.hidden = cell.level !== 4;

  openModal(el.buildingModal, null);
}

/** 進入搬家模式 */
function onMoveStart() {
  if (!detailCell) return;
  closeModal(el.buildingModal);
  movingCell = { ...detailCell };
  sfxTap();
  el.board.classList.add('is-placing');
  showBanner(
    '請點選要搬到的位置（點另一棟可互換）',
    '✕ 取消搬家',
    () => exitMovingMode(),
  );
  renderBoard();
}

/** 執行搬家／互換 */
async function doMoveOrSwap(row, col) {
  if (!movingCell) return;
  const from = { ...movingCell };
  const result = await moveOrSwapBuilding(from, { row, col });
  if (!result.ok) {
    sfxError();
    toast('這裡搬不過去喔');
    return;
  }
  sfxReward();
  toast(result.mode === 'swap' ? '兩棟換位置囉！' : '搬好了！', 'good');
  announce(result.mode === 'swap' ? '兩棟建築已互換位置' : '建築已搬家');
  exitMovingMode();
}

/** 離開搬家模式 */
function exitMovingMode() {
  movingCell = null;
  el.board.classList.remove('is-placing');
  hideBanner();
  renderBoard();
  renderFriends();
}

/** 頂部橫幅（放置／搬家共用） */
function showBanner(text, cancelLabel, onCancel) {
  el.cityBanner.hidden = false;
  el.cityBanner.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = text;
  const cancel = document.createElement('button');
  cancel.className = 'btn';
  cancel.type = 'button';
  cancel.textContent = cancelLabel;
  cancel.addEventListener('click', () => { onCancel(); });
  el.cityBanner.append(span, cancel);
  // ★ 降躁：模式期間隱藏朋友 NPC（步道保留高度 → 島嶼高度不跳動）
  el.friends.classList.add('is-hidden');
  el.npcWalkway.classList.add('is-muted');
  // ★ 橫幅出現 → 棋盤要縮小讓位
  fitBoard();
}

function hideBanner() {
  el.cityBanner.hidden = true;
  el.cityBanner.innerHTML = '';
  el.friends.classList.remove('is-hidden');
  el.npcWalkway.classList.remove('is-muted');
  // ★ 橫幅消失 → 棋盤恢復
  fitBoard();
}
/** 放置模式 */
function enterPlacingMode(item) {
  placingItem = item;
  sfxTap();
  el.board.classList.add('is-placing');
  showBanner(
    `請點一個空格，放置【${buildingDisplayName(item.type, item.level)}】`,
    '✕ 取消',
    () => { placingItem = null; el.board.classList.remove('is-placing'); hideBanner(); renderBoard(); },
  );
  renderBoard();
}

async function doPlace(row, col) {
  const result = await placeBuilding(row, col, placingItem.type, placingItem.level);
  if (!result.ok) {
    sfxError();
    toast(result.reason === 'occupied' ? '這裡已經有建築囉，請選一個空格！' : '這個位置放不下喔');
    return;
  }
  await markWarehousePlaced(placingItem.id);
  sfxReward();
  vibrate(60);
  announce(`已放置 ${buildingDisplayName(placingItem.type, placingItem.level)}`);
  toast('放好了！城市又長大一點～', 'good');
  placingItem = null;
  el.board.classList.remove('is-placing');
  hideBanner();
  await renderBoard();
  await renderTopbar();
}

/** 拆除 */
function onDemolish() {
  if (!detailCell) return;
  const { row, col } = detailCell;
  // ★ 純顯示名稱（不含「點一下查看」等無障礙操作提示）
  const label = detailCell.type
    ? buildingDisplayName(detailCell.type, detailCell.level)
    : '這棟建築';
  closeModal(el.buildingModal);
  openConfirm({
    title: '確定要拆除嗎？',
    text: `確定要拆除【${label}】嗎？\n拆除後就沒有了，也不會退還金幣喔。`,
    okLabel: '🧹 確定拆除',
    cancelLabel: '❌ 不要拆',
    onOk: async () => {
      const r = await demolish(row, col);
      if (r.ok) {
        sfxError();
        toast('已經拆掉了', 'good');
        announce(`已拆除 ${buildingDisplayName(r.cell.type, r.cell.level)}`);
      }
      await renderBoard();
      await renderTopbar();
    },
  });
}

/** 退休（Lv.4 → 永久收藏） */
function onRetire() {
  if (!detailCell) return;
  const { row, col } = detailCell;
  // ★ 純顯示名稱（不含「點一下查看」等無障礙操作提示）
  const label = detailCell.type
    ? buildingDisplayName(detailCell.type, detailCell.level)
    : '這棟建築';
  closeModal(el.buildingModal);
  openConfirm({
    title: '確定要退休嗎？',
    text: `確定要退休【${label}】嗎？\n退休後會得到 500 金幣，\n這棟建築會永久收藏起來喔。`,
    okLabel: '💰 確定退休',
    cancelLabel: '❌ 先不要',
    onOk: async () => {
      const r = await retire(row, col);
      if (r.ok) {
        sfxReward();
        toast(`退休成功！得到 ${r.coins} 金幣`, 'good');
        announce(`已退休，得到 ${r.coins} 金幣`);
        await afterMilestoneCheck();
      } else {
        sfxError();
        toast('只有最高等級的建築才能退休喔');
      }
      await renderBoard();
      await renderTopbar();
    },
  });
}

/* =========================================================================
   ★ 記事（兩步漸進式）
   ========================================================================= */

/** 開啟記事 Step 1 */
async function openNoteModal() {
  sfxTap();
  await renderNoteStep1();
  el.noteTitle.textContent = '記事';
  el.noteStep1.hidden = false;
  el.noteStep2.hidden = true;
  el.noteFoot.hidden = true;
  pendingNoteBuilding = null;
  openModal(el.noteModal, null);
}

/**
 * ★ 語音確認完成 → 走**同一套**防呆 / 進度 / 原子交易（與手動點擊完全相同）。
 */
async function onVoiceConfirm(payload) {
  const type = payload?.type;
  const itemName = String(payload?.itemName || '').trim();
  if (!type || !itemName) {
    sfxError();
    toast('請先選類別並輸入名稱喔！', 'bad');
    return;
  }
  sfxTap();
  const extra = {};
  if (payload.amount != null && Number(payload.amount) > 0) {
    extra.amount = Number(payload.amount);
  }
  await submitNote(type, itemName, 'voice', extra);
}

/**
 * ★ 主 App 每日事件提示（記事 Step 1）
 *   今日主 App 已完成的日常提醒數 > 0 → 提示「可新增建築」。
 *   讀不到／格式不符 → 0 → 不顯示（原本流程完全不受影響）。
 */
function updateMainAppNoteHint() {
  const old = document.getElementById('mainapp-note-hint');
  if (old) old.remove();

  let done = 0;
  try { done = getMainAppTodayCompletedCount(); } catch (_) { done = 0; }
  if (done <= 0) return;

  const hint = document.createElement('p');
  hint.id = 'mainapp-note-hint';
  hint.className = 'note__hint note__hint--mainapp';
  hint.textContent = `✅ 今日已完成 ${done} 項日常提醒，可新增建築`;
  const host = el.noteCats && el.noteCats.parentNode;
  if (host) host.insertBefore(hint, el.noteCats);
}

// ★ 主 App 在另一分頁完成提醒 → storage 事件 → 同步更新記事內的提示
document.addEventListener('town:main-app-today', () => {
  try { updateMainAppNoteHint(); } catch (_) { /* noop */ }
});

/** 渲染 Step 1：6 大類大按鈕（顯示今日進度） */
async function renderNoteStep1() {
  const todayKey = localDateKey();
  el.noteCats.innerHTML = '';

  // ★ 語音快速記事（主動顯示於最上方槽位；不支援時顯示柔和提示）
  if (voiceController) {
    voiceController.destroy();
    voiceController = null;
  }
  voiceController = mountVoiceSlot(el.noteVoiceSlot, {
    onConfirm: (payload) => { onVoiceConfirm(payload).catch(() => {}); },
    getFriends: () => getFriends(),
  });

  // ★ 主 App 每日事件連動提示（跨 App）
  updateMainAppNoteHint();

  for (const category of CATEGORIES) {
    const p = await getTodayProgress(category.type, todayKey);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'note__cat';
    btn.dataset.type = category.type;
    const done = p.granted || p.current_count >= p.target;

    const icon = document.createElement('span');
    icon.className = 'note__cat-icon';
    icon.textContent = category.emoji;
    const label = document.createElement('span');
    label.className = 'note__cat-label';
    label.textContent = category.actionLabel;
    const count = document.createElement('span');
    count.className = 'note__cat-count';
    count.textContent = done ? '已完成 ✓' : `${p.current_count}/${p.target}`;

    btn.append(icon, document.createTextNode(' '), label, document.createTextNode(' '), count);
    btn.setAttribute('aria-label',
      `${category.emoji} ${category.actionLabel}，今天 ${done ? '已完成' : `已完成 ${p.current_count} 次，共 ${p.target} 次`}`);
    btn.addEventListener('click', () => { sfxTap(); openNoteStep2(category.type); });
    el.noteCats.appendChild(btn);
  }
}

/** 開啟 Step 2（依類別差異化欄位） */
async function openNoteStep2(type) {
  currentNoteType = type;
  const category = getCategory(type);
  if (voiceController) voiceController.reset();
  // ★ 換類別 → 先停掉上一個類別的聽寫（麥克風不可留在背景）
  destroyDictations();
  el.noteTitle.textContent = `${category.emoji} ${category.actionLabel}`;
  el.noteStep1.hidden = true;
  el.noteStep2.hidden = false;
  el.noteFoot.hidden = true;
  pendingNoteBuilding = null;

  await renderNoteStep2(type);
  openModal(el.noteModal, null);
}

/** 目前 Step 2 的類別 */
let currentNoteType = null;

/** 渲染 Step 2 內容 */
async function renderNoteStep2(type) {
  const body = el.noteStep2Body;
  body.innerHTML = '';
  // ★ 重新渲染 Step 2 → 先停掉舊的聽寫
  destroyDictations();
  const todayKey = localDateKey();
  const p = await getTodayProgress(type, todayKey);

  // ── 藥局：4 小時智慧提示 + 延後提醒卡 ──
  if (type === 'medicine') {
    await renderMedicineSafetyCard(body);
  }

  // ── 進度列 ──
  const progress = document.createElement('p');
  progress.className = 'note__progress';
  progress.textContent = p.granted
    ? `今天的${getCategory(type).actionLabel}目標已經完成囉 ✓`
    : `今天已經 ${p.current_count} / ${p.target} 次`;
  body.appendChild(progress);

  switch (type) {
    case 'medicine': await renderMedicineStep(body, p); break;
    case 'vault': await renderVaultStep(body, type); break;
    case 'social': await renderSocialStep(body, type); break;
    default: await renderQuickStep(body, type); break;
  }
}

/** 一般類別（water / garden / wellness）：內建快捷 + 歷史前 3 高頻快捷 */
async function renderQuickStep(body, type) {
  const top = await getTopPresets(type, 3);

  // ★ 喝水：永久提供 3 顆內建 cc 快捷按鈕（不依賴歷史紀錄）
  if (type === 'water') {
    const section = document.createElement('div');
    section.className = 'note__section';
    const title = document.createElement('p');
    title.className = 'note__section-title';
    title.textContent = '快速記錄（點一下就好）';
    section.appendChild(title);
    const row = document.createElement('div');
    row.className = 'note__grid';
    for (const q of WATER_QUICK_CC) {
      row.appendChild(makeQuickButton(q.label, () => submitNote('water', q.name, 'quick', { amount: q.amount })));
    }
    section.appendChild(row);
    body.appendChild(section);
  }

  // 使用者自己的歷史快捷（自訂項目）
  if (top.length) {
    const section = document.createElement('div');
    section.className = 'note__section';
    const title = document.createElement('p');
    title.className = 'note__section-title';
    title.textContent = '常常記的（點一下就好）';
    section.appendChild(title);
    const row = document.createElement('div');
    row.className = 'note__grid';
    for (const preset of top) {
      row.appendChild(makeQuickButton(preset.itemName, () => submitNote(type, preset.itemName, 'quick')));
    }
    section.appendChild(row);
    body.appendChild(section);
  } else if (type !== 'water') {
    // ★ 空白清單時不再寫「按下面的按鈕記一次吧」（下方其實沒有按鈕 → 文案矛盾）
    const hint = document.createElement('p');
    hint.className = 'empty';
    hint.textContent = '還沒有紀錄過，可以直接在下面輸入名稱。';
    body.appendChild(hint);
  }

  // 自訂名稱
  const custom = makeCustomNameBlock(type);
  body.appendChild(custom);
}

/** 記帳：快捷 + 選填金額 + 大顆快捷金額 */
async function renderVaultStep(body, type) {
  const top = await getTopPresets(type, 3);
  if (top.length) {
    const section = document.createElement('div');
    section.className = 'note__section';
    const title = document.createElement('p');
    title.className = 'note__section-title';
    title.textContent = '常常記的（點一下就好）';
    section.appendChild(title);
    const row = document.createElement('div');
    row.className = 'note__grid';
    for (const preset of top) {
      row.appendChild(makeQuickButton(preset.itemName, () => submitNote(type, preset.itemName, 'quick')));
    }
    section.appendChild(row);
    body.appendChild(section);
  }

  // 選填金額
  const amountBlock = document.createElement('div');
  amountBlock.className = 'note__section';
  const amountTitle = document.createElement('p');
  amountTitle.className = 'note__section-title';
  amountTitle.textContent = '花了多少錢？（可以不填）';
  amountBlock.appendChild(amountTitle);

  const amountRow = document.createElement('div');
  amountRow.className = 'note__amounts';
  for (const amount of VAULT_QUICK_AMOUNTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--step';
    btn.textContent = `+$${amount}`;
    btn.addEventListener('click', () => {
      sfxTap();
      const input = document.getElementById('note-amount');
      input.value = String(Number(input.value || 0) + amount);
    });
    amountRow.appendChild(btn);
  }
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn btn--step';
  clearBtn.textContent = '清除';
  clearBtn.addEventListener('click', () => {
    sfxTap();
    const input = document.getElementById('note-amount');
    input.value = '';
  });
  amountRow.appendChild(clearBtn);
  amountBlock.appendChild(amountRow);

  const field = document.createElement('div');
  field.className = 'field';
  const label = document.createElement('label');
  label.className = 'field__label';
  label.setAttribute('for', 'note-amount');
  label.textContent = '金額（選填）';
  const input = document.createElement('input');
  input.className = 'field__input';
  input.id = 'note-amount';
  input.type = 'number';
  input.inputMode = 'numeric';
  input.min = '0';
  input.placeholder = '例如 200';
  field.append(label, input);
  amountBlock.appendChild(field);
  body.appendChild(amountBlock);

  // 送出（不填金額也可送出）
  const submit = document.createElement('button');
  submit.type = 'button';
  submit.className = 'btn btn--primary btn--block';
  submit.textContent = '✅ 記下來';
  submit.addEventListener('click', () => {
    const amount = Number(input.value || 0);
    const label = amount > 0 ? `${amount}元` : '花費';
    submitNote('vault', label, 'manual', { amount: amount > 0 ? amount : null });
  });
  body.appendChild(submit);

  // ★ 自訂名稱（含「🎤 用說的填」→ 語音填字時自動保留金額）
  body.appendChild(makeCustomNameBlock('vault', {
    getExtra: () => {
      const amountInput = document.getElementById('note-amount');
      const amount = Number(amountInput?.value || 0);
      return amount > 0 ? { amount } : {};
    },
  }));
}

/** 關心朋友：朋友大按鈕 + 互動方式 */
async function renderSocialStep(body, type) {
  const friends = await getFriends();
  const unlocked = friends.filter((f) => Number(f.unlocked) === 1);

  const section = document.createElement('div');
  section.className = 'note__section';
  const title = document.createElement('p');
  title.className = 'note__section-title';
  title.textContent = unlocked.length ? '今天想跟誰聯絡？' : '今天有跟朋友聯絡嗎？';
  section.appendChild(title);

  const row = document.createElement('div');
  row.className = 'note__grid';
  for (const f of unlocked) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--soft note__friend';
    btn.innerHTML = `<span class="note__friend-avatar" aria-hidden="true">${f.avatar}</span><span>${f.name}</span>`;
    btn.addEventListener('click', () => {
      sfxTap();
      submitNote('social', f.name, 'manual');
    });
    row.appendChild(btn);
  }
  if (!unlocked.length) {
    const hint = document.createElement('p');
    hint.className = 'empty';
    // ★ 名單可以被刪到 0 人 → 引導去新增第一位朋友
    hint.textContent = friends.length
      ? '還沒有可以聊天的朋友喔～多記幾次茶館紀錄，他們就會來找您聊天了。'
      : '還沒有朋友喔～按下面的「👥 朋友名單」把第一位朋友加進來吧！';
    section.appendChild(hint);
  }
  section.appendChild(row);

  // ★ 朋友名單入口（新增／編輯／刪除朋友）
  const manageBtn = document.createElement('button');
  manageBtn.type = 'button';
  manageBtn.className = 'btn btn--ghost btn--block';
  manageBtn.textContent = '👥 朋友名單（新增／修改／刪除）';
  manageBtn.addEventListener('click', () => {
    sfxTap();
    closeModal(el.noteModal);
    showFriendsList();
  });
  section.appendChild(manageBtn);

  body.appendChild(section);

  // 互動方式快捷
  const methodSection = document.createElement('div');
  methodSection.className = 'note__section';
  const methodTitle = document.createElement('p');
  methodTitle.className = 'note__section-title';
  methodTitle.textContent = '怎麼聯絡的？';
  methodSection.appendChild(methodTitle);
  const methodRow = document.createElement('div');
  methodRow.className = 'note__grid';
  for (const method of SOCIAL_METHODS) {
    methodRow.appendChild(makeQuickButton(method, () => submitNote('social', method, 'quick')));
  }
  methodSection.appendChild(methodRow);
  body.appendChild(methodSection);

  body.appendChild(makeCustomNameBlock('social'));
}

/** 吃藥：進行中藥品 + 方案管理 */
async function renderMedicineStep(body, p) {
  const { active } = await getMedicationList();

  const section = document.createElement('div');
  section.className = 'note__section';
  const title = document.createElement('p');
  title.className = 'note__section-title';
  title.textContent = '要吃哪一種藥？';
  section.appendChild(title);

  const row = document.createElement('div');
  row.className = 'note__grid';
  for (const med of active) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--soft note__med';
    const times = getReminderTimes(med);
    btn.innerHTML =
      `<span class="note__med-name">${med.itemName}</span>` +
      `<span class="note__med-sub">每天 ${med.dailyCount} 次 · ${times.join(' / ')}</span>`;
    btn.addEventListener('click', () => {
      sfxTap();
      submitNote('medicine', med.itemName, 'quick', {
        regimen: { dailyCount: med.dailyCount, courseDays: med.courseDays, startDate: med.startDate },
      });
    });
    row.appendChild(btn);
  }
  if (!active.length) {
    const hint = document.createElement('p');
    hint.className = 'empty';
    hint.textContent = '還沒有進行中的藥品方案，先新增一種吧。';
    section.appendChild(hint);
  }
  section.appendChild(row);
  body.appendChild(section);

  // 可折疊的方案管理
  const details = document.createElement('details');
  details.className = 'note__details';
  const summary = document.createElement('summary');
  summary.textContent = '💊 新增／管理藥品方案';
  details.appendChild(summary);

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'btn btn--soft btn--block';
  addBtn.textContent = '➕ 登記新藥';
  addBtn.addEventListener('click', () => { sfxTap(); openMedicationSetup(null); });
  details.appendChild(addBtn);

  if (active.length) {
    const manageTitle = document.createElement('p');
    manageTitle.className = 'note__section-title';
    manageTitle.textContent = '進行中的方案（點一下可以改）';
    details.appendChild(manageTitle);
    const mrow = document.createElement('div');
    mrow.className = 'note__grid';
    for (const med of active) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--step';
      btn.textContent = `✏️ ${med.itemName}`;
      btn.addEventListener('click', () => { sfxTap(); openMedicationSetup(med); });
      mrow.appendChild(btn);
    }
    details.appendChild(mrow);
  }
  body.appendChild(details);

  // 手動微調今日次數
  const targetRow = document.createElement('div');
  targetRow.className = 'note__section';
  const targetTitle = document.createElement('p');
  targetTitle.className = 'note__section-title';
  targetTitle.textContent = '今天要吃幾次？（可以自己調整）';
  targetRow.appendChild(targetTitle);
  const targetBtns = document.createElement('div');
  targetBtns.className = 'rec-target';
  for (let i = 1; i <= 4; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--step' + (p.target === i ? ' is-on' : '');
    btn.textContent = `${i} 次`;
    btn.addEventListener('click', async () => {
      sfxTap();
      await setManualTarget('medicine', i);
      await renderNoteStep2('medicine');
      await renderBoard();
      toast(`已設定今天吃 ${i} 次藥`, 'good');
    });
    targetBtns.appendChild(btn);
  }
  targetRow.appendChild(targetBtns);
  body.appendChild(targetRow);

  // ★ 保底：沒有進行中的藥品時，仍可以直接輸入藥名記錄
  body.appendChild(makeCustomNameBlock('medicine'));
}

/** 產生一個快捷大按鈕 */
function makeQuickButton(label, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn--soft';
  btn.textContent = label;
  btn.addEventListener('click', () => { sfxTap(); onClick(); });
  return btn;
}

/* ---------------------------------------------------------------------------
   ★ Step 2 欄位語音聽寫（「🎤 用說的填」）
   ------------------------------------------------------------------------- */

/** 目前開啟中的聽寫工作階段（key → session）。關閉視窗 / 換頁時一定要銷毀（麥克風不可留在背景） */
const dictationSessions = new Map();

/** 銷毀指定（或全部）聽寫工作階段 */
function destroyDictations(key = null) {
  const keys = key === null ? [...dictationSessions.keys()] : [key];
  for (const k of keys) {
    const s = dictationSessions.get(k);
    if (!s) continue;
    try { s.destroy(); } catch { /* 已停止 */ }
    dictationSessions.delete(k);
  }
}

/**
 * ★ 建立「🎤 用說的填」控制項（複用 voice.js 的慢速收音引擎）。
 *
 * · 辨識完成 → 直接把名稱填入輸入框（water 保留 cc、vault 同步金額欄）
 * · 不支援語音 → 顯示柔和不可用提示（不報錯、不隱藏按鈕）
 * · 收音中顯示即時預覽 + 「⏹ 我說完了」按鈕
 *
 * @param {HTMLInputElement} input 要填入的輸入框
 * @param {string} type 目前類別
 * @param {{onFilled?: (result:{name:string, amount:number|null, unit:string}) => void,
 *          button?: HTMLElement, preferRaw?: boolean, key?: string}} [opts]
 * @returns {{element: HTMLElement, destroy: () => void}}
 */
function mountDictationControl(input, type, opts = {}) {
  const {
    onFilled = () => {}, button: existingBtn = null, preferRaw = false,
    key = `step2-${type}`,
  } = opts;

  const wrap = document.createElement('div');
  wrap.className = 'note__dictation';

  const btn = existingBtn || document.createElement('button');
  if (!existingBtn) {
    btn.type = 'button';
    btn.className = 'btn btn--soft btn--block note__dictation-btn';
    btn.id = `note-dictate-${type}`;
    btn.textContent = '🎤 用說的填';
  }

  const status = document.createElement('p');
  status.className = 'note__dictation-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.hidden = true;

  const stop = document.createElement('button');
  stop.type = 'button';
  stop.className = 'btn btn--ghost btn--block';
  stop.textContent = VOICE_DONE_TEXT;
  stop.hidden = true;

  let session = null;

  const resetUI = () => {
    if (session) {
      try { session.destroy(); } catch { /* 已停止 */ }
      dictationSessions.delete(key);
      session = null;
    }
    btn.disabled = false;
    btn.textContent = '🎤 用說的填';
    stop.hidden = true;
  };

  btn.addEventListener('click', () => {
    sfxTap();
    if (session) {
      // 已在收音 → 這一下就是「我說完了」
      session.stop();
      return;
    }
    // ★ 不支援語音 → 柔和提示（不報錯、不崩潰）
    if (!isVoiceSupported()) {
      status.hidden = false;
      status.textContent = VOICE_UNSUPPORTED_TEXT;
      return;
    }
    status.hidden = false;
    status.textContent = '🎤 正在聽您說話，請慢慢說…';
    btn.disabled = true;
    btn.textContent = '🎤 正在聽…';
    stop.hidden = false;

    session = createSlowVoiceSession({
      onPartial: (text) => {
        status.hidden = false;
        status.textContent = text ? `聽到：${text}` : '🎤 正在聽您說話，請慢慢說…';
      },
      onFinal: (text) => {
        const result = buildDictationFill(text, type, { preferRaw });
        resetUI();
        input.value = result.name;
        input.focus();
        status.hidden = false;
        status.textContent = `已填入：${result.name}（可以再修改）`;
        onFilled(result);
      },
      onError: (message) => {
        resetUI();
        status.hidden = false;
        status.textContent = message;
      },
      onUnsupported: () => {
        resetUI();
        status.hidden = false;
        status.textContent = VOICE_UNSUPPORTED_TEXT;
      },
    });
    dictationSessions.set(key, session);
    session.start();
  });

  stop.addEventListener('click', () => {
    sfxTap();
    if (session) session.stop();
  });

  wrap.append(btn, status, stop);
  return { element: wrap, destroy: resetUI };
}

/**
 * ★ 自訂名稱區塊（含「🎤 用說的填」語音聽寫 + 空白輸入 inline 防呆）。
 *
 * @param {string} type 類別
 * @param {{getExtra?: () => object}} [opts] 送出時額外的資料（例如 vault 的金額）
 */
function makeCustomNameBlock(type, opts = {}) {
  const { getExtra = () => ({}) } = opts;
  const category = getCategory(type);

  const wrap = document.createElement('div');
  wrap.className = 'note__section';
  const title = document.createElement('p');
  title.className = 'note__section-title';
  title.textContent = '其他的名稱';
  wrap.appendChild(title);

  const field = document.createElement('div');
  field.className = 'field';
  const label = document.createElement('label');
  label.className = 'field__label';
  label.setAttribute('for', `note-custom-${type}`);
  label.textContent = '自己打一個名稱';
  const input = document.createElement('input');
  input.className = 'field__input';
  input.id = `note-custom-${type}`;
  input.type = 'text';
  input.autocomplete = 'off';
  input.enterkeyhint = 'done';
  // ★ 各類別專屬提示字（喝水不再顯示「例如：降血壓藥」）
  input.placeholder = category.inputPlaceholder || '例如：…';
  field.append(label, input);

  // ★ 空白輸入的 inline 溫和提示（不可靜默無反應、不可寫入空白名稱）
  const hint = document.createElement('p');
  hint.className = 'note__inline-hint';
  hint.id = `note-custom-hint-${type}`;
  hint.setAttribute('role', 'alert');
  hint.hidden = true;
  field.appendChild(hint);
  wrap.appendChild(field);

  // ★ 語音聽寫（所有含名稱輸入的類別都支援）
  const dictation = mountDictationControl(input, type, {
    onFilled: (result) => {
      // vault：偵測到金額 → 同步填入選填金額欄
      if (type === 'vault' && result.amount != null) {
        const amountInput = document.getElementById('note-amount');
        if (amountInput) amountInput.value = String(result.amount);
      }
      hint.hidden = true;
    },
  });
  wrap.appendChild(dictation.element);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = `note-submit-${type}`;
  btn.className = 'btn btn--primary btn--block';
  btn.textContent = '✅ 記下來';
  btn.addEventListener('click', () => {
    const name = input.value.trim();
    if (!name) {
      sfxError();
      hint.textContent = '請先輸入名稱，或用上面的「🎤 用說的填」說出來喔！';
      hint.hidden = false;
      input.focus();
      return;
    }
    hint.hidden = true;
    submitNote(type, name, 'manual', getExtra());
  });
  wrap.appendChild(btn);
  return wrap;
}

/* =========================================================================
   ★ 防呆（分流冷卻）
   ========================================================================= */
async function submitNote(type, itemName, source = 'manual', extra = {}) {
  const name = String(itemName || '').trim();
  if (!name) {
    sfxError();
    toast('請先輸入名稱喔！', 'bad');
    return;
  }

  const info = await checkDuplicate(type);
  if (info.blocked) {
    openDedupeModal(type, name, source, info, extra);
    return;
  }
  const result = await commitRecord({ type, itemName: name, source, ...extra });
  await afterNoteRecord(result);
}

function openDedupeModal(type, itemName, source, info, extra) {
  pendingDedupe = { type, itemName, source, info, extra };
  const copy = buildDedupeCopy(info, info.lastLog.itemName);
  el.dedupeTitle.textContent = copy.title;
  el.dedupeText.textContent = copy.message;
  el.dedupePrimary.textContent = copy.primaryLabel;
  el.dedupeCancel.textContent = copy.cancelLabel;
  // ★ 藥局才提供「延後 30 分鐘再提醒」
  el.dedupeSnooze.hidden = type !== 'medicine';
  openModal(el.dedupeModal, null);
}

/** 防呆：選「新的事件／吃另一種藥」 */
async function onDedupePrimary() {
  const pending = pendingDedupe;
  if (!pending) return;
  closeModal(el.dedupeModal);

  if (pending.info.isMedicine) {
    openMedicationPicker(pending);
    return;
  }

  const result = await commitRecord({
    type: pending.type,
    itemName: pending.itemName,
    source: pending.source,
    counted: shouldCountAfterDedupe(pending.info),
    isDuplicateGuard: true,
    ...pending.extra,
  });
  await afterNoteRecord(result);
}

/** 防呆：選「不小心按錯了」 */
function onDedupeCancel() {
  pendingDedupe = null;
  closeModal(el.dedupeModal);
  sfxTap();
  toast('好喔，沒有記錄。');
}

/** 防呆：選「延後 30 分鐘再提醒」 */
async function onDedupeSnooze() {
  const pending = pendingDedupe;
  closeModal(el.dedupeModal);
  pendingDedupe = null;
  await doSnooze(pending?.itemName || '服藥');
}

/* =========================================================================
   ★ 藥品清單（「吃另一種藥」）
   ========================================================================= */
async function openMedicationPicker(pending) {
  const todayKey = localDateKey();
  const { active, ended } = await getMedicationList(todayKey);
  el.medPickList.innerHTML = '';

  if (!active.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '還沒有進行中的藥品，請按下面的按鈕登記一種。';
    el.medPickList.appendChild(empty);
  }

  for (const p of active) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--soft';
    btn.textContent = `${p.itemName}（每天 ${p.dailyCount} 次）`;
    btn.addEventListener('click', async () => {
      sfxTap();
      closeModal(el.medPickModal);
      const result = await commitRecord({
        type: 'medicine',
        itemName: p.itemName,
        source: pending.source,
        counted: false,                 // ★ 同一服藥時段 → 0 進度、0 金幣
        isDuplicateGuard: true,
        regimen: { dailyCount: p.dailyCount, courseDays: p.courseDays, startDate: p.startDate },
      });
      await afterNoteRecord(result);
    });
    el.medPickList.appendChild(btn);
  }

  if (ended.length) {
    const note = document.createElement('p');
    note.className = 'empty';
    note.textContent = `已結束療程：${ended.map((p) => p.itemName).join('、')}（歷史紀錄仍保留）`;
    el.medPickList.appendChild(note);
  }

  el.medPickNew.onclick = () => {
    sfxTap();
    closeModal(el.medPickModal);
    openMedicationSetup(pending);
  };

  openModal(el.medPickModal, null);
}

/* =========================================================================
   ★ 記事完成後的回饋（含零斷點蓋房）
   ========================================================================= */
async function afterNoteRecord(result) {
  sfxRecord();
  vibrate(60);
  if (voiceController) voiceController.reset();
  await renderTopbar();
  await renderBoard();

  const category = getCategory(result.log.type);

  // 茶館紀錄 → 可能解鎖新朋友
  if (result.log.type === 'social' && result.counted) {
    const newFriends = await syncFriends();
    if (newFriends.length) {
      toast(`🎉 ${newFriends.map((f) => f.name).join('、')} 來找你聊天了！`, 'good');
      await renderFriends();
    }
  }
  await afterMilestoneCheck();

  if (result.granted && result.building) {
    // ★ 零斷點蓋房：當下立即顯示兩顆大按鈕
    pendingNoteBuilding = result.building;
    const name = getBuildingName(currentThemeId, result.building.type, result.building.level);
    el.noteTitle.textContent = `獲得【${name}】！`;
    el.noteStep1.hidden = true;
    el.noteStep2.hidden = true;
    el.noteFoot.hidden = false;
    sfxReward();
    vibrate([60, 40, 60]);
    announce(`恭喜！獲得${name}`);
    return;
  }

  if (result.coinFull) {
    // ★ 超額紀錄：0 金幣，溫和提示
    toast('已記錄！（今日此項金幣已領滿）', 'good');
    announce(`已記錄 ${result.log.itemName}`);
  } else {
    toast(randomCheer(CHEERS.record), 'good');
    announce(`已記錄 ${result.log.itemName}`);
  }
  closeModal(el.noteModal);
  void category;
}

function randomCheer(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/* =========================================================================
   ★ 4 小時安全間隔 + 延後 30 分鐘雙軌
   ========================================================================= */

/** 取最近一筆 medicine 紀錄 */
async function getLastMedicineLog() {
  const logs = await getLogsByType('medicine', 1);
  return logs[0] || null;
}

/** 渲染「未滿 4 小時」提示卡（吃藥 Step 2 最上方） */
async function renderMedicineSafetyCard(body) {
  const last = await getLastMedicineLog();
  if (!last) return;

  const nextSafeTs = (last.time_stamp || 0) + MEDICINE_SAFE_INTERVAL_MINUTES * 60000;
  const now = Date.now();
  if (now >= nextSafeTs) return;    // 已過安全間隔 → 不顯示

  const remainMin = Math.max(1, Math.ceil((nextSafeTs - now) / 60000));
  const suggest = new Date(nextSafeTs);

  const card = document.createElement('div');
  card.className = 'note__safety';
  card.id = 'med-safety-card';

  const text = document.createElement('p');
  text.className = 'note__safety-text';
  text.textContent =
    `上次服藥為 ${formatClock(last.time_stamp)}，距離滿 4 小時還差 ${remainMin} 分鐘` +
    `（建議 ${formatClock(suggest.getTime())} 再吃）`;
  card.appendChild(text);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn--primary btn--block';
  btn.id = 'med-snooze-btn';
  btn.textContent = '⏰ 延後 30 分鐘再提醒我';
  btn.addEventListener('click', () => { sfxTap(); doSnooze('服藥'); });
  card.appendChild(btn);

  body.appendChild(card);
}

/**
 * ★ 延後 30 分鐘（雙軌）：
 *   1. 產出單次不重複的 `.ics` 補提醒檔 → 交給手機原生行事曆
 *   2. 寫入 `meta['medicineSnooze']` → 站內到時自動彈窗
 */
async function doSnooze(label) {
  const now = Date.now();
  const until = now + SNOOZE_MINUTES * 60000;
  const hhmm = formatClock(until);

  // 軌 1：.ics
  try {
    const ics = buildSnoozeIcs({ name: label || '服藥', at: until });
    downloadTextFile('medicine-snooze.ics', ics);
  } catch (err) {
    console.warn('[silver-city] 產生延後 .ics 失敗：', err);
  }

  // 軌 2：meta
  await setMedicineSnooze({
    snoozeUntil: until,
    message: `⏰ ${hhmm} 該吃藥囉！`,
    createdAt: now,
  });
  snoozeShown = false;

  sfxTap();
  toast(`⏰ 已設定 ${hhmm} 補提醒`, 'good');
  announce(`已設定 ${hhmm} 補提醒`);
  closeModal(el.noteModal);
  await renderNoteSnoozeBadge();
}

/** 檢查延後提醒是否到期（前台） */
async function checkSnooze() {
  const snooze = await getMedicineSnooze();
  if (!snooze) { snoozeShown = false; return; }
  if (Date.now() < snooze.snoozeUntil) return;
  if (snoozeShown) return;
  snoozeShown = true;

  sfxMilestone();
  vibrate([80, 60, 80]);
  el.snoozeText.textContent = snooze.message || '⏰ 該吃藥囉！';
  openModal(el.snoozeModal, null);
  await renderNoteSnoozeBadge();
}

/** 吃藥卡片上的「已設定補提醒」標記 */
async function renderNoteSnoozeBadge() {
  const snooze = await getMedicineSnooze();
  const badge = document.getElementById('med-snooze-badge');
  if (!badge) return;
  if (snooze) {
    badge.textContent = `⏰ 已設定 ${formatClock(snooze.snoozeUntil)} 補提醒`;
    badge.hidden = false;
  } else {
    badge.hidden = true;
  }
}

/* =========================================================================
   ★ 藥品方案（服藥時間 / .ics）
   ========================================================================= */
function openMedicationSetup(existing = null, pending = null) {
  medDraft = {
    template: existing ? (existing.courseDays ? 'short' : 'long') : 'short',
    dailyCount: existing?.dailyCount ?? MEDICATION_TEMPLATES.short.defaultDailyCount,
    courseDays: existing?.courseDays ?? MEDICATION_TEMPLATES.short.defaultCourseDays,
    bedtime: false,
    reminderTimes: existing ? getReminderTimes(existing) : undefined,
    existing,
    pending,
  };
  el.medSetupName.value = existing?.itemName || '';
  el.medSetupBedtime.checked = false;
  renderMedSetup();
  mountMedSetupDictation();
  openModal(el.medSetupModal, null);
}

/* ---------------------------------------------------------------------------
   ★ 新增藥品名稱 → 也支援「🎤 用說的填」
   ------------------------------------------------------------------------- */
let medSetupDictation = null;

/** 把語音聽寫掛到「藥品名稱」欄位旁 */
function mountMedSetupDictation() {
  const host = el.medSetupDictation;
  if (!host) return;
  if (medSetupDictation) {
    try { medSetupDictation.destroy(); } catch { /* 已停止 */ }
    medSetupDictation = null;
  }
  host.innerHTML = '';
  const ctl = mountDictationControl(el.medSetupName, 'medicine', {
    // 藥品名稱要保留原話（使用者說「降血壓藥」就填「降血壓藥」）
    preferRaw: true,
    key: 'med-setup',
    onFilled: () => { el.medSetupName.focus(); },
  });
  host.appendChild(ctl.element);
  medSetupDictation = ctl;
}

/** 重繪藥品設定視窗 */
function renderMedSetup() {
  const short = medDraft.template === 'short';
  el.medSetupShort.classList.toggle('is-on', short);
  el.medSetupLong.classList.toggle('is-on', !short);
  el.medSetupBedtimeWrap.hidden = !short;
  el.medSetupCourseField.hidden = !short;

  // 每日次數
  el.medSetupDaily.innerHTML = '';
  const maxDaily = short ? MEDICATION_TEMPLATES.short.maxDailyCount : MEDICATION_TEMPLATES.long.maxDailyCount;
  for (let i = 1; i <= maxDaily; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--step' + (medDraft.dailyCount === i ? ' is-on' : '');
    btn.textContent = `${i} 次/日`;
    btn.setAttribute('aria-pressed', medDraft.dailyCount === i ? 'true' : 'false');
    btn.addEventListener('click', () => {
      sfxTap();
      // ★ 切換次數 → 同步增減時段（保留已手動調整的前幾格）
      medDraft.dailyCount = i;
      medDraft.reminderTimes = syncReminderTimes(medDraft.reminderTimes, i);
      renderMedSetup();
    });
    el.medSetupDaily.appendChild(btn);
  }

  // 療程天數
  el.medSetupCourse.innerHTML = '';
  if (short) {
    for (let d = 1; d <= MEDICATION_LIMITS.courseDays.max; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--step' + (medDraft.courseDays === d ? ' is-on' : '');
      btn.textContent = `${d} 天`;
      btn.setAttribute('aria-pressed', medDraft.courseDays === d ? 'true' : 'false');
      btn.addEventListener('click', () => {
        sfxTap();
        medDraft.courseDays = d;
        renderMedSetup();
      });
      el.medSetupCourse.appendChild(btn);
    }
  }

  // ★ 服藥時間（原生 time input）
  const times = medDraft.reminderTimes
    && medDraft.reminderTimes.length
    ? medDraft.reminderTimes
    : syncReminderTimes([], medDraft.dailyCount);
  medDraft.reminderTimes = times;

  el.medSetupTimes.innerHTML = '';
  times.forEach((hhmm, i) => {
    const row = document.createElement('div');
    row.className = 'med-times__row';
    const label = document.createElement('span');
    label.className = 'med-times__label';
    label.textContent = `第 ${i + 1} 次`;
    const input = document.createElement('input');
    input.type = 'time';
    input.className = 'med-times__input';
    input.value = hhmm;
    input.setAttribute('aria-label', `第 ${i + 1} 次服藥時間`);
    input.addEventListener('change', () => {
      const v = input.value || hhmm;
      medDraft.reminderTimes[i] = v;
    });
    row.append(label, input);
    el.medSetupTimes.appendChild(row);
  });
}

/** 儲存藥品方案 */
async function onMedSetupSave() {
  const name = el.medSetupName.value.trim();
  if (!name) {
    sfxError();
    toast('請先輸入藥品名稱喔！', 'bad');
    el.medSetupName.focus();
    return;
  }
  const short = medDraft.template === 'short';
  const dailyCount = short && medDraft.bedtime
    ? Math.min(MEDICATION_LIMITS.dailyCount.max, medDraft.dailyCount + 1)
    : medDraft.dailyCount;
  const courseDays = short ? medDraft.courseDays : null;

  const pending = medDraft.pending;
  const reminderTimes = [...(medDraft.reminderTimes || [])];

  await saveRegimen({
    itemName: name,
    dailyCount,
    courseDays,
    startDate: localDateKey(),
    reminderTimes,
  });

  await refreshMedicineTarget();
  medDraft = null;
  closeModal(el.medSetupModal);
  sfxRecord();
  toast(`已登記「${name}」`, 'good');

  if (pending) {
    const result = await commitRecord({
      type: 'medicine',
      itemName: name,
      source: pending.source,
      counted: false,
      isDuplicateGuard: true,
      regimen: { dailyCount, courseDays, startDate: localDateKey(), reminderTimes },
    });
    await afterNoteRecord(result);
  }
  await renderBoard();
}

/** 下載療程 .ics */
function onMedSetupIcs() {
  const name = el.medSetupName.value.trim() || '服藥';
  const short = medDraft.template === 'short';
  const times = [...(medDraft.reminderTimes || [])];
  const startDate = localDateKey();
  const courseDays = short ? medDraft.courseDays : null;

  try {
    const ics = buildMedicationIcs({ name, reminderTimes: times, courseDays, startDate });
    downloadTextFile(medicationIcsFilename(name, startDate), ics);
    sfxReward();
    toast('已下載行事曆檔，請用手機的行事曆打開', 'good');
    announce('已下載行事曆提醒檔');
  } catch (err) {
    console.warn('[silver-city] 產生 .ics 失敗：', err);
    sfxError();
    toast('產生行事曆檔失敗了，請再試一次');
  }
}

/* =========================================================================
   ★ 朋友 NPC
   ========================================================================= */
async function renderFriends() {
  const friends = await getFriends();
  el.friends.innerHTML = '';
  const socialLogs = await getLogsByType('social', 999);
  const socialCount = socialLogs.length;

  // ★ 邊界：名單可以被刪到 0 人 → 安全隱藏 NPC，不報錯（步道完全收合）
  el.npcWalkway.classList.toggle('is-empty', !friends.length);
  if (!friends.length) {
    el.friends.hidden = true;
    iso.layoutNpcs();
    return;
  }
  el.friends.hidden = false;

  const unlocked = friends
    .filter((f) => Number(f.unlocked) === 1)
    .sort((a, b) => (a.unlockAtSocialCount || 0) - (b.unlockAtSocialCount || 0));

  if (!unlocked.length) {
    const hint = document.createElement('span');
    hint.className = 'quick__hint';
    hint.textContent = `多跟朋友聯絡（${socialCount} 次），就會有朋友來找你聊天喔～`;
    el.friends.appendChild(hint);
    iso.layoutNpcs();
    return;
  }

  for (const f of unlocked) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'friend';
    btn.setAttribute('aria-label', `跟${f.name}說話`);

    const avatar = document.createElement('span');
    avatar.className = 'friend__avatar';
    avatar.textContent = f.avatar || FRIEND_AVATARS[0];
    if (f.color) avatar.style.setProperty('--friend-color', f.color);
    const label = document.createElement('span');
    label.className = 'friend__name';
    label.textContent = f.name;
    btn.append(avatar, label);

    btn.addEventListener('click', () => onFriendTalk(f));
    el.friends.appendChild(btn);
  }
  // ★ 朋友列高度變了 → 棋盤要重新算
  iso.layoutNpcs();
}

/** 點擊朋友 → 說話 */
function onFriendTalk(friend) {
  sfxTap();
  const greetings = Array.isArray(friend.greetings) && friend.greetings.length
    ? friend.greetings
    : ['你好呀～'];
  const text = greetings[Math.floor(Math.random() * greetings.length)];

  el.friendTalk.textContent = `${friend.avatar} ${friend.name}：${text}`;
  el.friendTalk.hidden = false;
  clearTimeout(friendTalkTimer);
  friendTalkTimer = setTimeout(() => { el.friendTalk.hidden = true; }, 3200);

  const next = {
    ...friend,
    unlocked: 1,
    interactCount: (Number(friend.interactCount) || 0) + 1,
    lastInteractAt: Date.now(),
  };
  putFriend(next).then(() => renderFriends()).catch(() => {});
  announce(`${friend.name}說：${text}`);
}

/**
 * ★ 朋友 NPC 隨機提醒（雙層提醒 b）
 * 每 8–12 秒輪流在其中一位 NPC 頭上冒出氣泡，內容是今日未完成的事項。
 */
async function npcRemind() {
  // 搬家／放置模式 → 不打擾
  if (movingCell || placingItem) return;
  const nodes = el.friends.querySelectorAll('.friend');
  if (!nodes.length) return;

  const todayKey = localDateKey();
  const rows = await getProgressByDate(todayKey);
  const progressMap = new Map(rows.map((r) => [r.type, r]));

  // 今日尚未做過或尚未做完的事項
  const pending = CATEGORIES.filter((c) => {
    const p = progressMap.get(c.type);
    return !p || (!p.granted && p.current_count < p.target);
  });

  let text;
  if (pending.length) {
    const c = pending[Math.floor(Math.random() * pending.length)];
    const p = progressMap.get(c.type);
    const count = p ? `${p.current_count}/${p.target}` : '0/1';
    const phrases = {
      water: `記得喝口水喔 (${count})`,
      medicine: '今天還沒吃藥喔',
      vault: '今天花了多少錢呀？記一下好不好～',
      garden: '今天有出去走一走嗎？',
      social: '今天有跟朋友聯絡嗎？',
      wellness: '今天有好好照顧自己嗎？',
    };
    text = phrases[c.type] || `記得${c.actionLabel}喔 (${count})`;
  } else {
    text = '今天的事都做完囉，真棒！';
  }

  // 輪流挑一位 NPC
  const idx = npcRemindState.index % nodes.length;
  npcRemindState.index = (npcRemindState.index + 1) % nodes.length;
  const target = nodes[idx];

  target.classList.add('is-talking');
  const bubble = document.createElement('span');
  bubble.className = 'friend__bubble';
  bubble.setAttribute('aria-hidden', 'true');
  bubble.textContent = text;
  target.appendChild(bubble);

  setTimeout(() => {
    bubble.remove();
    target.classList.remove('is-talking');
  }, 4200);
}
/** NPC 輪流狀態 */
const npcRemindState = { index: 0 };

/* =========================================================================
   ★ 選單
   ========================================================================= */
function openMenu() {
  sfxTap();
  el.menuList.innerHTML = '';

  const items = [
    { label: '📖 生活紀錄', desc: '看看今天記了什麼', action: async () => { closeModal(el.menuModal); await openHistoryPage(); } },
    { label: '🖼️ 分享今日明信片', desc: '把今天的城市做成圖片', action: async () => { closeModal(el.menuModal); await openPostcardPreview(el.btnMenu); } },
    { label: '💾 資料備份', desc: '存檔與還原整座城市', action: async () => { closeModal(el.menuModal); openBackupPage(); } },
    { label: '📖 重新看教學', desc: '再看一次使用說明', action: async () => { closeModal(el.menuModal); showOnboarding(); } },
    { label: '🎨 主題館', desc: '換一套城市的樣子', action: async () => { closeModal(el.menuModal); await openThemeGallery(); } },
    { label: '✏️ 幫城市取名字', desc: '給自己的城市取個名字', action: async () => { closeModal(el.menuModal); await openCityNameModal(); } },
    { label: '🏆 收藏圖鑑', desc: '退休的建築都在這裡', action: async () => { closeModal(el.menuModal); await renderCollection(); openModal(el.collectionModal, null); } },
    { label: '👥 朋友名單', desc: '來陪你聊天的人', action: async () => { closeModal(el.menuModal); await showFriendsList(); } },
    { label: '🔊 音效', desc: '開關提示聲', action: async () => { closeModal(el.menuModal); await toggleSound(); } },
    { label: '🔍 特大字體（開／關）', desc: '字體再大一些，看得更清楚', action: async () => { closeModal(el.menuModal); await toggleLargeText(); } },
  ];

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'menu__item';
    btn.innerHTML = `<span class="menu__item-label">${item.label}</span><span class="menu__item-desc">${item.desc}</span>`;
    btn.addEventListener('click', () => { sfxTap(); item.action(); });
    el.menuList.appendChild(btn);
  }

  openModal(el.menuModal, null);
}

/* =========================================================================
   ★ 明信片預覽確認彈窗（先看成品 → 選排法 → 再分享／下載）
   ---------------------------------------------------------------------------
   · 🗺️ 依照擺設：忠實呈現使用者在 7×7 上的實際位置（預設）
   · 🧩 集中排列：把建築洗牌後聚成緊密對稱的浮空島
   · 🔀 換個排法：重新洗牌（★ 純預覽計算，IndexedDB 的建築位置完全不變）
   ========================================================================= */
const postcardPreviewState = { mode: POSTCARD_MODE_ACTUAL, canvas: null, data: null };

/** 依目前排法重新渲染預覽（★ 只讀資料庫，不寫回） */
async function renderPostcardPreview() {
  const mode = postcardPreviewState.mode;
  const { canvas, data } = await renderPostcardCanvas(
    mode,
    mode === POSTCARD_MODE_COMPACT ? Math.random : undefined,
  );
  postcardPreviewState.canvas = canvas;
  postcardPreviewState.data = data;
  if (el.postcardPreview) el.postcardPreview.src = canvas.toDataURL('image/png');
  if (el.postcardModeActual) el.postcardModeActual.classList.toggle('is-on', mode === POSTCARD_MODE_ACTUAL);
  if (el.postcardModeCompact) el.postcardModeCompact.classList.toggle('is-on', mode === POSTCARD_MODE_COMPACT);
  if (el.postcardShuffle) el.postcardShuffle.hidden = mode !== POSTCARD_MODE_COMPACT;
}

/** 開啟明信片預覽確認彈窗 */
async function openPostcardPreview(trigger = null) {
  postcardPreviewState.mode = POSTCARD_MODE_ACTUAL;
  await renderPostcardPreview();
  openModal(el.postcardModal, trigger);
}

/** 切換排法（🗺️ 依照擺設／🧩 集中排列） */
async function setPostcardMode(mode) {
  if (postcardPreviewState.mode === mode) return;
  postcardPreviewState.mode = mode;
  await renderPostcardPreview();
}

/* =========================================================================
   ★ 生活紀錄時間軸（Phase 3 上半）
   ---------------------------------------------------------------------------
   · 依「本地 dateKey」由新到舊分組（今天 → 昨天 → 更早）
   · 每筆顯示：時間 / 類別圖示 / 項目名稱 / 金額（有才顯示）
   · 頂部統計：今日完成事項數 + 今日新增／升級建築
   ========================================================================= */

/** 開啟生活紀錄時間軸 */
async function openHistoryPage() {
  await renderHistory();
  openModal(el.historyModal, null);
}

/** 日期標籤：今天 / 昨天 / 11/28 週六 */
function historyDayLabel(dateKey, todayKey) {
  if (dateKey === todayKey) return '今天';
  if (dateKey === addDays(todayKey, -1)) return '昨天';
  return formatCompactDate(dateKey);
}

/** 渲染生活紀錄時間軸 */
async function renderHistory() {
  const todayKey = localDateKey();
  const logs = await getAllLogs();

  // ── 依本地 dateKey 分組 ──
  const groups = new Map();
  for (const log of logs) {
    const key = log.dateKey || localDateKey(new Date(log.time_stamp || Date.now()));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(log);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => (b.time_stamp || 0) - (a.time_stamp || 0));
  }

  // ── 統計 ──
  const isToday = (ts) => localDateKey(new Date(ts || 0)) === todayKey;
  const todayLogs = groups.get(todayKey) || [];
  const warehouse = await getAllWarehouse();
  const grid = await getGrid();
  const newBuildings = warehouse.filter((w) => isToday(w.grantedAt)).length;
  const upgraded = grid.filter((c) => (Number(c.level) || 1) >= 2 && isToday(c.placedAt)).length;

  // ── ★ 本月打卡月曆 ＋ 🔥 連續紀錄天數（時間軸上方）──
  renderCheckin(el.historyCheckin, logs, todayKey);

  // ── 統計 ──
  el.historyStats.innerHTML = '';
  const stats = [
    { num: todayLogs.length, label: '今日完成事項' },
    { num: newBuildings, label: '今日新增建築' },
    { num: upgraded, label: '今日升級建築' },
  ];
  for (const s of stats) {
    const box = document.createElement('div');
    box.className = 'timeline__stat';
    const num = document.createElement('span');
    num.className = 'timeline__stat-num';
    num.textContent = String(s.num);
    const label = document.createElement('span');
    label.className = 'timeline__stat-label';
    label.textContent = s.label;
    box.append(num, label);
    el.historyStats.appendChild(box);
  }

  // ── 時間軸清單（新 → 舊） ──
  el.historyList.innerHTML = '';
  const days = [...groups.keys()].sort((a, b) => (a < b ? 1 : -1));

  if (!days.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '還沒有任何紀錄喔～記下第一件事吧！';
    el.historyList.appendChild(empty);
    return;
  }

  for (const day of days) {
    const items = groups.get(day);
    const details = document.createElement('details');
    details.className = 'timeline__day';
    if (day === todayKey) details.open = true;      // ★ 預設展開今日

    const summary = document.createElement('summary');
    summary.className = 'timeline__dayhead';
    const label = document.createElement('span');
    label.className = 'timeline__daylabel';
    label.textContent = historyDayLabel(day, todayKey);
    const count = document.createElement('span');
    count.className = 'timeline__daycount';
    count.textContent = `${items.length} 件事`;
    summary.append(label, count);
    details.appendChild(summary);

    const ul = document.createElement('ul');
    ul.className = 'timeline__items';
    for (const log of items) {
      const li = document.createElement('li');
      li.className = 'timeline__item';

      const time = document.createElement('span');
      time.className = 'timeline__time';
      time.textContent = formatClock(log.time_stamp);

      const emoji = document.createElement('span');
      emoji.className = 'timeline__emoji';
      emoji.setAttribute('aria-hidden', 'true');
      emoji.textContent = getCategory(log.type).emoji;

      const name = document.createElement('span');
      name.className = 'timeline__name';
      name.textContent = log.itemName;

      li.append(time, emoji, name);

      if (log.amount != null && Number(log.amount) > 0) {
        const amount = document.createElement('span');
        amount.className = 'timeline__amount';
        amount.textContent = log.type === 'water' ? `${log.amount} cc` : `${log.amount} 元`;
        li.appendChild(amount);
      }
      ul.appendChild(li);
    }
    details.appendChild(ul);
    el.historyList.appendChild(details);
  }
}

/** 朋友名單（新增／編輯／刪除） */
async function showFriendsList() {
  await renderFriendsList();
  openModal(el.friendsModal, null);
}

/**
 * ★ 畫出朋友名單清單。
 * 邊界：允許刪到 0 人 → 顯示「新增第一位朋友」的引導。
 */
async function renderFriendsList() {
  const friends = await getFriends();
  const all = friends.sort((a, b) => (a.unlockAtSocialCount || 0) - (b.unlockAtSocialCount || 0));
  el.friendsList.innerHTML = '';

  // ★ 累積茶館紀錄筆數（解鎖階梯的依據）
  const socialCount = (await getLogsByType('social', 9999)).length;

  if (!all.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '還沒有朋友喔～按下面的「➕ 新增朋友」，把您想聊天的人加進來吧！';
    el.friendsList.appendChild(empty);
    return;
  }

  for (const f of all) {
    const unlocked = Number(f.unlocked) === 1;
    const row = document.createElement('div');
    row.className = 'menu__friend' + (unlocked ? '' : ' is-locked');

    const avatar = document.createElement('span');
    avatar.className = 'menu__friend-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = f.avatar || FRIEND_AVATARS[0];
    if (f.color) avatar.style.setProperty('--friend-color', f.color);

    const text = document.createElement('span');
    text.className = 'menu__friend-text';
    const name = document.createElement('span');
    name.className = 'menu__friend-name';
    name.textContent = f.name;
    const state = document.createElement('span');
    state.className = 'menu__friend-state';
    state.textContent = unlocked
      ? `已認識 · 互動 ${f.interactCount || 0} 次`
      : `再記 ${Math.max(0, (f.unlockAtSocialCount || 0) - socialCount)} 次茶館紀錄就會認識`;
    text.append(name, state);

    const actions = document.createElement('div');
    actions.className = 'menu__friend-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn--soft';
    editBtn.textContent = '✏️ 編輯';
    editBtn.setAttribute('aria-label', `編輯朋友 ${f.name}`);
    editBtn.addEventListener('click', () => { sfxTap(); openFriendEditor(f); });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn--danger';
    delBtn.textContent = '🗑️ 刪除';
    delBtn.setAttribute('aria-label', `刪除朋友 ${f.name}`);
    delBtn.addEventListener('click', () => { sfxTap(); confirmDeleteFriend(f); });

    actions.append(editBtn, delBtn);
    row.append(avatar, text, actions);
    el.friendsList.appendChild(row);
  }
}

/**
 * ★ 開啟朋友編輯視窗。
 * @param {object|null} friend 傳 null = 新增；傳物件 = 編輯
 */
function openFriendEditor(friend) {
  friendDraft = {
    id: friend ? friend.id : null,
    name: friend ? friend.name : '',
    avatar: friend ? (friend.avatar || FRIEND_AVATARS[0]) : FRIEND_AVATARS[0],
    color: friend ? (friend.color || FRIEND_COLORS[0]) : FRIEND_COLORS[0],
  };
  el.friendEditTitle.textContent = friend ? '✏️ 編輯朋友' : '➕ 新增朋友';
  el.friendName.value = friendDraft.name;
  el.friendEditNote.textContent = friend
    ? '名字、頭像跟顏色都可以自己改，改完按「💾 儲存」。'
    : '輸入名字，選一個頭像跟顏色，按「💾 儲存」就完成了。';
  renderFriendPickers();
  openModal(el.friendEditModal, null);
  el.friendName.focus({ preventScroll: true });
}

/** 畫出頭像 / 顏色選擇器 */
function renderFriendPickers() {
  el.friendAvatars.innerHTML = '';
  for (const av of FRIEND_AVATARS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'picker__item' + (av === friendDraft.avatar ? ' is-on' : '');
    b.textContent = av;
    b.setAttribute('aria-label', `頭像 ${av}`);
    b.setAttribute('aria-pressed', av === friendDraft.avatar ? 'true' : 'false');
    b.addEventListener('click', () => {
      sfxTap();
      friendDraft.avatar = av;
      renderFriendPickers();
    });
    el.friendAvatars.appendChild(b);
  }

  el.friendColors.innerHTML = '';
  FRIEND_COLORS.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'picker__item picker__item--color' + (c === friendDraft.color ? ' is-on' : '');
    b.style.background = c;
    b.setAttribute('aria-label', FRIEND_COLOR_NAMES[i] || '顏色');
    b.setAttribute('aria-pressed', c === friendDraft.color ? 'true' : 'false');
    b.addEventListener('click', () => {
      sfxTap();
      friendDraft.color = c;
      renderFriendPickers();
    });
    el.friendColors.appendChild(b);
  });
}

/** 儲存朋友（新增或修改） */
async function onFriendSave() {
  if (!friendDraft) return;
  const isEdit = Boolean(friendDraft.id);
  const name = el.friendName.value.trim();

  if (!name) {
    el.friendEditNote.textContent = '請先輸入朋友的名字喔～';
    el.friendName.focus();
    return;
  }

  if (isEdit) {
    await updateFriend(friendDraft.id, { name, avatar: friendDraft.avatar, color: friendDraft.color });
    toast(`「${name}」改好了！`, 'good');
    announce(`朋友 ${name} 已更新`);
  } else {
    await addFriend({ name, avatar: friendDraft.avatar, color: friendDraft.color });
    toast(`新朋友「${name}」加入了！`, 'good');
    announce(`新朋友 ${name} 已加入`);
  }

  friendDraft = null;
  closeModal(el.friendEditModal);
  await renderFriendsList();
  await renderFriends();
}

/** 刪除朋友（★ 二次確認；不刪 logs 歷史紀錄） */
function confirmDeleteFriend(friend) {
  openConfirm({
    title: '確定要刪掉嗎？',
    text: `確定要刪掉【${friend.name}】嗎？\n刪掉以後，他就不能陪您聊天了。\n（您們以前的紀錄還是會留著喔。）`,
    okLabel: '🗑️ 確定刪除',
    cancelLabel: '❌ 不要刪',
    onOk: async () => {
      await removeFriend(friend.id);
      toast(`已經刪掉「${friend.name}」了`, 'good');
      announce(`已刪除朋友 ${friend.name}`);
      await renderFriendsList();
      await renderFriends();
    },
  });
}

/** 切換音效 */
async function toggleSound() {
  const settings = await getSettings();
  const next = !settings.soundOn;
  await updateSettings({ soundOn: next });
  setSoundOn(next);
  toast(next ? '🔊 音效開了' : '🔇 音效關了');
}

/* =========================================================================
   ★ 長者「特大字體」開關（持久化於 meta.profile.largeText）
   --------------------------------------------------------------------------
   · 套用方式：html.is-large-text → css/base.css 的 --font-scale = 1.18
   · ★ 只放大正文／按鈕／彈窗標題／清單文字 → 主畫面零捲動、棋盤比例不變
   ========================================================================== */

/** 目前是否為特大字體（記憶體快取，啟動時由 profile 同步） */
let largeTextOn = false;

/** 套用／移除特大字體 class */
function applyLargeTextClass(on) {
  largeTextOn = !!on;
  document.documentElement.classList.toggle('is-large-text', largeTextOn);
}

/** 由 profile 讀取 largeText 並套用（啟動 / 還原後呼叫） */
async function syncLargeText() {
  const profile = await getProfile();
  applyLargeTextClass(profile.largeText === true);
  return largeTextOn;
}

/** 切換特大字體（選單開關列） */
async function toggleLargeText() {
  const next = !largeTextOn;
  await updateProfile({ largeText: next });
  applyLargeTextClass(next);
  toast(next ? '🔍 特大字體開囉，字變大了！' : '🔍 特大字體關囉，字恢復正常');
  announce(next ? '已開啟特大字體' : '已關閉特大字體');
}

/* =========================================================================
   ★ 主題館
   ========================================================================= */
async function openThemeGallery() {
  const state = await getThemeState();
  currentThemeId = state.activeId;
  const profile = await getProfile();

  el.themeCoins.innerHTML = '';
  const coinsLine = document.createElement('span');
  coinsLine.className = 'theme__coins-line';
  coinsLine.textContent = `🪙 可花費：${profile.coins}`;
  const totalLine = document.createElement('span');
  totalLine.className = 'theme__coins-line theme__coins-line--total';
  totalLine.textContent = `🏅 累計：${profile.totalCoins}（成就依此計算）`;
  el.themeCoins.append(coinsLine, totalLine);
  el.themeList.innerHTML = '';

  for (const theme of state.list) {
    const unlocked = state.unlocked.includes(theme.id);
    const active = theme.id === state.activeId;

    const card = document.createElement('div');
    card.className = 'theme-card' + (active ? ' is-active' : '');

    const head = document.createElement('div');
    head.className = 'theme-card__head';
    const name = document.createElement('span');
    name.className = 'theme-card__name';
    name.textContent = theme.name;
    head.appendChild(name);
    if (active) {
      const badge = document.createElement('span');
      badge.className = 'theme-card__badge';
      badge.textContent = '✅ 使用中';
      head.appendChild(badge);
    }
    card.appendChild(head);

    const desc = document.createElement('p');
    desc.className = 'theme-card__desc';
    desc.textContent = theme.description;
    card.appendChild(desc);

    const preview = document.createElement('div');
    preview.className = 'theme-card__preview';
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.draggable = false;
    img.src = getBuildingImagePath(theme.id, 'social', 2);
    const pname = document.createElement('span');
    pname.textContent = getBuildingName(theme.id, 'social', 2);
    preview.append(img, pname);
    card.appendChild(preview);

    const actions = document.createElement('div');
    actions.className = 'theme-card__actions';

    if (unlocked) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--primary';
      btn.textContent = active ? '✅ 目前使用中' : '🔄 切換成這個主題';
      btn.disabled = active;
      btn.addEventListener('click', async () => {
        sfxTap();
        const r = await switchTheme(theme.id);
        if (r.ok) {
          currentThemeId = theme.id;
          await applyThemeToAll();
          toast(`已切換成「${theme.name}」`, 'good');
          announce(`已切換主題：${theme.name}`);
          closeModal(el.themeModal);
        }
      });
      actions.appendChild(btn);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--good';
      btn.textContent = `🛒 購買（🪙 ${theme.cost}）`;
      btn.addEventListener('click', () => onBuyTheme(theme));
      actions.appendChild(btn);
    }
    card.appendChild(actions);
    el.themeList.appendChild(card);
  }

  // ★ 城市場景背景區塊（建築風格下方）
  await renderBackgroundSection(el.bgList, {
    onSwitch: onSwitchBackground,
    onBuy: onBuyBackground,
  });

  openModal(el.themeModal, null);
}

/** ★ 切換城市場景背景（即時套用，不重整頁面） */
async function onSwitchBackground(bg) {
  sfxTap();
  const r = await switchBackground(bg.id);
  if (!r.ok) {
    sfxError();
    toast('這個背景還沒解鎖喔', 'bad');
    return;
  }
  toast(`已換上「${bg.name}」`, 'good');
  announce(`已切換城市背景：${bg.name}`);
  await renderBackgroundSection(el.bgList, {
    onSwitch: onSwitchBackground,
    onBuy: onBuyBackground,
  });
}

/** ★ 購買城市場景背景（大字體防誤觸確認；扣 coins、totalCoins 不動） */
async function onBuyBackground(bg) {
  const profile = await getProfile();
  const coins = Number(profile.coins) || 0;
  if (coins < bg.cost) {
    sfxError();
    toast(`金幣不夠囉，還差 ${bg.cost - coins} 幣，再記錄幾次就有了！`, 'bad');
    return;
  }
  const after = coins - bg.cost;
  openConfirm({
    title: `確定要購買【${bg.name}】嗎？`,
    text:
      `這個背景要 ${bg.cost} 金幣。\n` +
      `目前金幣：🪙 ${coins}\n` +
      `購買後：🪙 ${after}\n\n` +
      `買了之後就永久擁有了，\n隨時可以切換回來，不會消失喔。`,
    okLabel: '✅ 確定購買',
    cancelLabel: '❌ 不用了',
    onOk: async () => {
      const r = await buyBackground(bg.id);
      if (!r.ok) {
        sfxError();
        toast(r.reason === 'not-enough'
          ? `金幣不夠囉，還差 ${r.need} 幣！`
          : '購買失敗');
        return;
      }
      sfxMilestone();
      toast(r.alreadyOwned
        ? `「${bg.name}」已經是您的囉，幫您換上！`
        : `買到了「${bg.name}」，已經幫您換上囉！`, 'good');
      announce(`已套用城市背景 ${bg.name}`);
      await renderTopbar();
      await renderBackgroundSection(el.bgList, {
        onSwitch: onSwitchBackground,
        onBuy: onBuyBackground,
      });
    },
  });
}

/** 購買主題（大字體防誤觸確認） */
async function onBuyTheme(theme) {
  const profile = await getProfile();
  const after = profile.coins - theme.cost;
  openConfirm({
    title: `確定要購買【${theme.name}】嗎？`,
    text:
      `這個主題要 ${theme.cost} 金幣。\n` +
      `目前金幣：🪙 ${profile.coins}\n` +
      `購買後：🪙 ${after}\n\n` +
      `買了之後就永久擁有了，\n隨時可以切換回來，不會消失喔。`,
    okLabel: '✅ 確定購買',
    cancelLabel: '❌ 不用了',
    onOk: async () => {
      const r = await buyTheme(theme.id);
      if (!r.ok) {
        sfxError();
        toast(r.reason === 'not-enough' ? '金幣不夠囉，再記錄幾次就有了！' : '購買失敗');
        return;
      }
      sfxMilestone();
      await switchTheme(theme.id);
      currentThemeId = theme.id;
      await applyThemeToAll();
      toast(`買到了「${theme.name}」，已經幫您換上囉！`, 'good');
      announce(`已購買並切換主題 ${theme.name}`);
      await afterMilestoneCheck();
      await renderTopbar();
      await openThemeGallery();
    },
  });
}

/** 套用主題到所有畫面（即時反映，不重整頁面） */
async function applyThemeToAll() {
  const theme = getTheme(currentThemeId);
  applyBoardPalette(el.board, theme);
  await renderBoard();
  await renderWarehouseList();
  await renderCollection();
  await renderFriends();
}

/* =========================================================================
   ★ 收藏圖鑑 / 倉庫
   ========================================================================= */
async function renderCollection() {
  const items = await getCollection();
  el.collectionList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '還沒有收藏。把最高等級的建築「退休」就會永久收藏起來喔！';
    el.collectionList.appendChild(empty);
    return;
  }
  for (const item of items) {
    el.collectionList.appendChild(buildCollectCell(item, true));
  }
}

async function renderWarehouseList() {
  const items = await getPendingWarehouse();
  el.warehouseList.innerHTML = '';
  el.warehouseHint.hidden = items.length > 0;
  for (const item of items) {
    el.warehouseList.appendChild(buildCollectCell(item, false));
  }
}

function buildCollectCell(item, isCollection) {
  const cell = document.createElement('button');
  cell.type = 'button';
  cell.className = 'collect-cell';
  const name = getBuildingName(currentThemeId, item.type, item.level);

  const emoji = document.createElement('span');
  emoji.className = 'cell__emoji';
  emoji.textContent = getBuilding(item.type, item.level).emoji;
  cell.appendChild(emoji);

  const img = document.createElement('img');
  img.alt = '';
  img.loading = 'lazy';
  img.draggable = false;
  img.src = getBuildingImagePath(currentThemeId, item.type, item.level);
  img.addEventListener('load', () => { emoji.style.display = 'none'; });
  img.addEventListener('error', () => { img.remove(); emoji.style.display = ''; });
  cell.appendChild(img);

  const label = document.createElement('span');
  label.className = 'collect-cell__name';
  label.textContent = name;
  cell.appendChild(label);

  const lv = document.createElement('span');
  lv.className = 'collect-cell__lv';
  lv.textContent = isCollection ? `Lv.${item.level}　已永久收藏` : `Lv.${item.level}　待放置`;
  cell.appendChild(lv);

  cell.setAttribute('aria-label', isCollection ? `${name}，已永久收藏` : `${name}，點一下放進城市`);

  if (!isCollection) {
    cell.addEventListener('click', () => {
      sfxTap();
      closeModal(el.warehouseModal);
      enterPlacingMode(item);
      el.board.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  } else {
    cell.addEventListener('click', () => {
      sfxTap();
      toast(`${name}（${getTheme(currentThemeId).name}）`);
    });
  }
  return cell;
}

/* =========================================================================
   里程碑 / 稱號
   ========================================================================= */
async function afterMilestoneCheck() {
  const result = await checkMilestones();
  if (result.newly.length) {
    sfxMilestone();
    const m = result.newly[result.newly.length - 1];
    toast(`🎉 解鎖「${m.name}」！`, 'good');
    announce(`解鎖 ${m.name}`);
  }
  await renderCityTitle();
}

async function renderCityTitle() {
  const title = await getCurrentTitle();
  if (title) {
    el.cityTitle.textContent = `🏅 ${title.name}`;
    el.cityTitle.hidden = false;
  } else {
    el.cityTitle.hidden = true;
    el.cityTitle.textContent = '';
  }
  syncTopbarHeight();
}

/* =========================================================================
   ★ 城鎮自訂命名（存於 meta.profile.cityName）
   ---------------------------------------------------------------------------
   · 入口 ①：直接點主畫面城市標題（顯示「{cityName || 我的城市} ✏️」）
   · 入口 ②：☰ 選單 → ✏️ 幫城市取名字
   · 留空儲存 = 恢復預設名稱「我的城市」；明信片沿用預設「銀髮生活城市」
   ========================================================================= */

/** 預設城市名稱（未命名時顯示） */
const DEFAULT_CITY_NAME = '我的城市';

/** 把城市名稱寫回主畫面標題 */
async function renderCityName() {
  if (!el.cityNameText) return;
  const name = await getCityName();
  el.cityNameText.textContent = name || DEFAULT_CITY_NAME;
}

/** 開啟「幫城市取名字」視窗 */
async function openCityNameModal() {
  sfxTap();
  const name = await getCityName();
  if (el.cityNameInput) el.cityNameInput.value = name;
  openModal(el.cityNameModal, el.btnCityName);
  if (el.cityNameInput) {
    el.cityNameInput.focus({ preventScroll: true });
    try { el.cityNameInput.select(); } catch { /* 部分瀏覽器不支援 */ }
  }
}

/** 儲存城市名稱（自動 trim；留空 = 恢復預設名稱） */
async function saveCityName() {
  const raw = el.cityNameInput ? (el.cityNameInput.value || '') : '';
  const name = await setCityName(raw);
  closeModal(el.cityNameModal);
  await renderCityName();
  toast(name ? `城市改名為「${name}」囉！` : `已恢復預設名稱「${DEFAULT_CITY_NAME}」`, 'good');
  announce(name ? `城市改名為 ${name}` : '已恢復預設名稱');
}

/* =========================================================================
   通用確認視窗
   ========================================================================= */
export function openConfirm({ title, text, okLabel = '✅ 確定', cancelLabel = '❌ 取消', onOk, onCancel }) {
  el.confirmTitle.textContent = title;
  el.confirmText.textContent = text;
  el.confirmOk.textContent = okLabel;
  el.confirmCancel.textContent = cancelLabel;
  confirmAction = onOk;
  confirmCancelAction = onCancel;
  openModal(el.confirmModal, null);
}

/* =========================================================================
   ★ 底部左鍵（蓋房子 / 合併 / 地已滿）
   ========================================================================= */
async function onLeftButton() {
  const board = await getBoard();
  const stats = boardStats(board);
  const pending = await getPendingWarehouse();
  const mergeable = findMergeCandidates(board).length;
  const freeSlots = (BOARD_SIZE * BOARD_SIZE) - stats.filled;

  // ① 有空位且倉庫有件 → 蓋房子
  if (freeSlots > 0 && pending.length) {
    sfxTap();
    await renderWarehouseList();
    openModal(el.warehouseModal, null);
    return;
  }
  // ② 地滿但有可合併 → 強制走「選擇合併」（騰出空位）
  if (freeSlots === 0 && mergeable > 0) {
    await openMergePicker();
    return;
  }
  // ③ 地滿、無可合併、倉庫有件 → 溫和提示如何騰空位
  if (freeSlots === 0 && mergeable === 0 && pending.length) {
    sfxTap();
    toast('49 格都蓋滿囉！請點任一建築選擇「退休（Lv.4）」或「拆除」騰出空位，就能蓋倉庫裡的建築');
    return;
  }
  // ④ 其餘 → 選擇合併彈窗（方案 B）
  await openMergePicker();
}

/* =========================================================================
   ★ 方案 B：選擇合併彈窗（可單組合併 + 全部一鍵合併）
   ========================================================================= */
/** 開啟「選擇合併」彈窗；全場沒有可合併建築 → 溫和 Toast 提示 */
async function openMergePicker() {
  const board = await getBoard();
  const groups = findMergeGroups(board);
  if (!groups.length) {
    sfxError();
    toast('目前還沒有相同的建築可以合併喔（2 棟同等級就能升級）');
    return;
  }
  renderMergeList(groups);
  openModal(el.mergeModal, null);
}

/** 畫出每一組可合併的建築（縮圖 + 名稱 + 升級預告 + 棟數 + 金幣 + 大按鈕） */
function renderMergeList(groups) {
  el.mergeList.replaceChildren();
  el.mergeHint.hidden = groups.length > 0;
  for (const g of groups) {
    const category = getCategory(g.type);
    const row = document.createElement('div');
    row.className = 'merge__row';

    // ── 縮圖（PNG 優先、讀取失敗自動退回 Emoji）──
    const art = document.createElement('div');
    art.className = 'merge__art';
    const img = document.createElement('img');
    Object.assign(img, { className: 'merge__img', alt: '', loading: 'lazy', draggable: false, src: getBuildingImagePath(currentThemeId, g.type, g.level) });
    const emoji = document.createElement('span');
    Object.assign(emoji, { className: 'merge__emoji', textContent: getBuilding(g.type, g.level).emoji });
    img.addEventListener('load', () => { emoji.hidden = true; });
    img.addEventListener('error', () => { img.remove(); emoji.hidden = false; });
    art.append(img, emoji);

    // ── 名稱 / 升級預告 / 棟數 / 金幣 ──
    const info = document.createElement('div');
    info.className = 'merge__info';
    const name = document.createElement('p');
    Object.assign(name, { className: 'merge__name', textContent: buildingDisplayName(g.type, g.level) });
    const preview = document.createElement('p');
    Object.assign(preview, { className: 'merge__preview', textContent: `${category.emoji} ${category.name} Lv.${g.level} → Lv.${g.level + 1}` });
    const count = document.createElement('p');
    Object.assign(count, { className: 'merge__count', textContent: `場上 ${g.count} 棟　·　可合 ${g.pairs} 組` });
    const coin = document.createElement('p');
    Object.assign(coin, { className: 'merge__coin', textContent: `＋${g.gain} 🪙` });
    info.append(name, preview, count, coin);

    // ── 大按鈕（≥ 48px 高）──
    const btn = document.createElement('button');
    Object.assign(btn, { type: 'button', className: 'btn btn--primary merge__btn', textContent: '合併這組' });
    btn.setAttribute('aria-label', `合併這組：${buildingDisplayName(g.type, g.level)} 升級為 Lv.${g.level + 1}`);
    btn.addEventListener('click', () => { onMergeOneGroup(g.type, g.level); });

    row.append(art, info, btn);
    el.mergeList.appendChild(row);
  }
}

/** ★ 合併單一組的其中 1 對（原子交易 → 升級 + 發幣 + 釋放 1 格空位） */
async function onMergeOneGroup(type, level) {
  const result = await mergeOnePair(type, level);
  if (!result.ok) {
    sfxError();
    toast('這組已經合併完囉');
    await refreshMergePicker();
    return;
  }
  sfxMerge();
  vibrate([60, 40, 60]);
  const name = buildingDisplayName(type, result.level);
  announce(`合併了 1 組，${name} 升級了，得到 ${result.coins} 金幣`);
  toast(`合併成功！${name} 升級了，得到 ${result.coins} 金幣`, 'good');

  await renderBoard();          // ★ 即時重繪棋盤
  await renderTopbar();
  await afterMilestoneCheck();
  await refreshMergePicker();
}

/** 合併後刷新彈窗清單；已無任何可合併組別 → 自動關閉彈窗 */
async function refreshMergePicker() {
  const board = await getBoard();
  const groups = findMergeGroups(board);
  if (!groups.length) {
    if (el.mergeModal && !el.mergeModal.hidden) closeModal(el.mergeModal);
    return;
  }
  renderMergeList(groups);
}

/** 自動合併（全部一鍵合併） */
async function onAutoMerge() {
  const board = await getBoard();
  const candidates = findMergeCandidates(board);
  if (!candidates.length) {
    sfxError();
    toast('現在沒有可以合併的建築喔');
    return;
  }

  for (const c of candidates.slice(0, 4)) {
    const node = el.board.querySelector(`[data-brow="${c.a.row}"][data-bcol="${c.a.col}"]`);
    if (node) node.classList.add('is-merging');
  }
  await new Promise((r) => setTimeout(r, 380));

  const result = await autoMerge();
  el.board.querySelectorAll('.is-merging').forEach((n) => n.classList.remove('is-merging'));

  if (result.merged > 0) {
    sfxMerge();
    vibrate([60, 40, 60]);
    const last = result.steps[result.steps.length - 1];
    // ★ 純顯示名稱（不含無障礙操作提示）
    const mergedName = last ? buildingDisplayName(last.type, last.to) : '';
    announce(`合併了 ${result.merged} 次，${mergedName} 升級了，得到 ${result.coins} 金幣`);
    toast(`合併 ${result.merged} 次！${mergedName} 升級了，得到 ${result.coins} 金幣`, 'good');
    if (last) {
      const node = el.board.querySelector(`[data-brow="${last.row}"][data-bcol="${last.col}"]`);
      if (node) node.classList.add('is-new');
    }
    await afterMilestoneCheck();
  } else {
    sfxError();
    toast('合併失敗了，再試一次看看');
  }

  await renderBoard();
  await renderTopbar();
  // ★ 彈窗開著時 → 刷新清單（沒有可合併組別就自動關閉）
  if (el.mergeModal && !el.mergeModal.hidden) await refreshMergePicker();
}

/* =========================================================================
   事件綁定
   ========================================================================= */
export function bindEvents() {
  // 底部三鍵
  el.btnLeft.addEventListener('click', () => { onLeftButton().catch(() => {}); });
  el.btnNote.addEventListener('click', openNoteModal);
  el.btnMenu.addEventListener('click', openMenu);

  // ★ 選擇合併彈窗（方案 B）
  el.mergeAll.addEventListener('click', () => { onAutoMerge().catch(() => {}); });
  el.mergeClose.addEventListener('click', () => { sfxTap(); closeModal(el.mergeModal); });

  // ★ 城鎮自訂命名（點主畫面標題 / 命名視窗的儲存與取消）
  el.btnCityName.addEventListener('click', () => { openCityNameModal().catch(() => {}); });
  el.cityNameSave.addEventListener('click', () => { saveCityName().catch(() => {}); });
  el.cityNameCancel.addEventListener('click', () => { sfxTap(); closeModal(el.cityNameModal); });

  // ★ Phase 3 下半：生活紀錄頁頂部的「分享今日明信片」→ 開啟預覽確認彈窗
  el.btnPostcard.addEventListener('click', () => {
    sfxTap();
    openPostcardPreview(el.btnPostcard).catch(() => {});
  });

  // ★ 明信片預覽彈窗：排法切換／換個排法／分享／關閉
  el.postcardModeActual.addEventListener('click', () => {
    sfxTap();
    setPostcardMode(POSTCARD_MODE_ACTUAL).catch(() => {});
  });
  el.postcardModeCompact.addEventListener('click', () => {
    sfxTap();
    setPostcardMode(POSTCARD_MODE_COMPACT).catch(() => {});
  });
  el.postcardShuffle.addEventListener('click', () => {
    sfxTap();
    renderPostcardPreview().catch(() => {});
  });
  el.postcardShare.addEventListener('click', () => {
    sfxTap();
    sharePostcardCanvas(postcardPreviewState.canvas, postcardPreviewState.data);
  });
  el.postcardClose.addEventListener('click', () => { sfxTap(); closeModal(el.postcardModal); });

  // 記事
  el.noteBack.addEventListener('click', async () => {
    sfxTap();
    el.noteStep1.hidden = false;
    el.noteStep2.hidden = true;
    el.noteFoot.hidden = true;
    el.noteTitle.textContent = '記事';
    await renderNoteStep1();
  });
  el.noteBtnBuild.addEventListener('click', () => {
    const item = pendingNoteBuilding;
    closeModal(el.noteModal);
    pendingNoteBuilding = null;
    if (!item) return;
    enterPlacingMode(item);
    el.board.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  el.noteBtnWarehouse.addEventListener('click', async () => {
    closeModal(el.noteModal);
    pendingNoteBuilding = null;
    toast('已放進倉庫，隨時可以拿出來放喔', 'good');
    await renderBoard();
    await renderTopbar();
  });

  // 防呆
  el.dedupePrimary.addEventListener('click', onDedupePrimary);
  el.dedupeCancel.addEventListener('click', onDedupeCancel);
  el.dedupeSnooze.addEventListener('click', onDedupeSnooze);

  // 建築詳情
  el.btnMove.addEventListener('click', onMoveStart);
  el.btnDemolish.addEventListener('click', onDemolish);
  el.btnRetire.addEventListener('click', onRetire);

  // 通用確認
  el.confirmOk.addEventListener('click', async () => {
    const action = confirmAction;
    confirmAction = null;
    confirmCancelAction = null;
    closeModal(el.confirmModal);
    if (action) await action();
  });
  el.confirmCancel.addEventListener('click', () => {
    const action = confirmCancelAction;
    confirmAction = null;
    confirmCancelAction = null;
    closeModal(el.confirmModal);
    sfxTap();
    if (action) action();
  });

  // 延後提醒
  el.snoozeOk.addEventListener('click', async () => {
    closeModal(el.snoozeModal);
    await clearMedicineSnooze();
    snoozeShown = false;
    await renderNoteSnoozeBadge();
    toast('好喔，謝謝提醒我');
  });

  // 藥品方案
  el.medSetupShort.addEventListener('click', () => {
    sfxTap();
    medDraft.template = 'short';
    medDraft.dailyCount = MEDICATION_TEMPLATES.short.defaultDailyCount;
    medDraft.courseDays = MEDICATION_TEMPLATES.short.defaultCourseDays;
    medDraft.reminderTimes = syncReminderTimes(medDraft.reminderTimes, medDraft.dailyCount);
    renderMedSetup();
  });
  el.medSetupLong.addEventListener('click', () => {
    sfxTap();
    medDraft.template = 'long';
    medDraft.dailyCount = MEDICATION_TEMPLATES.long.defaultDailyCount;
    medDraft.courseDays = null;
    medDraft.reminderTimes = syncReminderTimes(medDraft.reminderTimes, medDraft.dailyCount);
    renderMedSetup();
  });
  el.medSetupBedtime.addEventListener('change', () => {
    medDraft.bedtime = el.medSetupBedtime.checked;
  });
  el.medSetupSave.addEventListener('click', onMedSetupSave);
  el.medSetupIcs.addEventListener('click', onMedSetupIcs);

  // 朋友名單（新增／編輯／刪除）
  el.friendsAdd.addEventListener('click', () => { sfxTap(); openFriendEditor(null); });
  el.friendSave.addEventListener('click', () => { onFriendSave().catch(() => {}); });

  // 背景點擊關閉
  for (const modal of [
    el.noteModal, el.medSetupModal, el.buildingModal, el.themeModal,
    el.collectionModal, el.warehouseModal, el.menuModal, el.snoozeModal,
    el.friendsModal, el.friendEditModal, el.historyModal, el.mergeModal,
  ]) {
    const backdrop = modal.querySelector('.modal__backdrop');
    if (backdrop) backdrop.addEventListener('click', () => closeModal(modal));
  }
  // 藥局清單 modal 沿用 med-pick-modal（由 ui 動態建立 → 綁在此）

  // 標題列的 ✕ 關閉鈕
  for (const btn of document.querySelectorAll('[data-close]')) {
    btn.addEventListener('click', () => {
      const target = $(btn.dataset.close);
      if (target) closeModal(target);
    });
  }

  // Esc 關閉
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!el.dedupeModal.hidden) { onDedupeCancel(); return; }
    if (!el.confirmModal.hidden) { confirmAction = null; confirmCancelAction = null; closeModal(el.confirmModal); return; }
    if (!el.snoozeModal.hidden) { closeModal(el.snoozeModal); return; }
    if (!el.medSetupModal.hidden) { closeModal(el.medSetupModal); return; }
    if (!el.medPickModal?.hidden) { closeModal(el.medPickModal); return; }
    if (!el.friendEditModal.hidden) { friendDraft = null; closeModal(el.friendEditModal); return; }
    if (!el.friendsModal.hidden) { closeModal(el.friendsModal); return; }
    if (!el.buildingModal.hidden) { closeModal(el.buildingModal); return; }
    if (!el.themeModal.hidden) { closeModal(el.themeModal); return; }
    if (!el.collectionModal.hidden) { closeModal(el.collectionModal); return; }
    if (!el.warehouseModal.hidden) { closeModal(el.warehouseModal); return; }
    if (!el.mergeModal.hidden) { closeModal(el.mergeModal); return; }
    if (!el.menuModal.hidden) { closeModal(el.menuModal); return; }
    if (!el.historyModal.hidden) { closeModal(el.historyModal); return; }
    if (!el.noteModal.hidden) { closeModal(el.noteModal); return; }
  });

  // 回到前景時重算
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    const info = await ensureToday();
    if (info.rolledOver) toast('新的一天開始囉！今天的進度重新計算～', 'good');
    await renderAll();
    checkSnooze();
  });

  window.addEventListener('resize', syncLayout);
  window.addEventListener('orientationchange', () => setTimeout(syncLayout, 120));
}

/* =========================================================================
   對外 API
   ========================================================================= */
export async function renderAll() {
  await renderTopbar();
  await renderBoard();
  await renderCityTitle();
  await renderCityName();
  await renderFriends();
  await renderNoteSnoozeBadge();
  // ★ 版面尺寸（頂列 / 底部三鍵 / 棋盤）全部重新量測
  syncLayout();
}

export async function init() {
  el.bootText.textContent = '正在整理今天的紀錄…';

  const settings = await getSettings();
  setSoundOn(settings.soundOn !== false);

  // ★ 主題狀態
  const themeState = await getThemeState();
  currentThemeId = themeState.activeId;

  // ★ 朋友 NPC
  await seedFriends();
  await syncFriends();

  const info = await ensureToday();
  if (info.expiredCourses.length) {
    toast(`「${info.expiredCourses.map((c) => c.itemName).join('、')}」的療程結束囉`, 'good');
  }

  bindEvents();
  await renderAll();
  applyBoardPalette(el.board, getTheme(currentThemeId));
  // ★ 城市場景背景（螢幕空間底圖；套用已存背景）
  await applyStoredBackground();
  syncLayout();

  // ★ 長者「特大字體」偏好（meta.profile.largeText）
  await syncLargeText();

  // ★ Phase 3 下半：模組初始化接線（明信片 / 備份還原 / 首次使用導覽）
  const moduleCtx = {
    storage: { exportAll, importAll },
    getState: () => ({ themeId: currentThemeId }),
    onRestored: async () => {
      // ★ 還原後：主題 / 特大字體 / 畫面全部重新同步
      const st = await getThemeState();
      currentThemeId = st.activeId;
      await syncLargeText();
      await renderAll();
      applyBoardPalette(el.board, getTheme(currentThemeId));
      // ★ 還原後：場景背景也要重新套用
      await applyStoredBackground();
    },
    showToast: (message, kind) => toast(message, kind),
    confirm: (options) => openConfirm(options),
  };
  initPostcard(moduleCtx);
  initBackup(moduleCtx);
  initOnboarding(moduleCtx);

  // ★ 期末 Demo 精進包（打卡月曆 / 日夜暖調背景 / PWA 安裝按鈕）
  initExtras();

  // ★ 延後提醒：檢查是否已到期
  await checkSnooze();

  // ★ NPC 隨機提醒（8–12 秒輪流）
  clearInterval(npcRemindTimer);
  npcRemindTimer = setInterval(() => { npcRemind().catch(() => {}); }, 10000);

  el.boot.classList.add('is-hidden');

  // ★ 首次使用導覽（meta.onboardingDone !== true 才會出現）
  setTimeout(() => { maybeShowOnboarding().catch(() => {}); }, 350);
}
