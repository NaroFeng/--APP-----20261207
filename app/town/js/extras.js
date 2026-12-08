/**
 * extras.js — 期末 Demo 精進包（打卡月曆 / 日夜暖調背景 / PWA 安裝引導）
 * ---------------------------------------------------------------------------
 * ① renderCheckin()     → 生活紀錄頁「本月打卡月曆 ＋ 🔥 連續紀錄天數」
 * ② applyTimeOfDay()    → body 的 time-morning / time-day / time-evening / time-night
 * ③ initInstallPrompt() → 「📲 加到手機桌面」（Standalone 自動隱藏）
 * 【零副作用】純展示層：月曆只讀既有 logs 的 dateKey 彙整（不改 DB_VERSION）；
 *   安裝只用原生 beforeinstallprompt 事件（不對外連線）；狀態一律存 IndexedDB。
 */

import { localDateKey, addDays, dateKeyToDate } from './date.js';

/** 四種時段背景 class（對應 css/base.css 的 body.time-*） */
const TIME_CLASSES = ['time-morning', 'time-day', 'time-evening', 'time-night'];
/** 週日～週六 */
const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

/* ============ ① 本月打卡月曆 ＋ 連續紀錄天數 ============ */

/**
 * 連續紀錄天數：從今日（或今日沒記錄時的昨日）往前連續計算。
 * @param {Set<string>|Array<string>} dayKeys 有紀錄的 dateKey 集合
 * @param {string} [todayKey]
 * @returns {number} 連續天數（完全沒紀錄則為 0）
 */
export function computeStreak(dayKeys, todayKey = localDateKey()) {
  const set = dayKeys instanceof Set ? dayKeys : new Set(dayKeys || []);
  let cursor = set.has(todayKey) ? todayKey : addDays(todayKey, -1);
  let days = 0;
  while (set.has(cursor)) { days += 1; cursor = addDays(cursor, -1); }
  return days;
}

/**
 * 渲染「本月打卡月曆 ＋ 🔥 連續紀錄天數」到容器。
 * · 有紀錄 → 暖綠圓點；當日達 3 類別以上 → 暖金圓點；今天 → 柔和外框
 * @param {HTMLElement|null} container
 * @param {Array<{dateKey?:string,type?:string,time_stamp?:number}>} logs
 * @param {string} [todayKey]
 */
export function renderCheckin(container, logs, todayKey = localDateKey()) {
  if (!container) return;

  // 依日期彙整「當日出現過的類別」
  const perDay = new Map();
  for (const log of logs || []) {
    if (!log) continue;
    const key = log.dateKey || localDateKey(new Date(log.time_stamp || Date.now()));
    if (!perDay.has(key)) perDay.set(key, new Set());
    if (log.type) perDay.get(key).add(log.type);
  }

  container.innerHTML = '';
  const title = document.createElement('p');
  title.className = 'checkin__title';
  title.textContent = `🔥 已連續紀錄 ${computeStreak(new Set(perDay.keys()), todayKey)} 天`;
  container.appendChild(title);

  const grid = document.createElement('div');
  grid.className = 'checkin__grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', '本月打卡月曆');
  for (const label of WEEK_LABELS) {
    const head = document.createElement('span');
    head.className = 'checkin__wd';
    head.textContent = label;
    grid.appendChild(head);
  }
  const [y, m] = todayKey.split('-').map(Number);
  const pad = (v) => String(v).padStart(2, '0');
  const lead = dateKeyToDate(`${y}-${pad(m)}-01`).getDay();
  const total = new Date(y, m, 0).getDate();   // ★ 該月天數（m 為 1-based）

  for (let i = 0; i < lead; i += 1) {
    const blank = document.createElement('span');
    blank.className = 'checkin__day is-blank';
    grid.appendChild(blank);
  }
  for (let d = 1; d <= total; d += 1) {
    const key = `${y}-${pad(m)}-${pad(d)}`;
    const types = perDay.get(key);
    const cell = document.createElement('span');
    cell.className = 'checkin__day';
    if (key === todayKey) cell.classList.add('is-today');
    const num = document.createElement('span');
    num.className = 'checkin__num';
    num.textContent = String(d);
    cell.appendChild(num);
    if (types && types.size) {
      cell.classList.add('has-log');
      cell.setAttribute('aria-label', `${d} 日：${types.size} 類別`);
      const dot = document.createElement('span');
      dot.className = types.size >= 3 ? 'checkin__dot is-gold' : 'checkin__dot';
      cell.appendChild(dot);
    }
    grid.appendChild(cell);
  }
  container.appendChild(grid);
}

/* ============ ② 時間感知日夜暖調背景（純 CSS，class 由這裡切換） ============ */
/**
 * 依本機小時判斷時段：05–10 晨 / 11–16 晝 / 17–19 晚 / 20–04 夜。
 * @param {Date} [d]
 * @returns {string} 時段 class
 */
export function timeBandClass(d = new Date()) {
  const h = d.getHours();
  if (h >= 5 && h <= 10) return 'time-morning';
  if (h >= 11 && h <= 16) return 'time-day';
  if (h >= 17 && h <= 19) return 'time-evening';
  return 'time-night';
}

/**
 * 在 body 上切換時段背景 class。
 * @param {Date} [d]
 * @returns {string} 套用的時段 class
 */
export function applyTimeOfDay(d = new Date()) {
  const body = document.body;
  if (!body) return '';
  const cls = timeBandClass(d);
  body.classList.remove(...TIME_CLASSES);
  body.classList.add(cls);
  return cls;
}

/* ============ ③ 「📲 加到手機桌面」 ============ */

/**
 * 初始化安裝按鈕：Standalone → 隱藏；攔截原生安裝事件；否則顯示 2 步驟引導卡。
 * @param {{buttonId?:string, guideId?:string}} [opts]
 */
export function initInstallPrompt(opts = {}) {
  const button = document.getElementById(opts.buttonId || 'install-btn');
  const guide = document.getElementById(opts.guideId || 'install-guide');
  if (!button) return;

  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
    || window.navigator.standalone === true;
  if (standalone) { button.hidden = true; return; }   // ★ 已經是 App → 不再提示安裝
  button.hidden = false;

  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();       // 改由自己的按鈕觸發
    deferred = e;
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    button.hidden = true;      // ★ 安裝完成 → 隱藏按鈕
  });

  button.addEventListener('click', () => {
    if (deferred) {
      const prompt = deferred;
      deferred = null;
      prompt.prompt();
      if (prompt.userChoice && prompt.userChoice.then) {
        prompt.userChoice
          .then((choice) => { if (choice && choice.outcome === 'accepted') button.hidden = true; })
          .catch(() => {});
      }
      return;
    }
    // 沒有原生事件（例如 iOS Safari）→ 顯示 2 步驟引導卡
    if (guide) guide.hidden = !guide.hidden;
  });
}

/** 一次啟動展示功能：日夜背景 + 回到前景重新判斷時段 + 安裝按鈕。 */
export function initExtras() {
  applyTimeOfDay();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) applyTimeOfDay();
  });
  initInstallPrompt();
}
