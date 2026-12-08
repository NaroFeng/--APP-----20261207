/**
 * js/main-app-bridge.js
 * ---------------------------------------------------------------------------
 * 主 App（lohas-reminders）↔ 小鎮（銀髮生活城市）事件橋接
 *
 * 原本只做「唯讀計數」：讓小鎮知道主 App 今日已完成幾件日常提醒。
 * 現在再加上「自動增量同步」：
 *   · 主 App 完成提醒 → 小鎮自動補記（免在小鎮重複記帳）
 *   · 主 App 喝水紀錄 → 小鎮自動補記（lohas-sync-state-v1 的 water.history）
 *   · 達標產生的新建築一律留在「待蓋背包（Pending Warehouse）」，不強制蓋樓
 *   · 新建築進背包時 → 立即刷新背包數字 + 顯示高對比通知橫幅
 *
 * 設計原則：
 *   1. 純前端、零依賴、零後端 API；唯讀主 App 的 localStorage
 *   2. 讀不到／格式不符／權限被拒 → 一律降級為 0／不動作，不報錯
 *   3. 唯讀主 App：不寫回、不改主 App 任何鍵；只寫自己的水位鍵
 *      lohas-town-synced-v1（reminder ID 清單 + 已同步喝水次數，隔日自動重置）
 *   4. 水位（watermark）避免重複計算：同一事件只會被記一次
 *   5. 不退化：小鎮獨立開啟時原本的手動記事與蓋房流程完全不變
 *
 * 對外介面：
 *   getMainAppTodayCompletedCount() : number   今日完成的日常提醒數
 *   hasMainAppTodayEvent()           : boolean 今日是否有主 App 事件
 *   refreshMainAppToday()            : number   重新讀取並更新畫面提示
 *   initMainAppBridge()              : function 綁定 storage / visibilitychange / message
 *   markTownReady()                  : Promise  小鎮初始化完成 → 觸發第一次自動同步
 *   syncMainAppToTown()              : Promise  執行一次自動增量同步
 * ========================================================================= */

import { getBuilding, getBuildingName } from './config.js';

/* -------------------------------------------------------------------------
   常數
   ------------------------------------------------------------------------- */

/** 主 App 提醒清單 localStorage key（唯讀來源） */
export const MAIN_APP_STORAGE_KEY = 'lohas-reminders-v1';

/** 主 App 喝水狀態 localStorage key（唯讀來源） */
export const MAIN_APP_WATER_STATE_KEY = 'lohas-sync-state-v1';

/** 小鎮自動同步水位 key（本模組唯一會寫入的鍵） */
export const TOWN_SYNC_WATERMARK_KEY = 'lohas-town-synced-v1';

/** 主 App 切分頁時送來的同步訊息類型 */
export const MAIN_APP_SYNC_PING = 'lohas-sync-ping';

/** 主 App 事件提示橫幅 DOM id */
const HINT_ID = 'mainapp-sync-hint';

/** 達標通知橫幅 DOM id */
const BANNER_ID = 'town-sync-banner';

/** 已註冊的 teardown 清單 */
const teardowns = [];

/** 小鎮 UI 是否已初始化完成（未完成前不做自動同步，避免畫面狀態不一致） */
let townReady = false;

/** 同步進行中旗標（避免重入） */
let syncInFlight = false;

/** 同步期間又收到觸發 → 補跑一次 */
let syncQueued = false;

/** 單次同步最多補記幾筆（避免異常資料灌爆） */
const MAX_EVENTS_PER_PASS = 30;

/* -------------------------------------------------------------------------
   分類對應：主 App 提醒 → 小鎮 6 大類
   ------------------------------------------------------------------------- */

/** 關鍵字規則（依序比對，第一個命中者勝出） */
const CATEGORY_RULES = [
  { type: 'water', re: /(喝\s*水|喝水|飲水|水杯|補水|喝水量|water|drink|hydrat)/i },
  { type: 'medicine', re: /(用藥|服藥|吃藥|藥物|藥丸|藥水|medicin|medicat|pill|tablet)/i },
  { type: 'vault', re: /(記帳|花費|消費|帳單|繳費|付費|購物|買菜|expense|money|bill)/i },
  { type: 'garden', re: /(運動|散步|健走|走路|園藝|澆花|伸展|跳舞|太極|exercise|walk|garden|sport)/i },
  { type: 'social', re: /(聊天|朋友|聚會|泡茶|見面|聯絡|social|chat|friend|tea)/i },
  { type: 'wellness', re: /(保健|健康|血壓|量血壓|洗澡|刷牙|早睡|按揉|復健|就醫|回診|health|medical|checkup|sleep)/i },
];

