/**
 * board-iso.js — 2.5D 等距「透明浮空建築群」棋盤（純視圖層抽換，零資料層改動）
 * ---------------------------------------------------------------------------
 * · ★ 無實體底板：一般瀏覽模式背景完全透明（僅編輯模式才顯示 7×7 菱形對齊框線）
 * · ★ 統一微漂浮：建築圖／等級角標套用同一段 iso-float（4s、delay 0）→ 接縫絕不裂開
 * · ★ 鏡頭（camera）：.iso-camera 以 translate3d + scale 驅動平移與縮放
 *   · 手機（≤500px）預設 1.60x、桌機 1.15x；範圍 0.80x ～ 4.50x（步進 0.30x）
 *   · 單指拖移 / 雙指捏合 / 桌機滾輪；12px 防手抖門檻（累計位移 < 12px = 點擊）
 *   · 點擊一律走「逆等距投影」pixelToIsoCell → 任意縮放／拖移都 100% 精準命中
 * · 幾何：W = 單格寬、H = 0.55W；cx = 中 + (col-row)*W/2；cy = topPad + (row+col+1)*H/2
 * · 熱區（.iso-tile）座標 100% 靜止不動 → 長者點擊不會飄移
 * ========================================================================= */
import { getTheme, GRID_SIZE } from './config.js';

/** 等距幾何常數（H = 0.55W 依實測 PNG 斜率定死，★ 嚴禁改成 0.50） */
export const ISO = {
  H_RATIO: 0.55,
  TOP_PAD: 0.90,     // 預備 Lv.4 高屋頂
  BOTTOM_PAD: 0.55,  // 懸崖厚度 + 懸空投影
  CLIFF: 0.36,       // 懸崖厚度
  W_FACTOR: 7.15,    // ★ 7×7：W = availW / 7.15 → 整座棋盤剛好塞滿寬度
  H_FACTOR: 5.25,    // ★ 7×7：W = availH / 5.25 → 整座棋盤剛好塞滿高度
  MIN_W: 48,         // 每格觸控寬度下限
};

/** 未知主題的底座補償 fallback */
export const DEFAULT_BASE_RATIO = 0.86;

/** ★ 鏡頭（camera）參數：縮放範圍、手機／桌機預設倍率、防手抖門檻 */
export const CAMERA = {
  MIN_SCALE: 0.80,
  MAX_SCALE: 4.50,
  STEP: 0.40,
  MOBILE_MAX_W: 500,
  MOBILE_SCALE: 1.60,   // ★ 手機預設 1.60x
  DESKTOP_SCALE: 1.15,  // ★ 桌機預設 1.15x
  TAP_SLOP: 12,      // ★ 12px 防手抖：< 12px 判定為點擊
};

/** ★ 實測底座寬度補償表（每棟建築圖內「底座寬度 ÷ 圖片寬度」） */
export const BASE_RATIO = {
  kinmen: {
    garden: [0.875, 0.930, 0.902, 0.914], medicine: [0.775, 0.873, 0.773, 0.930],
    social: [0.777, 0.846, 0.928, 0.891], vault: [0.770, 0.867, 0.855, 0.928],
    water: [0.760, 0.764, 0.920, 0.912], wellness: [0.775, 0.873, 0.771, 0.926],
  },
  classic: {
    garden: [0.783, 0.895, 0.877, 0.928], medicine: [0.775, 0.873, 0.773, 0.926],
    social: [0.775, 0.803, 0.920, 0.928], vault: [0.785, 0.873, 0.922, 0.926],
    water: [0.834, 0.820, 0.801, 0.930], wellness: [0.848, 0.875, 0.850, 0.926],
  },
};

/** 取某棟建築的底座補償比例（未知主題／類別 → 0.86） */
export function getBaseRatio(themeId, type, level) {
  const v = BASE_RATIO[themeId]?.[type]?.[Number(level) - 1];
  return Number.isFinite(v) ? v : DEFAULT_BASE_RATIO;
}

