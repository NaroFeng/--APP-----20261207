/**
 * postcard.js — 今日成果明信片（純原生 <canvas>，★ 零第三方套件）
 * 【隱私鐵律】記帳只顯示筆數（例：記帳 2 筆），嚴禁顯示花費數字。
 * 【版面】經典 3:2 橫幅實體明信片（1500 × 1000）：左「今日生活小記」／右「2.5D 浮空城市」。
 * 【字型】★ 統一字型堆疊（★ 嚴禁把 Emoji 字型排在最前）；文字一律整串一次 fillText。
 * 【圖示】★ 左側列表一律「向量色點 ＋ 純文字」（★ 畫布上不排 Emoji → 修 iOS Safari 上緣削切）。
 * 【排法】★ 雙模式：🗺️ 依照擺設（忠實呈現實際位置）／🧩 集中排列（洗牌後聚成緊密浮空島）。
 * 【落影】★ 離屏 Canvas 合成 → 單一連續、貼合整座島嶼外緣的自然懸空落影。
 * 【隱私】★ 集中排列只是「預覽計算」，絕不寫回 IndexedDB（真正的建築位置不變）。
 * ========================================================================= */
import { CATEGORIES, GRID_SIZE, getBuilding, getBuildingImagePath, getTheme } from './config.js';
import { isoMetrics, isoBuildingBox, getBaseRatio } from './board-iso.js';
import { localDateKey } from './date.js';
import { getActiveTheme, getAllLogs, getAllWarehouse, getCityName, getGrid } from './storage.js';
import { getCurrentTitle } from './milestones.js';

/** ★ 明信片畫布尺寸（經典 3:2 橫幅） */
export const POSTCARD_W = 1500;
export const POSTCARD_H = 1000;
/** ★ 明信片排法（★ 兩種都只是預覽計算，不寫回資料庫） */
export const POSTCARD_MODE_ACTUAL = 'actual';    // 🗺️ 依照擺設
export const POSTCARD_MODE_COMPACT = 'compact';  // 🧩 集中排列
/** 暖色調（實體明信片：厚紙米白 ＋ 柔和暖棕雙細框） */
const COLOR = {
  paper: '#FBF6EE', frame: '#D9CBB8', frameIn: '#E8DEC9', divider: '#DFD3C3',
  ink: '#3D2E22', soft: '#7A6855', list: '#4A3A2C',
  stamp: '#E3A76A', stampPanel: '#F7E7D0', stampInk: '#8A5326', postmark: '#8A6B52',
};
/** 6 類別色點配色（左側列表用；★ 全為向量純色，不含任何 Emoji） */
const DOT = {
  medicine: '#C0643C', water: '#4E8FA8', vault: '#B0862F',
  garden: '#5C8A3C', social: '#8A5A78', wellness: '#3F7A6A',
};
/** ★ 共用字型堆疊（★ 不含任何 Emoji 字型，避免 iOS 數字下沉／字距炸開） */
const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
/** 左側「今日生活小記」區（x 72..506） */
const LEFT = { x: 72, r: 506 };
/** 建築群繪圖區（x 585..1405 / y 120..815） */
const SCENE = { x: 585, y: 120, w: 820, h: 695 };
/** ★ 直向虛線分隔（左右分界 x=538）／右下角署名右對齊座標 */
const DIVIDER_X = 538;
const SIGN_X = 1416;
/** 單棟建築最大寬度（1–4 棟時放大到飽滿；滿城時自動縮小不裁切） */
const MAX_BUILDING_W = 280;
const TYPE_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.type, c]));
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];   // 星期（本地時間）
let ctxApi = null;

/** 初始化（由 ui.js 接線呼叫） */
export function initPostcard(ctx = {}) {
  ctxApi = ctx;
  return {
    share: sharePostcard,
    generate: generatePostcard,
    preview: renderPostcardCanvas,
    shareCanvas: sharePostcardCanvas,
    pack: packBuildingsCompact,
  };
}
/** toast（優先用注入的） */
function toast(message, kind = '') {
  if (typeof ctxApi?.showToast === 'function') { ctxApi.showToast(message, kind); return; }
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message; node.className = 'toast' + (kind ? ` is-${kind}` : ''); node.hidden = false;
}