/** 對不上任何關鍵字 → 歸「日常／保健」類 */
const FALLBACK_TYPE = 'wellness';

/** 各類預設項目名稱（主 App 沒給文字時使用） */
const DEFAULT_ITEM_NAMES = {
  water: '喝水',
  medicine: '服藥',
  vault: '記帳',
  garden: '運動',
  social: '聊天',
  wellness: '保健',
};

/** 可能放「分類」的欄位 */
const CATEGORY_FIELDS = ['category', 'cat', 'type', 'group', 'kind', 'tag', 'catKey', 'categoryKey'];

/** 可能放「文字」的欄位 */
const TEXT_FIELDS = [
  'text', 'title', 'name', 'label', 'content', 'message',
  'body', 'note', 'desc', 'description', 'task', 'reminderText',
];

/** 可能當作「唯一 id」的欄位 */
const ID_FIELDS = ['id', 'uid', 'uuid', 'key', 'reminderId', 'rid', 'recordId'];

/* -------------------------------------------------------------------------
   基礎工具（全部包 try/catch，讀不到不報錯）
   ------------------------------------------------------------------------- */

/**
 * 讀 localStorage（讀不到 → null）
 * @param {string} key
 * @returns {string|null}
 */
function readLocalStorage(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return typeof raw === 'string' ? raw : null;
  } catch (_) {
    return null;
  }
}

/**
 * 寫 localStorage（寫不進去 → false）
 * @param {string} key
 * @param {string} value
 * @returns {boolean}
 */
function writeLocalStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * 讀 localStorage 並解析 JSON（失敗 → null）
 * @param {string} key
 * @returns {object|null}
 */
function readJSON(key) {
  const raw = readLocalStorage(key);
  if (!raw) return null;
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (_) {
    return null;
  }
  return (parsed && typeof parsed === 'object') ? parsed : null;
}

/**
 * 取字串欄位（第一個有值的）
 * @param {object} item
 * @param {string[]} fields
 * @returns {string}
 */