/** 各主題的浮空建築群配色 */
const ISO_THEME = {
  kinmen: { grass: '#dde9e1', line: '#a9c3d0', cliffA: '#cbd6db', cliffB: '#93a6b0', shadow: 'rgba(30,60,80,0.22)' },
  classic: { grass: '#ebe3d2', line: '#c9b999', cliffA: '#d8c9aa', cliffB: '#a2917a', shadow: 'rgba(90,70,45,0.22)' },
};

/** 取主題配色（未知主題 → 由 boardPalette 推導） */
export function isoPalette(themeId) {
  if (ISO_THEME[themeId]) return ISO_THEME[themeId];
  const p = getTheme(themeId).boardPalette || {};
  return { grass: p['--board-cell'] || '#e6efe8', line: p['--board-line'] || '#bfd4e1', cliffA: p['--board-bg'] || '#dde4e8', cliffB: p['--board-shadow'] || '#a4b1b8', shadow: 'rgba(60,50,40,0.22)' };
}

/** 依單格寬度 W 算出整座浮空建築群的幾何（★ 7×7 = 49 格） */
export function isoMetrics(W) {
  const H = W * ISO.H_RATIO;
  const topPad = W * ISO.TOP_PAD;
  const bottomPad = W * ISO.BOTTOM_PAD;
  const cliff = W * ISO.CLIFF;
  const stageW = GRID_SIZE * W;
  return { W, H, topPad, bottomPad, cliff, stageW, stageH: topPad + GRID_SIZE * H + bottomPad, cx: stageW / 2, stageCenterX: stageW / 2 };
}

/** 格位 (row, col) 的菱形中心點 */
export function isoCellCenter(m, row, col) {
  return {
    cx: m.cx + (col - row) * (m.W / 2),
    cy: m.topPad + (row + col + 1) * (m.H / 2),
  };
}

/** 建築圖片方塊（水平置中於 cx、底邊對齊菱形底緣） */
export function isoBuildingBox(m, row, col, ratio) {
  const { cx, cy } = isoCellCenter(m, row, col);
  const imgW = (m.W / ratio) * 1.02;          // ★ 多 2% 微疊合，消除白縫
  const bottom = cy + m.H / 2 + imgW * 0.045;  // ★ 補償 512px PNG 底部約 4.3% 留白
  return { cx, cy, imgW, bottom, left: cx - imgW / 2, top: bottom - imgW };
}

/**
 * ★ 逆等距投影：未縮放的舞台座標 → 7×7 格位（純函式・無副作用）
 * 輸入：px / py = 舞台本地座標（未縮放）；metrics = isoMetrics(W)
 * 輸出：{ row, col }（0..6）；超出棋盤 → null
 */
export function pixelToIsoCell(px, py, metrics) {
  const m = metrics || {};
  const W = m.W, H = m.H;
  if (!W || !H) return null;
  const u = (px - m.stageCenterX) / (W / 2);
  const v = (py - m.topPad) / (H / 2);
  const col = Math.floor((v + u) / 2);
  const row = Math.floor((v - u) / 2);
  if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) return null;
  return { row, col };
}

/* ===== 編輯模式專用：7×7 菱形對齊框線（一般瀏覽模式由 CSS 完全隱藏） ===== */
function gridMarkup(m, pal, cells) {
  const hw = m.W / 2;
  const hh = m.H / 2;
  let out = '';
  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const c = isoCellCenter(m, row, col);
      const occupied = Boolean(cells[row * GRID_SIZE + col]);
      const dash = occupied ? '' : ' stroke-dasharray="7 6"';
      out += `<path d="M ${c.cx},${c.cy - hh} L ${c.cx + hw},${c.cy} L ${c.cx},${c.cy + hh} L ${c.cx - hw},${c.cy} Z"`
        + ` fill="none" stroke="${pal.line}" stroke-width="1.6" opacity="${occupied ? 0.45 : 0.9}"${dash}/>`;
    }
  }
  return out;
}

