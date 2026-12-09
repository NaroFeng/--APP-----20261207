/**
 * backup.js — JSON 備份匯出與還原（Phase 3 下半）
 * ---------------------------------------------------------------------------
 * 【流程】匯出：storage.exportAll() → 8 個 store 打包成 JSON（含 schemaVersion
 *   與本地日期）→ 下載 `silver-city-backup-YYYYMMDD.json`。
 *   匯入：讀檔 → **先驗證**（JSON 結構 / format / schemaVersion / 8 個 store）
 *   → 驗證不過：**只提示，絕不改動既有資料** → 驗證通過：大字體二次確認
 *   → storage.importAll（單一交易覆蓋）→ 通知畫面重繪。
 * 【零相依】純原生 Blob + URL.createObjectURL，零根路徑資源引用。
 * ========================================================================= */

import { APP, FRIENDS, FRIEND_COLORS } from './config.js';
import { localDateKey, addDays } from './date.js';
import { STORE_ORDER, exportAll, importAll } from './storage.js';

/** 由 ui.js 注入的依賴（showToast / confirm / onRestored …） */
let ctxApi = null;
/** 備份頁面 Modal */
let backupModal = null;

/** 初始化（由 ui.js 接線呼叫） */
export function initBackup(ctx = {}) {
  ctxApi = ctx;
  return { exportBackup, importBackupFile, validateBackup };
}

/* ---------------------------------------------------------------------------
   ★ 展示用範例城市（隱藏彩蛋）
   ---------------------------------------------------------------------------
   · 「資料備份」彈窗的標題文字「資料備份」連點 3 次（2 秒內）→ 密碼框
   · 密碼 admin → 以 buildDemoSnapshot() 產生完整範例備份 → 原子還原覆蓋
   · 範例內容：18 棟金門建築（含 2 組可立即合併組合）＋ 5 天生活紀錄
   ========================================================================== */

/** 示範密碼（不區分前後空白） */
const DEMO_PASSWORD = 'admin';

/** 範例城市：18 棟建築（中央 5×5 區域；含 2 組同類同級可合併組合） */
const DEMO_BUILDINGS = [
  // row 1：water Lv1 ×2（可合併組 A）、medicine Lv2 ×2（可合併組 B）、garden Lv3
  [1, 1, 'water', 1], [1, 2, 'water', 1], [1, 3, 'medicine', 2], [1, 4, 'medicine', 2], [1, 5, 'garden', 3],
  // row 2：六類各一
  [2, 1, 'vault', 1], [2, 2, 'social', 1], [2, 3, 'wellness', 1], [2, 4, 'garden', 4], [2, 5, 'vault', 2],
  // row 3
  [3, 1, 'medicine', 3], [3, 2, 'medicine', 4], [3, 3, 'water', 2], [3, 4, 'social', 3], [3, 5, 'wellness', 3],
  // row 4：social Lv2、wellness Lv2、water Lv3
  [4, 1, 'social', 2], [4, 2, 'wellness', 2], [4, 3, 'water', 3],
];

/** 各類別的示範項目名稱 */
const DEMO_ITEM_NAMES = {
  medicine: '降血壓藥',
  water: '300cc',
  vault: '買菜',
  garden: '公園散步',
  social: '跟王阿姨泡茶',
  wellness: '量血壓',
};

/** 5 天示範紀錄計畫（由舊到新；每天的類別數不同 → 月曆有綠點也有金點） */
const DEMO_DAY_PLAN = [
  ['water', 'garden'],
  ['water', 'water', 'vault', 'wellness'],
  ['medicine', 'water', 'water', 'water', 'vault', 'garden', 'social', 'wellness'],
  ['medicine', 'water', 'water', 'water', 'vault', 'garden', 'social', 'wellness'],
  ['medicine', 'water', 'water', 'vault', 'garden', 'social', 'wellness'],
];

/** 某個 dateKey 的當天第 hh:mm（本地時間） */
function demoStamp(dateKey, hh, mm) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