function pickString(item, fields) {
  if (!item || typeof item !== 'object') return '';
  for (const field of fields) {
    const value = item[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

/**
 * 依關鍵字把主 App 提醒對應到小鎮大類
 * @param {string} text
 * @returns {string} 小鎮類別代號（'' = 對不上）
 */
function matchCategory(text) {
  if (!text) return '';
  for (const rule of CATEGORY_RULES) {
    if (rule.re.test(text)) return rule.type;
  }
  return '';
}

/**
 * 主 App 提醒項目 → 小鎮類別（先看分類欄位，再看文字，最後落到日常類）
 * @param {object} item
 * @returns {string}
 */
export function mapReminderToTownType(item) {
  const byCategory = matchCategory(pickString(item, CATEGORY_FIELDS));
  if (byCategory) return byCategory;
  const byText = matchCategory(pickString(item, TEXT_FIELDS));
  if (byText) return byText;
  return FALLBACK_TYPE;
}

/* -------------------------------------------------------------------------
   主 App 資料讀取（唯讀）
   ------------------------------------------------------------------------- */

/**
 * 取得主 App 提醒清單（讀不到 → 空陣列）
 * @returns {object[]}
 */
function getReminderList() {
  const raw = readJSON(MAIN_APP_STORAGE_KEY);
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  const cand = raw.items || raw.reminders || raw.list || [];
  return Array.isArray(cand) ? cand : [];
}

/**
 * 產生每筆提醒的穩定 id（無 id 欄位 → 用「日期+文字+分類+同值序號」當指紋）
 * @param {object[]} list
 * @returns {string[]}
 */
function buildReminderIds(list) {
  const seen = new Map();
  return list.map((item) => {
    const explicit = pickString(item, ID_FIELDS);
    if (explicit) return explicit;

    const base = [
      (item && typeof item.doneDate === 'string') ? item.doneDate.slice(0, 10) : '',
      pickString(item, TEXT_FIELDS),
      pickString(item, CATEGORY_FIELDS),
    ].join('|');
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    return `${base}#${n}`;
  });
}

/**
 * 取日期字串的「日」部分（'2026-12-09T08:00:00+08:00' → '2026-12-09'）
 * @param {unknown} value
 * @returns {string}
 */
function datePart(value) {
  if (typeof value !== 'string' || !value) return '';
  return value.slice(0, 10);
}

/**
 * 讀主 App 今日喝水紀錄
 *   · water.date 必須「非空」且「是今天」
 *   · 整包狀態的 updatedAt 若有值卻不是今天 → 代表今天還沒動過主 App
 *     （避免把 seed.json 預設的空日期資料算成今日喝水）
 * @param {string} today 'YYYY-MM-DD'
 * @returns {{count: number, amounts: number[]}|null}
 */
function readMainAppWater(today) {
  const state = readJSON(MAIN_APP_WATER_STATE_KEY);
  if (!state) return null;

  // 整包狀態最後更新時間不是今天 → 今天沒有新的主 App 資料
  const updated = datePart(state.updatedAt);
  if (updated && updated !== today) return null;

  const water = state.water;
  if (!water || typeof water !== 'object') return null;

  const date = datePart(water.date);
  if (!date || date !== today) return null;

  const history = Array.isArray(water.history) ? water.history : [];
  const amounts = history
    .map((n) => Math.max(0, Math.round(Number(n) || 0)))
    .filter((n) => Number.isFinite(n));

  return { count: amounts.length, amounts };
}

/* -------------------------------------------------------------------------
   水位（watermark）：lohas-town-synced-v1
   ------------------------------------------------------------------------- */

/**
 * 讀當日水位（隔日自動重置）
 * @param {string} today
 * @returns {{date: string, reminderIds: string[], waterCount: number}}
 */
function readWatermark(today) {
  const raw = readJSON(TOWN_SYNC_WATERMARK_KEY);
  if (!raw || raw.date !== today) {
    return { date: today, reminderIds: [], waterCount: 0 };
  }
  const ids = Array.isArray(raw.reminderIds)
    ? raw.reminderIds.filter((x) => typeof x === 'string')
    : [];
  const waterCount = Number(raw.waterCount) || 0;
  return { date: today, reminderIds: ids, waterCount: Math.max(0, waterCount) };
}

/**
 * 寫當日水位
 * @param {{date: string, reminderIds: string[], waterCount: number}} wm
 * @returns {boolean} 是否寫入成功
 */
function writeWatermark(wm) {
  return writeLocalStorage(TOWN_SYNC_WATERMARK_KEY, JSON.stringify({
    date: wm.date,
    reminderIds: wm.reminderIds,
    waterCount: wm.waterCount,
    updatedAt: Date.now(),
  }));
}

/* -------------------------------------------------------------------------
   原有能力：唯讀計數 + 提示橫幅（維持不變）
   ------------------------------------------------------------------------- */

/**
 * 本地日期字串 YYYY-MM-DD（本地時區，非 UTC）
 * @param {Date} [now]
 * @returns {string}
 */
export function todayISO(now = new Date()) {
  try {
    const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  } catch (_) {
    return '';
  }
}

/**
 * 讀主 App 今日（本機日）已完成的日常提醒數
 * @returns {number}
 */
export function getMainAppTodayCompletedCount() {
  const list = getReminderList();
  if (!list.length) return 0;

  const today = todayISO();
  if (!today) return 0;

  let count = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const done = item.doneDate;
    if (typeof done !== 'string') continue;
    if (done === today) {
      count += 1;
      continue;
    }
    // 容錯：doneDate 帶時間戳 → 只取日期部分
    if (done.length > 10 && done.slice(0, 10) === today) count += 1;
  }
  return count;
}

/**
 * 今日是否已有主 App 事件（≥1 即可）
 * @returns {boolean}
 */
export function hasMainAppTodayEvent() {
  return getMainAppTodayCompletedCount() > 0;
}

/**
 * 取得／建立提示橫幅元素
 * @returns {HTMLElement|null}
 */
function ensureHintEl() {
  try {
    let el = document.getElementById(HINT_ID);
    if (el) return el;

    const host =
      document.querySelector('.city__head') ||
      document.querySelector('.topbar__row') ||
      document.querySelector('.app');
    if (!host) return null;

    el = document.createElement('p');
    el.id = HINT_ID;
    el.className = 'mainapp-hint';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.hidden = true;
    host.appendChild(el);
    return el;
  } catch (_) {
    return null;
  }
}

/**
 * 重新讀取主 App 今日事件數並更新畫面提示
 * @returns {number}
 */
export function refreshMainAppToday() {
  let count = 0;
  try {
    count = getMainAppTodayCompletedCount();
  } catch (_) {
    count = 0;
  }

  try {
    const root = document.documentElement;
    if (root) {
      if (count > 0) root.setAttribute('data-mainapp-today', String(count));
      else root.removeAttribute('data-mainapp-today');
    }
  } catch (_) { /* noop */ }

  try {
    const el = ensureHintEl();
    if (el) {
      if (count > 0) {
        el.textContent = `✅ 今日已完成 ${count} 項日常提醒，可新增建築`;
        el.hidden = false;
      } else {
        el.textContent = '';
        el.hidden = true;
      }
    }
  } catch (_) { /* noop */ }

  try {
    document.dispatchEvent(
      new CustomEvent('town:main-app-today', { detail: { count, hasEvent: count > 0 } })
    );
  } catch (_) { /* noop */ }

  return count;
}

/* -------------------------------------------------------------------------
   達標通知橫幅（高對比、放在小鎮畫面上、不打斷蓋房流程）
   ------------------------------------------------------------------------- */

/**
 * 取得建築顯示名稱（優先用目前主題的名稱）
 * @param {string} type
 * @param {number} level
 * @returns {Promise<string>}
 */
async function resolveBuildingName(type, level) {
  const lv = Number(level) || 1;
  try {
    const mod = await import('./storage.js');
    if (mod && typeof mod.getActiveTheme === 'function') {
      const themeId = await mod.getActiveTheme();
      const name = getBuildingName(themeId, type, lv);
      if (name) return name;
    }
  } catch (_) { /* noop */ }
  try {
    const building = getBuilding(type, lv);
    return (building && building.name) ? building.name : `${type} Lv.${lv}`;
  } catch (_) {
    return `${type} Lv.${lv}`;
  }
}

/**
 * 顯示達標通知橫幅（可手動關閉，9 秒後自動消失）
 * @param {string[]} names 新建築名稱清單
 * @returns {HTMLElement|null}
 */
function showAchievementBanner(names) {
  try {
    if (!names || !names.length) return null;
    if (typeof document === 'undefined' || !document.body) return null;

    let el = document.getElementById(BANNER_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = BANNER_ID;
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.style.cssText = [
        'position:fixed',
        'top:calc(env(safe-area-inset-top, 0px) + 12px)',
        'left:50%',
        'transform:translateX(-50%)',
        'z-index:9999',
        'width:max-content',
        'max-width:min(92vw, 34rem)',
        'display:flex',
        'align-items:flex-start',
        'gap:.75rem',
        'padding:1rem 1.25rem',
        'border-radius:1rem',
        'background:#102A43',
        'color:#FFFFFF',
        'border:.25rem solid #FFD166',
        'box-shadow:0 .5rem 1.5rem rgba(0,0,0,.45)',
        'font-size:1.125rem',
        'font-weight:700',
        'line-height:1.5',
        'pointer-events:none',
      ].join(';');

      const text = document.createElement('span');
      text.style.cssText = 'flex:1 1 auto;white-space:pre-wrap;';
      el.appendChild(text);

      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '✕';
      close.setAttribute('aria-label', '關閉通知');
      close.style.cssText = [
        'flex:0 0 auto',
        'pointer-events:auto',
        'min-width:2.75rem',
        'min-height:2.75rem',
        'border:none',
        'border-radius:.75rem',
        'background:#FFD166',
        'color:#102A43',
        'font-size:1.25rem',
        'font-weight:700',
        'cursor:pointer',
      ].join(';');
      close.addEventListener('click', () => { el.hidden = true; });
      el.appendChild(close);

      document.body.appendChild(el);
    }

    const textEl = el.firstElementChild;
    if (textEl) {
      textEl.textContent =
        `🎉 今日紀錄達標！新建築【${names.join('、')}】已放入背包，隨時可以蓋房子囉！`;
    }
    el.hidden = false;

    clearTimeout(el._townHideTimer);
    el._townHideTimer = setTimeout(() => { el.hidden = true; }, 9000);
    return el;
  } catch (_) {
    return null;
  }
}

/* -------------------------------------------------------------------------
   自動增量同步（主 App → 小鎮）
   ------------------------------------------------------------------------- */

/**
 * 補記一筆到小鎮（沿用小鎮既有 commitRecord，不自創資料流）
 * @param {string} type
 * @param {string} itemName
 * @param {number|null} [amount]
 * @returns {Promise<object|null>}
 */
async function commitToTown(type, itemName, amount = null) {
  try {
    const mod = await import('./buffer.js');
    const commitRecord = mod && mod.commitRecord;
    if (typeof commitRecord !== 'function') return null;
    return await commitRecord({
      type,
      itemName,
      source: 'mainapp-sync',
      amount,
      note: '主 App 自動同步',
      counted: true,
      isDuplicateGuard: false,
    });
  } catch (err) {
    console.warn('[silver-city] 主 App 自動同步記錄失敗：', err);
    return null;
  }
}

/**
 * 執行一次同步：讀主 App → 比對水位 → 只補記「新增」的事件
 * @returns {Promise<{added: number, buildings: object[]}>}
 */
async function runSyncPass() {
  const today = todayISO();
  if (!today) return { added: 0, buildings: [] };

  const wm = readWatermark(today);
  const list = getReminderList();
  const ids = buildReminderIds(list);
  const synced = new Set(wm.reminderIds);

  // ── 1. 今日已完成的提醒（含是否已同步過） ──
  const doneToday = [];
  list.forEach((item, i) => {
    if (!item || typeof item !== 'object') return;
    if (datePart(item.doneDate) !== today) return;
    const type = mapReminderToTownType(item);
    const name = pickString(item, TEXT_FIELDS) || DEFAULT_ITEM_NAMES[type] || '日常紀錄';
    doneToday.push({ id: ids[i], type, name, isNew: !synced.has(ids[i]) });
  });

  // ── 2. 各類別「主 App 今日總數」 ──
  const totals = {};
  for (const d of doneToday) {
    totals[d.type] = (totals[d.type] || 0) + 1;
  }

  // 喝水：主 App 的 water.history（water.date 必須是今天）
  //   與「喝水類提醒」可能指向同一批喝水 → 取較大值，避免重複計算
  const water = readMainAppWater(today);
  if (water) {
    totals.water = Math.max(totals.water || 0, water.count);
  }

  // ── 3. 算出這一次要補記的事件 ──
  const events = [];

  // 3a. 喝水：以「總數 − 已同步次數」為準（同一份喝水不會記兩次）
  const waterTotal = totals.water || 0;
  const waterDelta = Math.max(0, waterTotal - wm.waterCount);
  const waterNames = doneToday.filter((d) => d.type === 'water');
  for (let i = 0; i < waterDelta; i++) {
    const src = waterNames[i];
    const amounts = water ? water.amounts : [];
    const amount = amounts.length ? amounts[Math.max(0, amounts.length - waterDelta + i)] : null;
    events.push({
      type: 'water',
      name: (src && src.name) || DEFAULT_ITEM_NAMES.water,
      amount: (amount && amount > 0) ? amount : null,
    });
  }

  // 3b. 其他大類：以「reminder id 是否已同步」為準
  for (const d of doneToday) {
    if (d.type === 'water') continue;   // 喝水統一走 3a 的計數，避免雙重計算
    if (!d.isNew) continue;
    events.push({ type: d.type, name: d.name, amount: null, id: d.id });
  }

  if (events.length > MAX_EVENTS_PER_PASS) {
    events.length = MAX_EVENTS_PER_PASS;
  }

  // 水位若寫不進去（隱私模式等）→ 不補記，否則下次會重複計算
  if (events.length && !writeWatermark(wm)) {
    return { added: 0, buildings: [] };
  }

  // ── 4. 補記（每筆都走小鎮既有 commitRecord；達標建築留在待蓋背包） ──
  const buildings = [];
  const doneIds = [];
  let added = 0;
  let addedWater = 0;
  for (const ev of events) {
    const result = await commitToTown(ev.type, ev.name, ev.amount);
    if (!result) continue;
    added += 1;
    if (ev.type === 'water') {
      addedWater += 1;
    } else {
      doneIds.push(ev.id);
    }
    if (result.granted && result.building) {
      buildings.push({
        type: result.building.type || ev.type,
        level: result.building.level || 1,
      });
    }
  }

  // ── 5. 更新水位（避免下次重複計算；隔日自動重置） ──
  for (const id of doneIds) {
    if (!wm.reminderIds.includes(id)) wm.reminderIds.push(id);
  }
  // 喝水類提醒也標記為已處理（喝水本身已用計數同步）
  for (const d of waterNames) {
    if (!wm.reminderIds.includes(d.id)) wm.reminderIds.push(d.id);
  }
  wm.waterCount += addedWater;
  writeWatermark(wm);

  return { added, buildings };
}

/**
 * 自動同步主 App 事件到小鎮（免在小鎮重複記帳）
 * @returns {Promise<{added: number, buildings: object[]}>}
 */
export async function syncMainAppToTown() {
  if (!townReady) return { added: 0, buildings: [], skipped: 'not-ready' };
  if (syncInFlight) {
    syncQueued = true;
    return { added: 0, buildings: [], skipped: 'in-flight' };
  }

  syncInFlight = true;
  let summary = { added: 0, buildings: [] };
  try {
    do {
      syncQueued = false;
      summary = await runSyncPass();
    } while (syncQueued);
  } catch (err) {
    console.warn('[silver-city] 主 App 自動同步失敗（不影響主流程）：', err);
  } finally {
    syncInFlight = false;
  }

  // ── 6. 有新建築進背包 → 刷新背包數字 + 跳通知 ──
  if (summary.buildings.length) {
    await refreshTownUI();
    const names = [];
    for (const b of summary.buildings) {
      names.push(await resolveBuildingName(b.type, b.level));
    }
    showAchievementBanner(names);
    try {
      const mod = await import('./ui.js');
      if (mod && typeof mod.toast === 'function') {
        mod.toast(`🎉 新建築【${names.join('、')}】已放入背包！`, 'good');
      }
    } catch (_) { /* noop */ }
  }

  try {
    document.dispatchEvent(new CustomEvent('town:main-app-sync', {
      detail: { added: summary.added, buildings: summary.buildings },
    }));
  } catch (_) { /* noop */ }

  return summary;
}

/**
 * 刷新小鎮畫面（背包數字 / 頂列 / 棋盤）
 * @returns {Promise<void>}
 */
async function refreshTownUI() {
  try {
    const mod = await import('./ui.js');
    if (mod && typeof mod.renderAll === 'function') {
      await mod.renderAll();
    }
  } catch (err) {
    console.warn('[silver-city] 刷新小鎮畫面失敗（不影響主流程）：', err);
  }
}

/**
 * 小鎮初始化完成 → 允許自動同步並立即跑一次
 * @returns {Promise<{added: number, buildings: object[]}>}
 */
export async function markTownReady() {
  townReady = true;
  try {
    refreshMainAppToday();
  } catch (_) { /* noop */ }
  return syncMainAppToTown();
}

/* -------------------------------------------------------------------------
   啟動與事件綁定
   ------------------------------------------------------------------------- */

/**
 * 綁定跨頁連動：storage / visibilitychange / message
 * @returns {function} teardown
 */
export function initMainAppBridge() {
  try {
    refreshMainAppToday();
  } catch (_) { /* noop */ }

  // ── storage：主 App 可能在另一個分頁／另一個視窗 ──
  try {
    const onStorage = (e) => {
      const key = e ? e.key : null;
      if (key && key !== MAIN_APP_STORAGE_KEY && key !== MAIN_APP_WATER_STATE_KEY) return;
      try { refreshMainAppToday(); } catch (_) { /* noop */ }
      syncMainAppToTown().catch(() => {});
    };
    window.addEventListener('storage', onStorage);
    teardowns.push(() => window.removeEventListener('storage', onStorage));
  } catch (_) { /* noop */ }

  // ── visibilitychange：回到前景就補一次 ──
  try {
    const onVisibility = () => {
      if (document.hidden) return;
      try { refreshMainAppToday(); } catch (_) { /* noop */ }
      syncMainAppToTown().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisibility);
    teardowns.push(() => document.removeEventListener('visibilitychange', onVisibility));
  } catch (_) { /* noop */ }

  // ── message：主 App 切分頁時送來 { type: 'lohas-sync-ping' } ──
  try {
    const onMessage = (e) => {
      let data = e ? e.data : null;
      if (typeof data === 'string') {
        try { data = JSON.parse(data); } catch (_) { return; }
      }
      if (!data || typeof data !== 'object') return;
      if (data.type !== MAIN_APP_SYNC_PING) return;
      try { refreshMainAppToday(); } catch (_) { /* noop */ }
      syncMainAppToTown().catch(() => {});
    };
    window.addEventListener('message', onMessage);
    teardowns.push(() => window.removeEventListener('message', onMessage));
  } catch (_) { /* noop */ }

  return () => {
    while (teardowns.length) {
      const fn = teardowns.pop();
      try { fn(); } catch (_) { /* noop */ }
    }
  };
}