/* ===== 空城引導：7×7 區域外框虛線輪廓（極淡） ===== */
function outlineMarkup(m, pal) {
  const half = GRID_SIZE / 2;
  const T = { x: m.cx, y: m.topPad };
  const R = { x: m.cx + half * m.W, y: m.topPad + half * m.H };
  const B = { x: m.cx, y: m.topPad + GRID_SIZE * m.H };
  const L = { x: m.cx - half * m.W, y: m.topPad + half * m.H };
  return `<path d="M ${T.x},${T.y} L ${R.x},${R.y} L ${B.x},${B.y} L ${L.x},${L.y} Z"`
    + ` fill="none" stroke="${pal.line}" stroke-width="2" stroke-dasharray="10 9" opacity="0.55"/>`;
}

/* ===== 渲染控制器（由 ui.js 透過 ctx 呼叫）===== */

/** 建立浮空建築群棋盤控制器（ctx：boardEl / getThemeId / getTileInfo / onTileClick …） */
export function initBoardIso(ctx) {
  const boardEl = ctx.boardEl;
  const wrap = boardEl.parentElement;            // ★ #board-wrap（鏡頭視窗）
  let W = 0;
  let cells = [];

  /* ★ 鏡頭層：.iso-camera 包住 .iso-stage（transform = 平移 ＋ 縮放） */
  const camera = document.createElement('div');
  camera.className = 'iso-camera';
  const stage = document.createElement('div');
  stage.className = 'iso-stage';
  camera.appendChild(stage);
  boardEl.appendChild(camera);

  const layer = {};
  for (const key of ['guide', 'grid', 'tiles', 'buildings', 'badges']) {
    layer[key] = document.createElement('div');
    layer[key].className = `iso-layer iso-layer--${key}`;
    stage.appendChild(layer[key]);
  }
  boardEl.classList.add('board--iso');
  // ★ 菱形熱區層 = 真正的 grid（螢幕閱讀器不會 confusion）
  layer.tiles.setAttribute('role', 'grid');
  layer.tiles.setAttribute('aria-label', '7×7 城市棋盤');

  /* ★ 空城引導（0 棟建築時顯示；放置 ≥ 1 棟即自動隱藏） */
  const guide = document.createElement('div');
  guide.className = 'iso-empty-guide';
  guide.hidden = true;
  layer.guide.appendChild(guide);

  /* ================= 鏡頭（camera）================= */
  const cam = { scale: 1, tx: 0, ty: 0 };
  /** 目前視窗的預設縮放（手機 1.60x／桌機 1.15x） */
  function defaultScale() {
    return (window.innerWidth <= CAMERA.MOBILE_MAX_W) ? CAMERA.MOBILE_SCALE : CAMERA.DESKTOP_SCALE;
  }
  function applyCamera() {
    camera.style.transform = `translate3d(${cam.tx}px, ${cam.ty}px, 0) scale(${cam.scale})`;
  }
  /**
   * ★ 邊界鎖定（Clamp）：棋盤永遠不會飛出畫面外，也永遠能拖到四個角落。
   *   · **放寬**：即使「內容比視窗小」（縮小到 0.80x ～ 1.0x）仍可順暢拖移
   *     → 單邊保留約 **2.25 格**的活動空間（padX / padY）
   *   · hardCap：保底至少留 **1.5 格**寬在視口內 → 整座島絕不會滑出螢幕找不到
   *   · 只做「合法 Clamp」，**不強制鎖死** tx / ty（保留使用者當前的平移）
   *   （7×7 舞台 × 最高 4.50x 時，四個角落 (0,0)/(0,6)/(6,0)/(6,6) 皆可拖到）
   */
  function clampCamera() {
    if (!wrap || !W) return;
    const wrapW = wrap.clientWidth, wrapH = wrap.clientHeight;
    if (!wrapW || !wrapH) return;
    const m = isoMetrics(W);
    const scale = cam.scale;
    const contentW = m.stageW * scale;
    const contentH = m.stageH * scale;

    // ★ 單邊約 2.25 格的活動空間（以「縮放後的格寬 / 格高」為單位）
    const padX = 2.25 * m.W * scale;
    const padY = 2.25 * m.H * scale;
    const rawMaxTx = Math.max(padX, (contentW - wrapW) / 2 + padX * 0.5);
    const rawMaxTy = Math.max(padY, (contentH - wrapH) / 2 + padY * 0.5);
    // ★ 保底：至少留 1.5 格在視口內（島嶼不會整座滑出螢幕）
    const hardCapX = Math.max(0, wrapW / 2 + contentW / 2 - 1.5 * m.W * scale);
    const hardCapY = Math.max(0, wrapH / 2 + contentH / 2 - 1.5 * m.H * scale);
    const maxTx = Math.min(rawMaxTx, hardCapX);
    const maxTy = Math.min(rawMaxTy, hardCapY);

    cam.tx = Math.min(maxTx, Math.max(-maxTx, cam.tx));
    cam.ty = Math.min(maxTy, Math.max(-maxTy, cam.ty));
  }
  function setScale(next) {
    cam.scale = Math.min(CAMERA.MAX_SCALE, Math.max(CAMERA.MIN_SCALE, next));
    clampCamera();
    applyCamera();
  }
  function resetCamera() {
    cam.scale = defaultScale();
    cam.tx = 0; cam.ty = 0;
    clampCamera();
    applyCamera();
  }

  /* ---------- 手勢：單指拖移 / 雙指捏合 / 滾輪縮放 ----------
   * ★ 所有 Pointer 監聽都掛在「持久外層」（#board-wrap 或 window），
   *   **絕不**掛在會被 render() 洗掉的內層節點 → 棋盤重繪絕不會解除監聽。
   * --------------------------------------------------------------- */
  const pointers = new Map();
  let drag = null;
  let pinch = null;
  let suppressClick = false;

  /**
   * ★ 清掉所有殘留指標狀態。
   * 幽靈指標（沒收到 pointerup 的舊指標）會讓「單指拖移」被誤判成「雙指捏合」
   * → 棋盤變成只能縮放、不能拖（**合併之後拖不動**的元凶之一）。
   */
  function resetInputState() {
    pointers.clear();
    drag = null;
    pinch = null;
  }
  /** 同一個事件只處理一次（#board-wrap 與 window 兩層監聽的去重） */
  function markHandled(e) { if (e) e.__scHandled = true; }
  function isHandled(e) { return !!(e && e.__scHandled); }

  /** 縮放鈕不參與鏡頭手勢 */
  function isUiTarget(e) {
    const t = e.target;
    return !!(t && t.closest && t.closest('.iso-zoom'));
  }
  function onPointerDown(e) {
    if (!wrap || !W || isUiTarget(e)) return;
    // ★ 新手勢開始 → 清掉所有殘留（幽靈）指標
    if (e.isPrimary !== false) pointers.clear();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const multi = pointers.size >= 2;
    if (multi && e.isPrimary === false) {
      // ★ 第二根手指 → 捏合縮放
      const p = [...pointers.values()];
      pinch = { d0: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s0: cam.scale };
      drag = null;
    } else {
      // ★ 主指標 → 一律走單指拖移（就算 map 內有幽靈指標也不會誤判成捏合）
      if (multi) pinch = null;
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, bx: cam.tx, by: cam.ty, moved: false };
    }
  }
  function onPointerMove(e) {
    if (isHandled(e)) return;
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const p = [...pointers.values()];
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      if (pinch.d0 > 0) setScale(pinch.s0 * (d / pinch.d0));
      markHandled(e);
      return;
    }
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) >= CAMERA.TAP_SLOP) drag.moved = true;
      if (drag.moved) {
        cam.tx = drag.bx + dx;
        cam.ty = drag.by + dy;
        clampCamera();
        applyCamera();
      }
    }
    markHandled(e);
  }
  function onPointerUp(e) {
    if (isHandled(e)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!drag || drag.id !== e.pointerId) { markHandled(e); return; }
    const dist = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
    const moved = drag.moved || dist >= CAMERA.TAP_SLOP;
    drag = null;
    markHandled(e);
    if (moved) {
      // ★ 拖移後的殘留 click 一律吞掉（避免誤觸建築／提醒框）
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 400);
      return;
    }
    handleTap(e);
  }
  function onPointerCancel(e) {
    if (isHandled(e)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    drag = null;
    markHandled(e);
  }
  function onWheel(e) {
    if (!wrap || !W || isUiTarget(e)) return;
    e.preventDefault();
    setScale(cam.scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
  }

  /** ★ 建築命中：用「身體」方框（.iso-building 的實際矩形）→ 點屋頂也不會選錯格 */
  function hitBuilding(px, py) {
    const nodes = layer.buildings.querySelectorAll('.iso-building');
    let best = null, bestScore = -1;
    for (const n of nodes) {
      const x = n.offsetLeft, y = n.offsetTop;
      if (px < x || px > x + n.offsetWidth || py < y || py > y + n.offsetHeight) continue;
      const score = Number(n.dataset.brow) + Number(n.dataset.bcol);
      if (score > bestScore) { bestScore = score; best = n; }
    }
    return best ? { row: Number(best.dataset.brow), col: Number(best.dataset.bcol) } : null;
  }

  /** ★ 單指點擊：位移 < 12px 且未命中提醒框／縮放鈕 → 逆等距精準命中 */
  function handleTap(e) {
    if (!W || isUiTarget(e)) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width) return;
    const px = (e.clientX - rect.left) / cam.scale;
    const py = (e.clientY - rect.top) / cam.scale;
    const editing = boardEl.classList.contains('is-placing') || boardEl.classList.contains('is-moving');
    let hit = null;
    if (!editing) hit = hitBuilding(px, py);     // ★ 一般瀏覽模式：建築優先（點屋頂 = 點那棟）
    if (!hit) {
      const cell = pixelToIsoCell(px, py, isoMetrics(W));
      if (!cell) return;
      hit = cell;
    }
    ctx.onTileClick(hit.row, hit.col, cells[hit.row * GRID_SIZE + hit.col] || null);
  }

  /** 拖移後的殘留 click 一律吞掉（避免誤觸建築／提醒框；縮放鈕不受影響） */
  function onClickCapture(e) {
    if (!suppressClick) return;
    suppressClick = false;
    if (e.target && e.target.closest && e.target.closest('.iso-zoom')) return;
    e.stopPropagation();
    e.preventDefault();
  }

  if (wrap) {
    // ★ 監聽一律掛在持久外層（#board-wrap / window）→ 內層重繪絕不解除監聽
    wrap.addEventListener('pointerdown', onPointerDown);
    wrap.addEventListener('pointermove', onPointerMove);
    wrap.addEventListener('pointerup', onPointerUp);
    wrap.addEventListener('pointercancel', onPointerCancel);
    wrap.addEventListener('click', onClickCapture, true);
    // ★ window 保險層：指標移出 #board-wrap 時仍能追蹤（同一事件只處理一次）
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    // ★ 視窗失焦 / 分頁隱藏 → 清掉殘留指標（避免幽靈指標讓拖移失效）
    window.addEventListener('blur', resetInputState);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') resetInputState();
    });
    wrap.addEventListener('wheel', onWheel, { passive: false });
    const zoomBtns = wrap.querySelectorAll('[data-zoom]');
    zoomBtns.forEach((b) => {
      const kind = b.dataset.zoom;
      b.addEventListener('click', () => {
        if (kind === 'in') setScale(cam.scale + CAMERA.STEP);
        else if (kind === 'out') setScale(cam.scale - CAMERA.STEP);
        else resetCamera();
      });
    });
  }

  /** 設定資料（不畫，畫畫用 render） */
  function setData(nextCells) {
    cells = nextCells || [];
  }
  /** 絕對定位（px） */
  function place(node, x, y, w, h, z) {
    Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, zIndex: String(z) });
  }
  /** 菱形觸控熱區（點擊熱區的唯一來源；★ 座標永久靜止） */
  function buildTile(m, row, col, cell) {
    const btn = document.createElement('button');
    Object.assign(btn, { type: 'button', className: cell ? 'iso-tile' : 'iso-tile iso-tile--empty' });
    btn.setAttribute('role', 'gridcell');
    btn.dataset.row = String(row);
    btn.dataset.col = String(col);
    const { cx, cy } = isoCellCenter(m, row, col);
    place(btn, cx - m.W / 2, cy - m.H / 2, m.W, m.H, (row + col) * 10 + 1);
    const info = ctx.getTileInfo(row, col, cell);
    btn.setAttribute('aria-label', info.label);
    if (info.name) btn.dataset.name = info.name;
    btn.addEventListener('click', () => ctx.onTileClick(row, col, cell));
    return btn;
  }
  /** 建築（容器 = 熱區：只留「身體」；圖片 pointer-events:none，往外溢出顯示） */
  function buildBuilding(m, row, col, cell) {
    const box = isoBuildingBox(m, row, col, getBaseRatio(ctx.getThemeId(), cell.type, cell.level));
    const btn = document.createElement('button');
    Object.assign(btn, { type: 'button', className: 'iso-building', tabIndex: -1 });
    btn.setAttribute('aria-hidden', 'true');
    btn.dataset.brow = String(row);
    btn.dataset.bcol = String(col);
    // ★ 熱區 = 中央 76% × 上方 95.5%（到基地線為止）→ 不會搶走鄰格的地面
    /* 依建築等級收緊熱區：等級越高建築越高，熱區上緣同步上移，避免前排透明天空攔截後方點擊 */
    const leftR = 0.16;
    const topR = cell.level === 1 ? 0.48 : cell.level === 2 ? 0.38 : 0.28;
    const bottomR = 0.955;
    place(
      btn,
      box.left + box.imgW * leftR,
      box.top + box.imgW * topR,
      box.imgW * (1 - leftR * 2),
      box.imgW * (bottomR - topR),
      (row + col) * 10 + 2
    );
    const moving = ctx.getMovingPos && ctx.getMovingPos();
    if (moving && moving.row === row && moving.col === col) btn.classList.add('is-moving');
    // ★ 漂浮包裝層：只有視覺漂浮（熱區完全不動；圖與角標同一節奏 → 接縫不裂）
    const float = document.createElement('span');
    float.className = 'iso-float iso-building__float';
    const img = document.createElement('img');
    Object.assign(img, { className: 'iso-building__img', alt: '', loading: 'lazy', decoding: 'async', draggable: false, src: ctx.getBuildingImagePath(cell.type, cell.level) });
    Object.assign(img.style, { left: `${-box.imgW * leftR}px`, top: `${-box.imgW * topR}px`, width: `${box.imgW}px`, height: `${box.imgW}px` });
    const emoji = document.createElement('span');
    Object.assign(emoji, { className: 'iso-building__emoji', textContent: ctx.getBuildingEmoji(cell.type, cell.level) });
    img.addEventListener('load', () => { emoji.style.display = 'none'; });
    img.addEventListener('error', () => { img.remove(); emoji.style.display = ''; });
    float.append(img, emoji);
    btn.append(float);
    btn.addEventListener('click', () => ctx.onTileClick(row, col, cell));
    return btn;
  }
  /** 等級角標（固定在該格前下緣；★ 與建築同步漂浮） */
  function buildLevelBadge(m, row, col, cell) {
    const { cx, cy } = isoCellCenter(m, row, col);
    const node = document.createElement('span');
    Object.assign(node, { className: 'iso-lv iso-float', textContent: `Lv.${cell.level}` });
    node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, { left: `${cx}px`, top: `${cy + m.H / 2}px`, zIndex: String((row + col) * 10 + 4) });
    return node;
  }
  /** 重畫整座浮空建築群 */
  function render() {
    if (!W) return;
    // ★ 重繪前清掉過期／失效的指標狀態（不中斷下一次手勢；scale/tx/ty 原樣保留）
    resetInputState();
    const m = isoMetrics(W);
    boardEl.style.setProperty('--iso-stage-w', `${m.stageW}px`);
    boardEl.style.setProperty('--iso-stage-h', `${m.stageH}px`);
    /* ★ 單格寬度（--iso-w）注入 .iso-stage → 角標／提醒框等比縮放（不受 --font-scale 影響） */
    stage.style.setProperty('--iso-w', `${m.W}px`);
    const pal = isoPalette(ctx.getThemeId());
    // ★ 搬家模式：棋盤層級也標記（ui.js 會加 is-placing，這裡補 is-moving 保險）
    boardEl.classList.toggle('is-moving', Boolean(ctx.getMovingPos && ctx.getMovingPos()));
    // ★ 編輯模式框線（★ 一般瀏覽模式：CSS opacity:0 → 完全不可見）
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const attrs = { class: 'iso-island iso-grid', viewBox: `0 0 ${m.stageW} ${m.stageH}`, width: m.stageW, height: m.stageH, 'aria-hidden': 'true' };
    Object.entries(attrs).forEach(([k, v]) => svg.setAttribute(k, v));
    svg.innerHTML = gridMarkup(m, pal, cells);
    layer.grid.replaceChildren(svg);
    ['tiles', 'buildings', 'badges'].forEach((k) => layer[k].replaceChildren());
    for (let row = 0; row < GRID_SIZE; row++) {
      for (let col = 0; col < GRID_SIZE; col++) {
        const cell = cells[row * GRID_SIZE + col] || null;
        layer.tiles.appendChild(buildTile(m, row, col, cell));
        if (!cell) continue;
        layer.buildings.appendChild(buildBuilding(m, row, col, cell));
        layer.badges.appendChild(buildLevelBadge(m, row, col, cell));
      }
    }
    // ★ 空城引導（0 棟建築 → 顯示極淡輪廓 + 短文字；≥1 棟 → 自動隱藏）
    const occupied = cells.filter(Boolean).length;
    guide.hidden = occupied > 0;
    if (!guide.hidden) {
      guide.style.left = `${m.cx}px`;
      guide.style.top = `${m.topPad + (GRID_SIZE / 2) * m.H}px`;
      guide.innerHTML = `<svg class="iso-empty-guide__shape" viewBox="0 0 ${m.stageW} ${m.stageH}" aria-hidden="true">`
        + `${outlineMarkup(m, pal)}</svg>`
        + '<p class="iso-empty-guide__text">點下方「＋ 記事」，蓋下第一棟建築吧！</p>';
    }
    clampCamera();
    applyCamera();
    layoutNpcs();
  }
  /** 朋友 NPC 漫步座標（★ 獨立步道：橫向排列，與棋盤座標完全無關） */
  function layoutNpcs() {
    const el2 = ctx.getFriendsEl && ctx.getFriendsEl();
    if (!el2 || el2.hidden || el2.classList.contains('is-hidden')) return;
    const nodes = [...el2.querySelectorAll('.friend')];
    if (!nodes.length) return;
    // ★ 氣泡保持橫向單行且不切出螢幕 → 靠邊的朋友把氣泡往內推
    const half = 110;
    const vw = window.innerWidth || 375;
    nodes.forEach((node) => {
      const r = node.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      let shift = 0;
      if (cx - half < 0) shift = half - cx;
      else if (cx + half > vw) shift = vw - cx - half;
      node.style.setProperty('--bubble-shift', `${Math.round(shift)}px`);
    });
  }
  /** 依剩餘寬高計算單格寬度並重畫 */
  function fit(availW, availH) {
    if (!availW || !availH) return;
    W = Math.max(ISO.MIN_W, Math.floor(Math.min(availW / ISO.W_FACTOR, availH / ISO.H_FACTOR) * 100) / 100);
    render();
  }

  cam.scale = defaultScale();
  applyCamera();

  return {
    setData, render, fit, layoutNpcs,
    /** ★ 清掉殘留指標狀態（彈窗開啟 / 視窗失焦 / 重繪前由外部呼叫） */
    resetInputState,
    get width() { return W; },
    get camera() { return cam; },
  };
}