/* ---------------------------------------- 資料收集（★ 只統計筆數，不碰金額） */
export async function collectPostcardData() {
  const dateKey = localDateKey();
  const counts = {};
  for (const log of await getAllLogs()) {
    const key = log?.dateKey || localDateKey(new Date(log?.time_stamp || 0));
    if (key !== dateKey) continue;
    if (!TYPE_MAP[log?.type]) continue;
    counts[log.type] = (counts[log.type] || 0) + 1;
  }
  const categories = CATEGORIES.filter((c) => counts[c.type] > 0).map((c) => ({
    type: c.type, name: c.name, label: c.actionLabel,   // ★ 日常行為簡稱（喝水 / 吃藥 / 記帳 / 運動 / 聊天 / 保健）
    unit: c.type === 'vault' ? '筆' : '次',   // ★ 記帳只顯示筆數，絕不顯示花費
    count: counts[c.type],
  }));
  const isToday = (ts) => Boolean(ts) && localDateKey(new Date(ts)) === dateKey;
  const warehouse = await getAllWarehouse(); const grid = await getGrid();
  const themeId = await getActiveTheme(); const theme = getTheme(themeId);
  const title = await getCurrentTitle();
  const cityName = await getCityName();
  return {
    dateKey, fullDateText: formatFullDate(dateKey), categories,
    newBuildings: warehouse.filter((w) => isToday(w.grantedAt)).length,
    upgraded: grid.filter((c) => (Number(c.level) || 1) >= 2 && isToday(c.placedAt)).length,
    themeId, themeName: theme.name, titleName: title?.name || '城市新手',
    cityName,   // ★ 城鎮自訂名稱（留空 = 顯示預設「銀髮生活城市」）
    board: grid.filter((c) => c && Number.isInteger(c.row) && Number.isInteger(c.col))
      .map((c) => ({ row: c.row, col: c.col, type: c.type, level: Number(c.level) || 1 })),
  };
}

