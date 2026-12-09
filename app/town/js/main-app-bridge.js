/**
 * js/main-app-bridge.js — 主 App（lohas-reminders）↔ 小鎮（銀髮生活城市）雙向同步橋接
 * ★ 唯一真相：water ← water.history；medicine ← 提醒 cat==='吃藥'；wellness ← 提醒 cat==='行程'（皆今日 doneDate===今天）
 * ★ 水位 lohas-town-synced-v1（每日重置）＝各類已同步筆數 → delta 補記／扣減
 * ★ town:local-record → 推進水位（防迴圈）＋通知主 App；town:backup-restored → 重置水位；常態藥品 ↔ 主 App
 * ★ 本模組是 app/town 唯一可讀寫 localStorage 的模組（V2 紅線例外）
 */
import { getBuilding, getBuildingName, getCategory } from './config.js';
import { getAllPresets, putPreset, getLogsByDate, getActiveTheme } from './storage.js';
import { getActiveRegimens } from './presets.js';
import { commitRecord, decrementTodayRecord, refreshMedicineTarget } from './buffer.js';
import { formatClock } from './date.js';

export const MAIN_APP_STORAGE_KEY = 'lohas-reminders-v1';
export const MAIN_APP_WATER_STATE_KEY = 'lohas-sync-state-v1';
export const TOWN_SYNC_WATERMARK_KEY = 'lohas-town-synced-v1';
export const MAIN_APP_SYNC_PING = 'lohas-sync-ping';

const HINT_ID = 'mainapp-sync-hint';
const BANNER_ID = 'town-sync-banner';
const HINT_BAR_ID = 'mainapp-hint-bar';
const HINT_LIST_ID = 'mainapp-hint-list';
/** 三大類（唯一真相類別） */
const TRACKED = ['water', 'medicine', 'wellness'];
const ITEM_NAMES = { water: '喝水', medicine: '吃藥', wellness: '保健' };
const EMOJI = { water: '💧', medicine: '💊', wellness: '🗓️' };
const MAX_EVENTS_PER_PASS = 30;

let townReady = false, syncInFlight = false, syncQueued = false, wmCache = null;
let hintListText = '';
const teardowns = [];