/**
 * ★ 產生「展示用範例城市」的完整備份資料（格式與 exportAll() 完全相同）。
 * @returns {object} 可直接餵給 applyBackup() 的備份物件
 */
export function buildDemoSnapshot() {
  const todayKey = localDateKey();
  const now = Date.now();

  // ── 18 棟建築 ──
  const grid = DEMO_BUILDINGS.map(([row, col, type, level], i) => ({
    row, col, type, level,
    placedAt: now - (DEMO_BUILDINGS.length - i) * 3600000,
    mergedCount: 0,
    sourceLogId: null,
  }));

  // ── 5 天生活紀錄（今天 + 前 4 天）＋ 對應的進度列 ──
  const logs = [];
  const progress = [];
  DEMO_DAY_PLAN.forEach((plan, i) => {
    const dateKey = addDays(todayKey, -(DEMO_DAY_PLAN.length - 1 - i));
    const counts = new Map();
    plan.forEach((type, j) => {
      const hh = 7 + (j % 12);
      const mm = (j * 13) % 60;
      const itemName = DEMO_ITEM_NAMES[type] || '紀錄';
      const amount = type === 'vault' ? 80 : type === 'water' ? 300 : null;
      logs.push({
        type,
        itemName,
        normalizedName: itemName.toLowerCase(),
        amount,
        note: '',
        time_stamp: demoStamp(dateKey, hh, mm),
        dateKey,
        source: 'manual',
        counted: true,
        isDuplicateGuard: false,
        createdAt: demoStamp(dateKey, hh, mm),
      });
      counts.set(type, (counts.get(type) || 0) + 1);
    });
    for (const [type, count] of counts) {
      const target = type === 'water' ? 3 : type === 'medicine' ? 2 : 1;
      progress.push({
        dateKey,
        type,
        current_count: count,
        target,
        targetMode: 'auto',
        granted: count >= target,
        grantedAt: count >= target ? demoStamp(dateKey, 20, 0) : null,
        updatedAt: now,
      });
    }
  });

  // ── 藥品方案 ＋ 各類別快捷項目 ──
  const presets = [
    {
      type: 'medicine', itemName: '降血壓藥', count: 6, dailyCount: 2, courseDays: null,
      startDate: todayKey, reminderTimes: ['08:30', '18:30'],
    },
    { type: 'water', itemName: '300cc', count: 9, dailyCount: null, courseDays: null, startDate: null },
    { type: 'water', itemName: '500cc', count: 4, dailyCount: null, courseDays: null, startDate: null },
    { type: 'vault', itemName: '買菜', count: 5, dailyCount: null, courseDays: null, startDate: null },
    { type: 'garden', itemName: '公園散步', count: 4, dailyCount: null, courseDays: null, startDate: null },
    { type: 'social', itemName: '跟王阿姨泡茶', count: 3, dailyCount: null, courseDays: null, startDate: null },
    { type: 'wellness', itemName: '量血壓', count: 4, dailyCount: null, courseDays: null, startDate: null },
  ].map((p, i) => ({
    type: p.type,
    itemName: p.itemName,
    normalizedName: p.itemName.toLowerCase(),
    count: p.count,
    lastUsedAt: now - i * 3600000,
    createdAt: now - (i + 1) * 86400000,
    dailyCount: p.dailyCount,
    courseDays: p.courseDays,
    startDate: p.startDate,
    courseEndedAt: null,
    reminderTimes: p.reminderTimes || null,
  }));

  // ── 朋友名單（依茶館紀錄解鎖）──
  const socialCount = logs.filter((l) => l.type === 'social').length;
  const friends = FRIENDS.map((f, i) => ({
    id: f.id,
    name: f.name,
    avatar: f.avatar,
    color: FRIEND_COLORS[i % FRIEND_COLORS.length],
    unlockAtSocialCount: f.unlockAtSocialCount,
    unlocked: socialCount >= f.unlockAtSocialCount ? 1 : 0,
    unlockedAt: socialCount >= f.unlockAtSocialCount ? now : null,
    interactCount: 0,
    lastInteractAt: null,
    greetings: f.greetings,
    custom: 0,
  }));

  // ── meta（城鎮名稱 / 主題 / 金幣 / 教學旗標）──
  const meta = [
    {
      key: 'profile',
      value: {
        coins: 320,
        totalCoins: 860,
        cityName: '金門示範小鎮',
        lastActiveDateKey: todayKey,
        installedAt: now,
        schemaVersion: APP.schemaVersion,
        largeText: false,
      },
    },
    { key: 'activeTheme', value: 'kinmen' },
    { key: 'unlockedThemes', value: ['kinmen'] },
    { key: 'onboardingDone', value: true },
    { key: 'settings', value: { soundOn: true, voiceOn: true, showTutorial: true } },
    { key: 'milestones', value: { unlockedIds: ['island_dawn', 'island_sunset'], notifiedIds: ['island_dawn', 'island_sunset'] } },
    { key: 'friendsDeleted', value: [] },
  ];

  const stores = {
    logs,
    grid,
    presets,
    progressBuffer: progress,
    friends,
    warehouse: [],
    collection: [],
    meta,
  };
  const counts = {};
  for (const name of STORE_ORDER) counts[name] = stores[name].length;

  return {
    format: APP.exportFormat,
    schemaVersion: APP.schemaVersion,
    exportedAt: now,
    app: { name: APP.name, version: APP.version },
    counts,
    stores,
  };
}

