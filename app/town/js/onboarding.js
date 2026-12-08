/**
 * onboarding.js — 極簡首次使用導覽（Phase 3 下半）
 * ---------------------------------------------------------------------------
 * · 首次開啟（`meta.onboardingDone !== true`）→ 顯示最多 **3 張大字體引導卡**
 *   ① 點「記事」記錄日常，用說的也能記
 *   ② 達標蓋金門特色建築與一鍵合併
 *   ③ 點建築看大圖與自由搬家
 * · 附「跳過」「下一步／開始使用」；完成後寫入 `meta.onboardingDone = true`。
 * · ☰ 選單 →「📖 重新看教學」可隨時重開。
 *
 * 【無障礙】Modal：role="dialog" + aria-modal、Esc 可關閉、背景點擊可關閉、
 *   開啟時焦點移入、關閉時還原、觸控目標 ≥ 56px。
 * ========================================================================= */

import { getMeta, setMeta } from './storage.js';

/** 引導卡內容（最多 3 張） */
export const ONBOARDING_CARDS = [
  {
    icon: '📝',
    title: '記下今天的生活小事',
    body: '點下面的「＋ 記事」，喝水、吃藥、記帳、運動、聊天、保健，'
      + '按一下大按鈕就完成。\n不方便打字時，可以按「🎤 按一下，用說的記」直接說出來。',
  },
  {
    icon: '🏘️',
    title: '達標就蓋出一棟金門建築',
    body: '同一類別當天做到目標，就會養出一棟專屬你的金門建築。\n'
      + '兩棟一樣的建築，隨時按「🤝 合併」就能升級成更壯觀的建築。',
  },
  {
    icon: '📍',
    title: '點建築看大圖，還能自由搬家',
    body: '點棋盤上的建築，可以看清楚的大圖與名字。\n'
      + '用「📍 搬家」就能換位置；點另一棟建築，則是直接互換位置。',
  },
];

/** meta 鍵：是否已完成首次教學 */
const META_KEY = 'onboardingDone';

/** 由 ui.js 注入的依賴 */
let ctxApi = null;
/** 目前 Modal 節點（第一次顯示時才建立） */
let modal = null;
/** 目前顯示第幾張卡 */
let current = 0;
/** 焦點還原用 */
let returnFocus = null;

/**
 * 初始化（由 ui.js 接線呼叫）。
 * @param {object} ctx 注入依賴：{ storage, config, getState, onRestored, showToast }
 */
export function initOnboarding(ctx = {}) {
  ctxApi = ctx;
  return { show: showOnboarding, maybeShow: maybeShowOnboarding };
}

/** toast（優先用注入的） */
function toast(message, kind = '') {
  if (typeof ctxApi?.showToast === 'function') {
    ctxApi.showToast(message, kind);
    return;
  }
  const node = document.getElementById('toast');
  if (!node) return;
  node.textContent = message;
  node.className = 'toast' + (kind ? ` is-${kind}` : '');
  node.hidden = false;
}

/* ---------------------------------------------------------------------------
   Modal 建立
   ------------------------------------------------------------------------- */
function buildModal() {
  const node = document.createElement('div');
  node.className = 'modal';
  node.id = 'onboarding-modal';
  node.setAttribute('role', 'dialog');
  node.setAttribute('aria-modal', 'true');
  node.setAttribute('aria-labelledby', 'onboarding-title');
  node.hidden = true;
  node.innerHTML = `
    <div class="modal__backdrop"></div>
    <div class="modal__panel">
      <header class="modal__head">
        <h2 class="modal__title" id="onboarding-title">👋 歡迎來到銀髮生活城市</h2>
        <button class="modal__close" type="button" id="onboarding-close"
                aria-label="關閉教學">✕</button>
      </header>
      <div class="modal__body">
        <div class="onboard__card">
          <p class="onboard__icon" id="onboarding-icon" aria-hidden="true">📝</p>
          <p class="onboard__title" id="onboarding-card-title">記下今天的生活小事</p>
          <p class="onboard__body" id="onboarding-card-body"></p>
        </div>
        <p class="onboard__dots" id="onboarding-dots" aria-live="polite">1 / 3</p>
      </div>
      <footer class="modal__foot">
        <button class="btn btn--primary btn--block" id="onboarding-next" type="button">
          下一步 →
        </button>
        <button class="btn btn--soft btn--block" id="onboarding-skip" type="button">
          ⏭ 跳過
        </button>
      </footer>
    </div>`;
  document.body.appendChild(node);

  const q = (id) => node.querySelector(`#${id}`);
  q('onboarding-close').addEventListener('click', () => finish(true));
  q('onboarding-skip').addEventListener('click', () => finish(true));
  q('onboarding-next').addEventListener('click', onNext);
  node.querySelector('.modal__backdrop').addEventListener('click', () => finish(true));

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !modal || modal.hidden) return;
    e.stopPropagation();
    finish(true);
  }, true);

  return node;
}

/* ---------------------------------------------------------------------------
   顯示 / 關閉
   ------------------------------------------------------------------------- */
function renderCard() {
  if (!modal) return;
  const card = ONBOARDING_CARDS[current];
  const total = ONBOARDING_CARDS.length;
  modal.querySelector('#onboarding-icon').textContent = card.icon;
  modal.querySelector('#onboarding-card-title').textContent = card.title;
  modal.querySelector('#onboarding-card-body').textContent = card.body;
  modal.querySelector('#onboarding-dots').textContent = `${current + 1} / ${total}`;
  const next = modal.querySelector('#onboarding-next');
  next.textContent = current === total - 1 ? '✓ 開始使用' : '下一步 →';
}

function openModalNode() {
  if (!modal) modal = buildModal();
  returnFocus = document.activeElement;
  modal.hidden = false;
  modal.style.zIndex = '55';   // ★ 低於 ui.js 的 Modal（60+）
  document.body.style.overflow = 'hidden';
  renderCard();
  const first = modal.querySelector('#onboarding-next');
  if (first) first.focus({ preventScroll: true });
}

function closeModalNode() {
  if (!modal) return;
  modal.hidden = true;
  if (!document.querySelector('.modal:not([hidden])')) {
    document.body.style.overflow = '';
  }
  if (returnFocus && returnFocus.focus) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
}

/**
 * 結束導覽。
 * @param {boolean} markDone 是否寫入 `meta.onboardingDone = true`
 */
async function finish(markDone) {
  closeModalNode();
  if (markDone) {
    try {
      await setMeta(META_KEY, true);
    } catch (err) {
      /* 寫入失敗不影響使用 */
    }
  }
}

/** 下一張卡；最後一張 → 完成 */
function onNext() {
  if (current < ONBOARDING_CARDS.length - 1) {
    current += 1;
    renderCard();
    return;
  }
  finish(true);
}

/**
 * 顯示導覽（可隨時重開）。
 */
export function showOnboarding() {
  current = 0;
  openModalNode();
}

/**
 * ★ 首次開啟才顯示（`meta.onboardingDone !== true`）。
 * @returns {Promise<boolean>} 是否顯示了導覽
 */
export async function maybeShowOnboarding() {
  try {
    const done = await getMeta(META_KEY, false);
    if (done === true) return false;
  } catch (err) {
    return false;
  }
  showOnboarding();
  toast('歡迎！跟著三張卡片學一下喔～', 'good');
  return true;
}