/* ── 本機儲存讀寫（本模組是 app/town 唯一可碰 localStorage 的地方）── */
function readLocalStorage(key) {
  try { const raw = window.localStorage.getItem(key); return typeof raw === 'string' ? raw : null; } catch (_) { return null; }
}
function writeLocalStorage(key, value) {
  try { window.localStorage.setItem(key, value); return true; } catch (_) { return false; }
}
function readJSON(key) {
  const raw = readLocalStorage(key);
  try { const p = raw ? JSON.parse(raw) : null; return (p && typeof p === 'object') ? p : null; } catch (_) { return null; }
}
/** 本地日期字串 YYYY-MM-DD（本地時區） */
export function todayISO(now = new Date()) {
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ── 主 App 資料讀取（唯讀）── */
function getReminderItems() {
  const raw = readJSON(MAIN_APP_STORAGE_KEY) || {};
  const cand = Array.isArray(raw) ? raw : (raw.items || raw.reminders || raw.list || []);
  return Array.isArray(cand) ? cand : [];
}
/** 主 App 今日喝水：精準解析 raw.state || raw → water；★ 只比對 water.date===今天 */
function readMainAppWaterCount(today) {
  const raw = readJSON(MAIN_APP_WATER_STATE_KEY);
  const st = (raw && raw.state) || raw;
  const w = st && st.water;
  if (!w || typeof w !== 'object' || String(w.date || '') !== today) return 0;
  return Array.isArray(w.history) ? w.history.length : 0;
}
/** 唯一真相統計：三大類今日筆數 */
function readTruth(today) {
  const truth = { water: readMainAppWaterCount(today), medicine: 0, wellness: 0 };
  for (const it of getReminderItems()) {
    if (!it || String(it.doneDate || '') !== today) continue;
    if (it.cat === '吃藥') truth.medicine += 1;
    else if (it.cat === '行程') truth.wellness += 1;
  }
  return truth;
}
export function getMainAppTodayCompletedCount() {
  const today = todayISO();
  if (!today) return 0;
  let n = 0;
  for (const it of getReminderItems()) if (it && String(it.doneDate || '').slice(0, 10) === today) n += 1;
  return n;
}
export function hasMainAppTodayEvent() { return getMainAppTodayCompletedCount() > 0; }

/* ── 水位 lohas-town-synced-v1（每日重置）── */
function readWatermark(today) {
  const raw = readJSON(TOWN_SYNC_WATERMARK_KEY);
  const wm = { date: today, water: 0, medicine: 0, wellness: 0 };
  if (raw && raw.date === today) for (const t of TRACKED) wm[t] = Math.max(0, Number(raw[t] != null ? raw[t] : raw[`${t}Count`]) || 0);
  return wm;
}
function getWatermark(today) {
  if (!wmCache || wmCache.date !== today) wmCache = readWatermark(today);
  return wmCache;
}
function saveWatermark() {
  if (!wmCache) return false;
  return writeLocalStorage(TOWN_SYNC_WATERMARK_KEY, JSON.stringify({ date: wmCache.date, water: wmCache.water, medicine: wmCache.medicine, wellness: wmCache.wellness, updatedAt: Date.now() }));
}

/* ── 小鎮資料（IndexedDB 一律經 storage.js／buffer.js）── */
async function getTownLogs(today) {
  try { const rows = await getLogsByDate(today); return Array.isArray(rows) ? rows : []; } catch (_) { return []; }
}
/** 補記一筆到小鎮（source='main-app' → 不廣播 town:local-record → 防迴圈） */
async function commitToTown(type) {
  try { return (await commitRecord({ type, itemName: ITEM_NAMES[type] || type, source: 'main-app' })) || null; }
  catch (err) { console.warn('[silver-city] 主 App 自動同步記錄失敗：', err); return null; }
}
/** 同步扣減（只扣主 App 同步進來的紀錄 → 不刪手動紀錄、不回收建築／金幣） */
async function decrementToTown(type) {
  try {
    const newest = (await getTownLogs(todayISO())).filter((r) => r && r.type === type)[0];
    if (!newest || newest.source !== 'main-app') return false;
    const res = await decrementTodayRecord(type);
    return !!(res && res.ok);
  } catch (err) { console.warn('[silver-city] 主 App 自動同步扣減失敗：', err); return false; }
}

/* ── 自動增量同步（主 App → 小鎮）── */
async function runSyncPass() {
  const today = todayISO();
  if (!today) return { added: 0, buildings: [] };
  const wm = getWatermark(today);
  const truth = readTruth(today);
  const buildings = [];
  let added = 0;
  for (const type of TRACKED) {
    const delta = (truth[type] || 0) - (wm[type] || 0);
    const n = Math.min(Math.abs(delta), MAX_EVENTS_PER_PASS);
    let done = 0;
    for (let i = 0; i < n; i++) {
      if (delta > 0) {
        const res = await commitToTown(type);
        if (!res) break;
        if (res.granted && res.building) buildings.push({ type: res.building.type || type, level: res.building.level || 1 });
      } else if (!await decrementToTown(type)) break;
      done += 1;
    }
    wm[type] += delta > 0 ? done : -done;
    added += delta > 0 ? done : -done;
  }
  saveWatermark();
  return { added, buildings };
}
async function resolveBuildingName(type, level) {
  const lv = Number(level) || 1;
  try { const name = getBuildingName(await getActiveTheme(), type, lv); if (name) return name; } catch (_) { /* noop */ }
  try { const b = getBuilding(type, lv); return (b && b.name) ? b.name : `${type} Lv.${lv}`; } catch (_) { return `${type} Lv.${lv}`; }
}
/** 達標通知橫幅（高對比、點擊或 9 秒後自動消失） */
function showAchievementBanner(names) {
  try {
    if (!names || !names.length || !document.body) return null;
    let el = document.getElementById(BANNER_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = BANNER_ID;
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 12px);left:50%;transform:translateX(-50%);z-index:9999;max-width:min(92vw,34rem);padding:1rem 1.25rem;border-radius:1rem;background:#102A43;color:#FFFFFF;border:.25rem solid #FFD166;box-shadow:0 .5rem 1.5rem rgba(0,0,0,.45);font-size:1.125rem;font-weight:700;line-height:1.5;white-space:pre-wrap;cursor:pointer;';
      el.onclick = () => { el.hidden = true; };
      document.body.appendChild(el);
    }
    el.textContent = `🎉 今日紀錄達標！新建築【${names.join('、')}】已放入背包，隨時可以蓋房子囉！`;
    el.hidden = false;
    clearTimeout(el._townHideTimer);
    el._townHideTimer = setTimeout(() => { el.hidden = true; }, 9000);
    return el;
  } catch (_) { return null; }
}
export async function syncMainAppToTown() {
  if (!townReady) return { added: 0, buildings: [], skipped: 'not-ready' };
  if (syncInFlight) { syncQueued = true; return { added: 0, buildings: [], skipped: 'in-flight' }; }
  syncInFlight = true;
  let summary = { added: 0, buildings: [] };
  try { do { syncQueued = false; summary = await runSyncPass(); } while (syncQueued); }
  catch (err) { console.warn('[silver-city] 主 App 自動同步失敗：', err); }
  finally { syncInFlight = false; }
  if (summary.buildings.length) {
    try { const mod = await import('./ui.js'); if (mod && mod.renderAll) await mod.renderAll(); } catch (err) { /* noop */ }
    const names = [];
    for (const b of summary.buildings) names.push(await resolveBuildingName(b.type, b.level));
    showAchievementBanner(names);
  }
  await updateHint();
  return summary;
}