/** ★ 密碼錯誤 → 溫和提示（不執行任何寫入） */
function demoPasswordWrong(hintEl) {
  if (hintEl) {
    hintEl.textContent = '密碼不對喔，請再試一次～';
    hintEl.hidden = false;
  }
}


/** toast（優先用注入的） */
function toast(message, kind = '') {
  if (typeof ctxApi?.showToast === 'function') { ctxApi.showToast(message, kind); return; }
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message;
  node.className = 'toast' + (kind ? ` is-${kind}` : '');
  node.hidden = false;
}

/** 資料存取層（可由 ctx.storage 覆寫） */
function store() {
  return ctxApi?.storage || { exportAll, importAll };
}

/** 備份檔名：`silver-city-backup-YYYYMMDD.json` */
export function backupFilename(dateKey = localDateKey()) {
  return `silver-city-backup-${String(dateKey).replace(/-/g, '')}.json`;
}

/** 產生備份內容（8 個 store + schemaVersion + 本地日期） */
export async function buildBackup() {
  const data = await store().exportAll();
  return {
    ...data,
    dateKey: localDateKey(),
    schemaVersion: data.schemaVersion ?? APP.schemaVersion,
    format: data.format ?? APP.exportFormat,
  };
}

/** 觸發瀏覽器下載（純前端） */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** 一鍵匯出（下載 .json 備份檔） */
export async function exportBackup() {
  try {
    const payload = await buildBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)],
      { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, backupFilename(payload.dateKey));
    toast('備份檔已經下載好了！', 'good');
    return payload;
  } catch (err) {
    toast('備份失敗了，請再試一次', 'bad');
    return null;
  }
}

/**
 * ★ 驗證備份檔（**在任何寫入之前**）。
 * @param {object} data 解析後的 JSON
 * @returns {{ok:boolean, error:string}}
 */
export function validateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: '這不是有效的備份檔案喔。' };
  }
  if (data.format !== APP.exportFormat) {
    return { ok: false, error: '這不是「銀髮生活城市」的備份檔案。' };
  }
  if (!Number.isFinite(Number(data.schemaVersion))) {
    return { ok: false, error: '備份檔缺少版本資訊，無法還原。' };
  }
  if (Number(data.schemaVersion) > Number(APP.schemaVersion)) {
    return { ok: false, error: '這個備份檔是新版建立的，請先更新 App 再還原。' };
  }
  if (!data.stores || typeof data.stores !== 'object' || Array.isArray(data.stores)) {
    return { ok: false, error: '備份檔內容不完整（缺少 stores）。' };
  }
  for (const name of STORE_ORDER) {
    if (!Array.isArray(data.stores[name])) {
      return { ok: false, error: `備份檔內容不完整（缺少 ${name} 資料）。` };
    }
  }
  return { ok: true, error: '' };
}

