/**
 * backgrounds.js — 城市場景背景（螢幕空間底圖 ＋ 極淡時段濾鏡）
 * ---------------------------------------------------------------------------
 * · 三套可解鎖背景：paper（免費）／clouds（600 🪙）／kinmen-sea（1800 🪙）
 * · 底圖容器 `.iso-backdrop` 掛在 `#app` **最底層**（在 `.iso-camera` 之外）
 *   → 完全不跟隨 2.5D 鏡頭的縮放／拖移，也不影響逆等距點擊命中。
 * · 時段濾鏡：body.time-* → `.iso-backdrop::after` 極淡柔光疊色（paper 恆不套）。
 * · 資料持久化（★ 不更動 DB_VERSION）：meta.profile.background
 *   ＋ meta.profile.unlockedBackgrounds（讀取時自動補齊免費的 'paper'）。
 * ========================================================================= */
import { getProfile, purchaseBackground, setActiveBackground } from './storage.js';

/** 預設（免費）背景 id */
export const DEFAULT_BACKGROUND_ID = 'paper';

/** ★ 背景註冊表（唯一來源）：id / name / description / cost / img / tinted */
export const BACKGROUNDS = [
  {
    id: 'paper', name: '溫潤手帳紙紋',
    description: '淡淡的紙紋底，溫柔不刺眼，天天看最舒服。',
    cost: 0, img: './assets/backgrounds/bg-paper.jpg', tinted: false,
  },
  {
    id: 'clouds', name: '雲海浮島',
    description: '白雲在腳下慢慢流，城市像浮在雲海上面。',
    cost: 600, img: './assets/backgrounds/bg-clouds.jpg', tinted: true,
  },
  {
    id: 'kinmen-sea', name: '金門海天遠景',
    description: '海天交接的遠景，風獅爺陪著您看大海。',
    cost: 1800, img: './assets/backgrounds/bg-kinmen-sea.jpg', tinted: true,
  },
];

/** 金幣格式化（1,800 🪙） */
function fmtCoins(n) {
  return Number(n || 0).toLocaleString('en-US');
}

/** 依 id 取得背景定義（未知 id → 回退到預設背景） */
export function getBackground(id) {
  return BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];
}

/** 取得／建立螢幕空間底圖容器（#app 的最底層子節點） */
function ensureBackdrop() {
  // 全幅一體化：底圖掛載於 #app 最底層，覆蓋整個 App 畫面（自螢幕最頂端延伸至最底端）
  const app = document.getElementById('app');
  if (!app) return null;
  let node = app.querySelector('.iso-backdrop');
  if (!node) {
    node = document.createElement('div');
    node.className = 'iso-backdrop';
    node.setAttribute('aria-hidden', 'true');
    app.insertBefore(node, app.firstChild);
  }
  return node;
}

/** ★ 把背景套到螢幕空間底圖（只畫面，不寫資料）。 */
export function applyBackground(id) {
  const bg = getBackground(id);
  const node = ensureBackdrop();
  if (node) {
    node.dataset.bg = bg.id;
    node.style.backgroundImage = `url("${bg.img}")`;
  }
  return bg;
}

/** ★ 啟動時套用已存背景（讀 meta.profile.background）。 */
export async function applyStoredBackground() {  const profile = await getProfile();
  return applyBackground(profile.background || DEFAULT_BACKGROUND_ID);
}

/**
 * ★ 目前的背景狀態。
 * @returns {Promise<{activeId:string, active:object, unlocked:string[], list:object[]}>}
 */
export async function getBackgroundState() {
  const profile = await getProfile();
  // ★ 相容舊存檔：免費的 'paper' 永遠視為已解鎖
  const unlocked = Array.isArray(profile.unlockedBackgrounds) ? [...profile.unlockedBackgrounds] : [];
  if (!unlocked.includes(DEFAULT_BACKGROUND_ID)) unlocked.unshift(DEFAULT_BACKGROUND_ID);
  const active = getBackground(profile.background);
  return { activeId: active.id, active, unlocked, list: BACKGROUNDS };
}

/**
 * ★ 切換背景（★ 只允許已解鎖的背景；不動金幣）。
 * @param {string} id
 */
export async function switchBackground(id) {
  const state = await getBackgroundState();
  if (!state.unlocked.includes(id)) return { ok: false, reason: 'locked' };
  await setActiveBackground(id);
  applyBackground(id);
  return { ok: true };
}

/**
 * ★ 購買背景（扣 `coins`，`totalCoins` 不動 → 里程碑不會倒退）並立即套用。
 * @param {string} id
 */
export async function buyBackground(id) {
  const bg = getBackground(id);
  if (bg.cost <= 0) {
    await switchBackground(id);
    const profile = await getProfile();
    return { ok: true, coins: Number(profile.coins) || 0, background: id };
  }
  const result = await purchaseBackground(id, bg.cost);
  if (result.ok) applyBackground(id);
  return result;
}

/** ★ 渲染「🖼️ 城市背景」區塊（主題館內）。 */
export async function renderBackgroundSection(container, handlers = {}) {
  if (!container) return null;
  const state = handlers.state || (await getBackgroundState());
  container.innerHTML = '';

  for (const bg of state.list) {
    const unlocked = state.unlocked.includes(bg.id);
    const active = bg.id === state.activeId;
    const card = document.createElement('div');
    card.className = 'theme-card bg-card' + (active ? ' is-active' : '');

    const head = document.createElement('div');
    head.className = 'theme-card__head';
    const name = document.createElement('span');
    name.className = 'theme-card__name';
    name.textContent = bg.name;
    head.appendChild(name);
    const badge = document.createElement('span');
    badge.className = 'theme-card__badge';
    badge.textContent = active ? '✅ 使用中'
      : (unlocked ? '🔄 套用' : `🔒 ${fmtCoins(bg.cost)} 🪙`);
    head.appendChild(badge);
    card.appendChild(head);

    const desc = document.createElement('p');
    desc.className = 'theme-card__desc';
    desc.textContent = bg.description;
    card.appendChild(desc);

    const preview = document.createElement('div');
    preview.className = 'bg-card__preview';
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.draggable = false;
    img.src = bg.img;
    preview.appendChild(img);
    card.appendChild(preview);

    const actions = document.createElement('div');
    actions.className = 'theme-card__actions';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn ' + (unlocked ? 'btn--primary' : 'btn--good');
    if (active) {
      btn.textContent = '✅ 目前使用中';
      btn.disabled = true;
    } else if (unlocked) {
      btn.textContent = '🔄 套用這張背景';
      btn.addEventListener('click', () => handlers.onSwitch?.(bg));
    } else {
      btn.textContent = `🛒 解鎖（🪙 ${fmtCoins(bg.cost)}）`;
      btn.addEventListener('click', () => handlers.onBuy?.(bg));
    }
    actions.appendChild(btn);
    card.appendChild(actions);
    container.appendChild(card);
  }
  return state;
}