function postToParent(msg) {
  try {
    if (!window.parent || window.parent === window) return false;
    window.parent.postMessage(msg, window.location.origin);
    return true;
  } catch (_) { return false; }
}
async function pushMeds() {
  try {
    const meds = (await getActiveRegimens() || []).map((p) => ({
      presetId: String(p.id || p.normalizedName),
      name: p.itemName,
      times: Array.isArray(p.reminderTimes) ? p.reminderTimes : [],
    }));
    postToParent({ type: 'town-meds-sync', meds });
  } catch (err) { console.warn('[silver-city] 常態藥品清單同步失敗：', err); }
}
/** 收到主 App「刪除小鎮藥品」→ 停用該藥品方案並重推清單 */
async function deleteTownMed(msg) {
  try {
    const presetId = String(msg.presetId || '');
    const name = String(msg.name || '');
    const all = await getAllPresets();
    const hit = (all || []).find((p) => p && p.type === 'medicine' && (
      (presetId && (String(p.id) === presetId || p.normalizedName === presetId)) || (name && p.itemName === name)));
    if (!hit) return;
    await putPreset({ ...hit, dailyCount: null, reminderTimes: [] });
    await refreshMedicineTarget();
    await pushMeds();
  } catch (err) { console.warn('[silver-city] 小鎮藥品刪除同步失敗：', err); }
}

/* ── 頂部今日次數與紀錄查詢條（.mainapp-hint）── */
async function updateHint() {
  try {
    const rows = await getTownLogs(todayISO());
    const water = rows.filter((r) => r && r.type === 'water' && r.counted !== false).length;
    hintListText = rows.filter((r) => r && TRACKED.indexOf(r.type) >= 0)
      .sort((a, b) => (Number(a.time_stamp) || 0) - (Number(b.time_stamp) || 0))
      .map((r) => `${EMOJI[r.type] || '•'} ${ITEM_NAMES[r.type] || r.type} ${formatClock(r.time_stamp)}${r.itemName ? `（${r.itemName}）` : ''}`).join('\n')
      || '今天還沒有紀錄喔。';
    let el = document.getElementById(HINT_ID);
    if (!el) {
      const host = document.querySelector('.city__head') || document.querySelector('.topbar__row') || document.querySelector('.app');
      if (!host) return;
      el = document.createElement('div');
      el.id = HINT_ID;
      el.className = 'mainapp-hint';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.innerHTML = `<button type="button" id="${HINT_BAR_ID}" style="width:100%;text-align:left;font:inherit;font-weight:700;color:inherit;background:none;border:0;padding:0;cursor:pointer;"></button>`
        + `<span id="${HINT_LIST_ID}" hidden style="display:block;margin-top:.5rem;font-weight:600;white-space:pre-wrap;"></span>`;
      host.appendChild(el);
      const bar0 = document.getElementById(HINT_BAR_ID);
      if (bar0) bar0.addEventListener('click', () => {
        const list = document.getElementById(HINT_LIST_ID);
        if (!list) return;
        list.hidden = !list.hidden;
        list.textContent = hintListText;
      });
    }
    const bar = document.getElementById(HINT_BAR_ID);
    if (bar) bar.textContent = `💧 今日喝水：${water} / ${getCategory('water').target || 3} 次（點此查看今日紀錄）`;
    const list = document.getElementById(HINT_LIST_ID);
    if (list && !list.hidden) list.textContent = hintListText;
  } catch (_) { /* noop */ }
}
export function refreshMainAppToday() {
  const count = getMainAppTodayCompletedCount();
  try { document.dispatchEvent(new CustomEvent('town:main-app-today', { detail: { count, hasEvent: count > 0 } })); }
  catch (_) { /* noop */ }
  updateHint().catch(() => {});
  return count;
}