/** ★ 覆蓋寫入（單一交易）＋ 通知畫面重繪 */
export async function applyBackup(data) {
  await store().importAll(data, 'replace');
  if (typeof ctxApi?.onRestored === 'function') await ctxApi.onRestored();
  // ★ 還原完成（含範例城市）→ 廣播事件，讓跨 App 同步知道資料已被覆蓋
  if (typeof window !== 'undefined') {
    try { window.dispatchEvent(new CustomEvent('town:backup-restored')); } catch (_) { /* noop */ }
  }
  return true;
}

/** 大字體二次確認 → 使用者是否確定還原 */
function confirmOverwrite() {
  return new Promise((resolve) => {
    const confirm = ctxApi?.confirm;
    if (typeof confirm !== 'function') { resolve(true); return; }
    confirm({
      title: '確定要還原嗎？',
      text: '匯入會覆蓋目前所有紀錄與城市，確定要還原嗎？',
      okLabel: '✅ 確定還原',
      cancelLabel: '❌ 先不要',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

/**
 * 讀取備份檔 → 驗證 → 二次確認 → 還原。
 * ★ 驗證失敗時**絕不動到既有資料**。
 * @param {File|Blob} file 使用者選的 .json 檔
 * @returns {Promise<{ok:boolean, error?:string}>}
 */
export async function importBackupFile(file) {
  if (!file) { toast('沒有選到檔案喔。', 'bad'); return { ok: false, error: 'no-file' }; }
  let raw = '';
  try {
    raw = await file.text();
  } catch (err) {
    toast('檔案讀取失敗了，請再試一次', 'bad');
    return { ok: false, error: 'read-failed' };
  }
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    toast('檔案格式不正確，資料完全沒有變動喔。', 'bad');
    return { ok: false, error: 'bad-json' };
  }
  const check = validateBackup(data);
  if (!check.ok) {
    toast(`${check.error}（資料完全沒有變動）`, 'bad');
    return { ok: false, error: check.error };
  }
  const yes = await confirmOverwrite();
  if (!yes) {
    toast('好喔，沒有變動任何資料。', 'good');
    return { ok: false, error: 'cancelled' };
  }
  try {
    await applyBackup(data);
    toast('資料已經還原好了！', 'good');
    return { ok: true };
  } catch (err) {
    toast('還原失敗了，請再試一次。', 'bad');
    return { ok: false, error: 'apply-failed' };
  }
}

/* ---------------------------------------------------------------------------
   備份頁面 Modal（兩個大按鈕：匯出 / 還原）
   ------------------------------------------------------------------------- */
/** 關閉備份頁面 */
function closeBackupPage() {
  if (!backupModal) return;
  backupModal.hidden = true;
  if (!document.querySelector('.modal:not([hidden])')) document.body.style.overflow = '';
}

/** ★ 隱藏彩蛋：標題「資料備份」2 秒內連點 3 次 → 開啟密碼輸入框 */
function setupSecretTitle(titleEl) {
  if (!titleEl) return;
  let clicks = [];
  titleEl.addEventListener('click', () => {
    const now = Date.now();
    clicks = clicks.filter((t) => now - t < 2000);
    clicks.push(now);
    if (clicks.length >= 3) {
      clicks = [];
      openDemoPassword();
    }
  });
}

/** ★ 開啟「精簡自訂密碼輸入框」（不使用內建輸入對話框） */
function openDemoPassword() {
  const q = (id) => backupModal.querySelector(`#${id}`);
  const box = q('demo-pass-box');
  const input = q('demo-pass-input');
  const hint = q('demo-pass-hint');
  if (!box) return;
  box.hidden = false;
  hint.textContent = '';
  hint.hidden = true;
  input.value = '';
  if (input.focus) input.focus({ preventScroll: true });

  const submit = async () => {
    const value = String(input.value || '').trim();
    if (value !== DEMO_PASSWORD) {
      // 錯密碼 → 溫和提示（不執行任何寫入）
      demoPasswordWrong(hint);
      input.value = '';
      if (input.focus) input.focus({ preventScroll: true });
      return;
    }
    const snapshot = buildDemoSnapshot();
    const check = validateBackup(snapshot);
    if (!check.ok) {
      hint.textContent = '範例資料產生失敗，請稍後再試';
      hint.hidden = false;
      return;
    }
    box.hidden = true;
    closeBackupPage();
    await applyBackup(snapshot);
    toast('已載入「金門示範小鎮」示範城市囉！', 'good');
  };

  q('demo-pass-ok').onclick = submit;
  q('demo-pass-cancel').onclick = () => { box.hidden = true; };
  input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
}

/** 開啟「💾 資料備份」頁面 */
export function openBackupPage() {
  if (!backupModal) {
    backupModal = document.createElement('div');
    backupModal.className = 'modal';
    backupModal.id = 'backup-modal';
    backupModal.setAttribute('role', 'dialog');
    backupModal.setAttribute('aria-modal', 'true');
    backupModal.setAttribute('aria-labelledby', 'backup-title');
    backupModal.hidden = true;
    backupModal.innerHTML = `
      <div class="modal__backdrop"></div>
      <div class="modal__panel">
        <header class="modal__head">
          <h2 class="modal__title" id="backup-title">💾 <span id="backup-title-text">資料備份</span></h2>
          <button class="modal__close" type="button" id="backup-close"
                  aria-label="關閉資料備份">✕</button>
        </header>
        <div class="modal__body">
          <p class="empty">把整座城市與所有紀錄存成一個檔案，可以放在手機裡或傳給家人。</p>
          <input type="file" id="backup-file" accept="application/json,.json" hidden />
          <div class="demo-pass" id="demo-pass-box" hidden>
            <label class="field__label" for="demo-pass-input">請輸入示範密碼</label>
            <input class="field__input" id="demo-pass-input" type="password"
                   autocomplete="off" placeholder="密碼" />
            <p class="note__inline-hint" id="demo-pass-hint" role="alert" hidden></p>
            <button class="btn btn--primary btn--block" id="demo-pass-ok" type="button">
              ✅ 載入示範城市
            </button>
            <button class="btn btn--ghost btn--block" id="demo-pass-cancel" type="button">
              ❌ 取消
            </button>
          </div>
        </div>
        <footer class="modal__foot">
          <button class="btn btn--primary btn--block" id="backup-export" type="button">
            ⬇️ 匯出備份檔
          </button>
          <button class="btn btn--soft btn--block" id="backup-import" type="button">
            ⬆️ 還原備份檔
          </button>
        </footer>
      </div>`;
    document.body.appendChild(backupModal);
    const q = (id) => backupModal.querySelector(`#${id}`);
    q('backup-close').addEventListener('click', closeBackupPage);
    q('backup-export').addEventListener('click', () => { exportBackup(); });
    q('backup-import').addEventListener('click', () => q('backup-file').click());
    q('backup-file').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) importBackupFile(file);
    });
    // ★ 隱藏彩蛋：標題文字「資料備份」連點 3 次
    setupSecretTitle(q('backup-title').querySelector('#backup-title-text') || q('backup-title'));
    backupModal.querySelector('.modal__backdrop').addEventListener('click', closeBackupPage);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && backupModal && !backupModal.hidden) {
        e.stopPropagation();
        closeBackupPage();
      }
    }, true);
  }
  backupModal.hidden = false;
  backupModal.style.zIndex = '55';   // ★ 低於 ui.js 的 Modal（60+）→ 確認視窗會疊在上面
  document.body.style.overflow = 'hidden';
  backupModal.querySelector('#backup-export').focus({ preventScroll: true });
}