/** 載入圖片；失敗回傳 null（→ 自動降級畫 Emoji，不會破圖）。路徑一律相對路徑 */
function loadImage(path) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img); img.onerror = () => resolve(null);
    img.src = path;
  });
}
/** ★ 組出 ctx.font 字串（★ 永不含前置 Emoji 字型） */
function fontOf(weight, size) { return `${weight} ${Math.round(size)}px ${FONT_FAMILY}`; }
/** ★ 完整本地日期：2026年11月30日 星期一（單一字串，避免字距異常） */
function formatFullDate(dateKey) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日 星期${WEEKDAYS[d.getDay()]}`;
}
/** ★ 依「實際已放置建築群的 Bounding Box」自動適中放大並置中（0 棟 → null） */
function computeSceneLayout(cells, themeId) {
  if (!cells.length) return null;
  const measure = (size) => {
    const m = isoMetrics(size);
    const items = cells.map((cell) => ({
      cell, box: isoBuildingBox(m, cell.row, cell.col, getBaseRatio(themeId, cell.type, cell.level)),
    }));
    const minX = Math.min(...items.map((it) => it.box.left));
    const minY = Math.min(...items.map((it) => it.box.top));
    const maxX = Math.max(...items.map((it) => it.box.left + it.box.imgW));
    const maxY = Math.max(...items.map((it) => it.box.top + it.box.imgW));
    const maxW = Math.max(...items.map((it) => it.box.imgW));
    return { m, items, minX, minY, w: maxX - minX, h: maxY - minY, maxW, size };
  };
  const fits = (r) => r.w <= SCENE.w - 40 && r.h <= SCENE.h - 80 && r.maxW <= MAX_BUILDING_W;
  let lo = 40; let hi = 1400; let best = measure(lo);
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2; const cand = measure(mid);
    if (fits(cand)) { best = cand; lo = mid; } else hi = mid;
  }
  // ★ 保險：若最小尺寸仍放不下（7×7 滿城），再等比縮小到完全放得下（絕不裁切）
  if (!fits(best)) {
    let s = best.size;
    while (s > 8 && !fits(measure(s))) s *= 0.92;
    best = measure(s);
  }
  const dx = SCENE.x + (SCENE.w - best.w) / 2 + 16 - best.minX;   // ★ 微靠右居中
  const dy = SCENE.y + (SCENE.h - best.h) / 2 - best.minY;
  return { m: best.m, items: best.items, dx, dy };
}

/**
 * ★ 集中排列：把建築洗牌後集中聚成緊密對稱的浮空島。
 * 輸入：buildings（陣列）＋ rng（亂數函式，預設 Math.random）
 * 輸出：新的建築陣列（★ 淺拷貝 → 絕不影響呼叫端，也絕不寫回資料庫）
 * 副作用：無（純函式）
 */
export function packBuildingsCompact(buildings, rng = Math.random) {
  const list = (Array.isArray(buildings) ? buildings : []).filter(Boolean).map((b) => ({ ...b }));
  // ── Fisher-Yates 隨機洗牌 ──
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.max(0, Math.min(0.999999, rng())) * (i + 1));
    const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
  }
  // ── 49 格位依「距中心 (3,3) 的平方距離」由小到大（同距離再依 r+c）──
  const mid = (GRID_SIZE - 1) / 2;
  const slots = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) slots.push({ row: r, col: c });
  }
  slots.sort((a, b) => {
    const da = (a.row - mid) * (a.row - mid) + (a.col - mid) * (a.col - mid);
    const db = (b.row - mid) * (b.row - mid) + (b.col - mid) * (b.col - mid);
    if (da !== db) return da - db;
    return (a.row + a.col) - (b.row + b.col);
  });
  const keep = Math.min(list.length, slots.length);
  return list.slice(0, keep).map((b, i) => ({ ...b, row: slots[i].row, col: slots[i].col }));
}

/** ★ 厚紙雙細框線（外框 28px 內縮 ＋ 更內一圈細線） ＋ 左｜右直向虛線 */
function drawPaper(g) {
  g.strokeStyle = COLOR.frame; g.lineWidth = 2;
  g.strokeRect(28, 28, POSTCARD_W - 56, POSTCARD_H - 56);
  g.strokeStyle = COLOR.frameIn; g.lineWidth = 1.5;
  g.strokeRect(44, 44, POSTCARD_W - 88, POSTCARD_H - 88);
  g.save(); g.strokeStyle = COLOR.divider; g.lineWidth = 1.5; g.setLineDash([6, 10]);
  g.beginPath(); g.moveTo(DIVIDER_X, 88); g.lineTo(DIVIDER_X, 912); g.stroke();
  g.restore();
}
/** ★ 左側「今日生活小記」（★ 向量色點 ＋ 純文字；★ 絕不在畫布排 Emoji） */
function drawLeftColumn(g, data) {
  g.textAlign = 'left';
  g.font = fontOf('bold', 38); g.fillStyle = COLOR.ink; g.fillText('今日生活小記', LEFT.x, 150);
  g.strokeStyle = COLOR.frame; g.lineWidth = 2;
  g.beginPath(); g.moveTo(LEFT.x, 182); g.lineTo(LEFT.r, 182); g.stroke();
  const list = (data.categories || []).slice(0, 6);
  if (!list.length) {
    g.font = fontOf('normal', 28); g.fillStyle = COLOR.soft; g.fillText('今天還沒有紀錄，明天再來喔～', LEFT.x, 240);
  } else {
    list.forEach((c, i) => {
      const y = 246 + i * 66;
      g.fillStyle = DOT[c.type] || COLOR.stampInk;
      g.beginPath(); g.arc(LEFT.x + 14, y, 10, 0, Math.PI * 2); g.fill();
      g.font = fontOf('normal', 30); g.fillStyle = COLOR.list;
      g.fillText(`${c.label || c.name} ${c.count} ${c.unit}`, LEFT.x + 44, y);
    });
  }
  /* ── 左下角精簡摘要（★ 今日建築動態只顯示大於 0 的項目） ── */
  const sum = [`城市稱號：${data.titleName}`, `目前共 ${(data.board || []).length} 棟`];
  const dyn = [];
  if (Number(data.newBuildings) > 0) dyn.push(`新增 ${data.newBuildings} 棟`);
  if (Number(data.upgraded) > 0) dyn.push(`升級 ${data.upgraded} 棟`);
  if (dyn.length) sum.push(dyn.join('　'));
  g.font = fontOf('normal', 24); g.fillStyle = COLOR.soft;
  sum.forEach((t, i) => g.fillText(t, LEFT.x, 812 + i * 38));
}
/** ★ 右側 2.5D 浮空城市風景（★ 依 row+col 畫家順序 ＋ 離屏統一輪廓落影） */
async function drawCity(g, data) {
  const cells = (data.board || []).filter((c) => c && Number.isInteger(c.row) && Number.isInteger(c.col))
    .sort((a, b) => (a.row + a.col) - (b.row + b.col));
  const images = new Map();
  await Promise.all([...new Set(cells.map((c) => `${c.type}_${c.level}`))].map(async (key) => {
    const [type, level] = key.split('_');
    images.set(key, await loadImage(getBuildingImagePath(data.themeId, type, Number(level))));
  }));
  const layout = computeSceneLayout(cells, data.themeId);
  if (!layout) {
    g.textAlign = 'center'; g.font = fontOf('normal', 34); g.fillStyle = COLOR.soft;
    g.fillText('今天開始蓋出第一棟建築吧！', SCENE.x + SCENE.w / 2, SCENE.y + SCENE.h / 2);
    g.textAlign = 'left'; return;
  }
  /* ── ① 離屏畫布（與繪圖區同尺寸）：乾淨畫出整座浮空島 ── */
  const off = document.createElement('canvas');
  off.width = SCENE.w; off.height = SCENE.h;
  const og = off.getContext('2d');
  for (const { cell, box } of layout.items) {
    const img = images.get(`${cell.type}_${cell.level}`);
    const x = layout.dx + box.left - SCENE.x;
    const y = layout.dy + box.top - SCENE.y;
    if (img) {
      og.drawImage(img, x, y, box.imgW, box.imgW);
    } else {
      og.textAlign = 'center'; og.font = fontOf('normal', Math.round(box.imgW * 0.45)); og.fillStyle = COLOR.ink;
      og.fillText(getBuilding(cell.type, cell.level)?.emoji || '', x + box.cx, y + box.bottom - box.imgW * 0.08);
      og.textAlign = 'left';
    }
  }
  /* ── ② 一次性貼上整張離屏城市 → 單一連續、貼合島嶼外緣的自然懸空落影 ── */
  g.save();
  g.shadowColor = 'rgba(45, 36, 28, 0.16)';
  g.shadowBlur = 18;
  g.shadowOffsetX = 0;
  g.shadowOffsetY = 12;
  g.drawImage(off, SCENE.x, SCENE.y);
  g.restore();
}
/** ★ 右上角純向量郵票（齒孔鋸齒邊 ＋ 主題簡稱） */
function drawStamp(g, data) {
  const x = 1330; const y = 60; const w = 86; const h = 116;
  g.fillStyle = COLOR.stamp; g.fillRect(x, y, w, h);
  g.fillStyle = COLOR.stampPanel; g.fillRect(x + 9, y + 9, w - 18, h - 18);
  g.fillStyle = COLOR.paper;                      // ★ 齒孔（沿邊緣打孔）
  const hole = (cx, cy) => { g.beginPath(); g.arc(cx, cy, 3.4, 0, Math.PI * 2); g.fill(); };
  for (let px = x + 5; px < x + w - 3; px += 9) { hole(px, y); hole(px, y + h); }
  for (let py = y + 5; py < y + h - 3; py += 9) { hole(x, py); hole(x + w, py); }
  const chars = Array.from(String(data.themeName || ''));
  const half = Math.ceil(chars.length / 2);
  const lines = chars.length <= 2 ? [chars.join('')] : [chars.slice(0, half).join(''), chars.slice(half).join('')];
  g.fillStyle = COLOR.stampInk; g.textAlign = 'center'; g.font = fontOf('bold', 26);
  lines.forEach((t, i) => g.fillText(t, x + w / 2, y + h / 2 + (lines.length > 1 ? (i - 0.5) * 36 : 0)));
  g.textAlign = 'left';
  drawPostmark(g, 1317, 118, String(data.dateKey || '').slice(0, 4));
}
/** ★ 純向量郵戳（微傾斜淡色圓形 ＋ 年份） */
function drawPostmark(g, cx, cy, year) {
  g.save();
  g.translate(cx, cy); g.rotate(-0.21); g.globalAlpha = 0.55;
  g.strokeStyle = COLOR.postmark;
  for (const [r, lw] of [[39, 3], [33, 1.5]]) {
    g.lineWidth = lw; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke();
  }
  g.beginPath(); g.moveTo(-24, 9); g.lineTo(24, 9); g.stroke();
  g.fillStyle = COLOR.postmark; g.textAlign = 'center';
  g.font = fontOf('bold', 22); g.fillText(year || '', 0, -19);
  g.font = fontOf('normal', 13); g.fillText('銀髮城市', 0, 24);
  g.textAlign = 'left'; g.restore();
}
/** ★ 右下角署名與完整日期（右對齊；★ 帶入城鎮自訂名稱） */
function drawSignature(g, data) {
  const signText = data.cityName
    ? `${data.cityName} · ${data.themeName}`
    : `銀髮生活城市 · ${data.themeName}`;
  g.textAlign = 'right'; g.font = fontOf('bold', 34); g.fillStyle = COLOR.ink;
  g.fillText(signText, SIGN_X, 878);
  g.font = fontOf('normal', 26); g.fillStyle = COLOR.soft;
  g.fillText(String(data.fullDateText || ''), SIGN_X, 914);
  g.textAlign = 'left';
}

/** 把明信片畫到 canvas 上（輸入：canvas + collectPostcardData() 結果；輸出：canvas；副作用：繪圖） */
export async function drawPostcard(canvas, data) {
  const g = canvas.getContext('2d');
  canvas.width = POSTCARD_W; canvas.height = POSTCARD_H;
  g.fillStyle = COLOR.paper; g.fillRect(0, 0, POSTCARD_W, POSTCARD_H);
  g.textBaseline = 'middle';   // ★ 統一垂直對齊（修正 iOS 數字下沉）
  g.textAlign = 'left';
  drawPaper(g);        // 厚紙雙細框 ＋ 左｜右虛線
  drawLeftColumn(g, data);
  await drawCity(g, data);
  drawStamp(g, data);  // ★ 郵票與郵戳疊在風景右上角（實體明信片質感）
  drawSignature(g, data);
  return canvas;
}
/** 產生明信片（輸入：無；輸出：canvas / blob / data） */
export async function generatePostcard() {
  const data = await collectPostcardData();
  const canvas = document.createElement('canvas');
  await drawPostcard(canvas, data);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return { canvas, blob, dataUrl: canvas.toDataURL('image/png'), data };
}

/**
 * ★ 依「排法」產生明信片畫布（供預覽彈窗使用）。
 * 輸入：mode（'actual' 依照擺設／'compact' 集中排列）＋ rng（亂數來源，預設 Math.random）
 * 輸出：{ canvas, data }
 * 副作用：★ 只讀資料庫；集中排列僅作用於回傳的副本，**絕不寫回 IndexedDB**
 */
export async function renderPostcardCanvas(mode = POSTCARD_MODE_ACTUAL, rng = Math.random) {
  const data = await collectPostcardData();
  if (mode === POSTCARD_MODE_COMPACT) {
    data.board = packBuildingsCompact(data.board, rng);
  }
  const canvas = document.createElement('canvas');
  await drawPostcard(canvas, data);
  return { canvas, data };
}
/** 觸發瀏覽器下載（純前端，不需後端） */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
/**
 * ★ 分享／儲存「已經渲染好的那一張」明信片（預覽彈窗的主按鈕）。
 * 輸入：canvas（已渲染的明信片）＋ data
 * 輸出：Blob|null
 * 副作用：優先 navigator.share，不支援時自動下載 PNG
 */
export async function sharePostcardCanvas(canvas, data) {
  try {
    if (!canvas) { toast('明信片產生失敗了，請再試一次', 'bad'); return null; }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) { toast('明信片產生失敗了，請再試一次', 'bad'); return null; }
    const filename = `silver-city-postcard-${String(data?.dateKey || '').replace(/-/g, '')}.png`;
    const file = typeof File === 'function' ? new File([blob], filename, { type: 'image/png' }) : null;
    const canShare = Boolean(file) && navigator.canShare && navigator.canShare({ files: [file] });
    if (canShare) {
      try {
        await navigator.share({ files: [file], title: '我的銀髮生活城市' });
        toast('明信片分享出去囉！', 'good');
        return blob;
      } catch (err) {
        if (err && err.name === 'AbortError') return blob;   // 使用者取消分享
      }
    }
    downloadBlob(blob, filename);
    toast('明信片已經下載好了，請從相簿分享喔～', 'good');
    return blob;
  } catch (err) {
    toast('明信片產生失敗了，請再試一次', 'bad');
    return null;
  }
}
/** 分享今日明信片：優先 navigator.share，不支援則自動下載 PNG（輸入：無；輸出：Blob|null） */
export async function sharePostcard() {
  try {
    const { canvas, data } = await renderPostcardCanvas(POSTCARD_MODE_ACTUAL);
    return await sharePostcardCanvas(canvas, data);
  } catch (err) {
    toast('明信片產生失敗了，請再試一次', 'bad');
    return null;
  }
}