/* ── 小鎮事件（雙向同步的另一個方向）── */
/** 小鎮本機記事 → 推進水位（防迴圈）＋ 通知主 App 補記 */
function onLocalRecord(ev) {
  const detail = (ev && ev.detail) || {};
  const type = String(detail.type || '');
  const sent = postToParent({ type: 'town-sync-delta', category: type, delta: 1, amount: 250 });
  if (sent && TRACKED.indexOf(type) >= 0) {
    const wm = getWatermark(todayISO());
    wm[type] = (wm[type] || 0) + 1;
    saveWatermark();
  }
  pushMeds();
  updateHint().catch(() => {});
}
/** 備份還原（示例城市）→ 重置水位 ＋ 通知主 App 歸零對齊 */
async function onBackupRestored() {
  const today = todayISO();
  const counts = { water: 0, medicine: 0, wellness: 0 };
  for (const r of await getTownLogs(today)) {
    const t = String((r && r.type) || '');
    if (TRACKED.indexOf(t) >= 0 && r.counted !== false) counts[t] += 1;
  }
  wmCache = { date: today, water: counts.water, medicine: counts.medicine, wellness: counts.wellness };
  saveWatermark();
  postToParent({ type: 'town-backup-restored', waterCount: counts.water });
  await pushMeds(); await updateHint();
}

/* ── 啟動與事件綁定 ── */
function bind(target, type, fn) {
  target.addEventListener(type, fn);
  teardowns.push(() => target.removeEventListener(type, fn));
}
export function initMainAppBridge() {
  try { refreshMainAppToday(); } catch (_) { /* noop */ }
  pushMeds();
  const ping = () => { try { refreshMainAppToday(); } catch (_) { /* noop */ } syncMainAppToTown().catch(() => {}); };
  bind(window, 'storage', (e) => {
    const key = e ? e.key : null;
    if (key && key !== MAIN_APP_STORAGE_KEY && key !== MAIN_APP_WATER_STATE_KEY) return;
    ping();
  });
  bind(document, 'visibilitychange', () => { if (!document.hidden) ping(); });
  bind(window, 'message', (e) => {
    if (!e || (e.origin && e.origin !== window.location.origin)) return;
    let data = e.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { return; } }
    if (!data || typeof data !== 'object') return;
    if (data.type === MAIN_APP_SYNC_PING) { ping(); pushMeds(); }
    else if (data.type === 'town-delete-med') deleteTownMed(data).catch(() => {});
  });
  bind(window, 'town:local-record', (ev) => onLocalRecord(ev));
  bind(window, 'town:backup-restored', () => { onBackupRestored().catch(() => {}); });
  return () => { while (teardowns.length) { const fn = teardowns.pop(); try { fn(); } catch (_) { /* noop */ } } };
}
export async function markTownReady() {
  townReady = true;
  try { refreshMainAppToday(); } catch (_) { /* noop */ }
  await pushMeds();
  return syncMainAppToTown();
}
