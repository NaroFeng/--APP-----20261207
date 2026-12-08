/**
 * voice.js — 語音快速記事 + 慢速收音引擎（Phase 3 上半）
 * ---------------------------------------------------------------------------
 * 三個職責：
 *   1. 收音：Web Speech API（SpeechRecognition / webkitSpeechRecognition），
 *      lang = 'zh-TW'；**使用者主動點擊才啟動**（不自動開麥克風）。
 *      ★ 慢速收音引擎：continuous + interimResults，句中停頓不截斷，
 *        自訂靜音容忍 2.8 秒 → 自動停止並確認。
 *   2. ★ 純前端確定性解析：Keyword + Regex 判別 6 大類、帶出項目名稱與金額。
 *      **嚴禁** fetch / XHR / 任何外部 API（辨識完全在本機瀏覽器完成）。
 *   3. 渲染「大字體確認卡片」→ 使用者確認後，才交給 ui.js 的 submitNote()，
 *      與手動點擊走**同一條** 30 分／4 小時冷卻 → 進度緩衝 → 原子交易。
 *
 * ★ 相容性：不支援 Web Speech API 的瀏覽器**不隱藏、不報錯**，
 *   只在槽位顯示柔和提示「此瀏覽器不支援語音，請直接點選下方分類」。
 * ========================================================================= */

import { CATEGORIES, getCategory, VOICE_RULES, VOICE_NAME_MAP, VOICE_DEFAULT_NAMES } from './config.js';

/** 不支援語音時的柔和提示（★ 不隱藏按鈕、不丟錯誤） */
export const VOICE_UNSUPPORTED_TEXT = '此瀏覽器不支援語音，請直接點選下方分類';
/** 收音中的狀態文案 */
export const VOICE_LISTENING_TEXT = '🎤 正在聽您說話，請慢慢說…';
/** 聽不清楚時的提示 */
export const VOICE_NOT_CLEAR_TEXT = '沒聽清楚，請再說一次';
/** 麥克風被拒絕時的提示 */
export const VOICE_DENIED_TEXT = '麥克風沒有開啟，請允許錄音，或直接點下方分類。';
/** 使用者主動結束收音的按鈕文案 */
export const VOICE_DONE_TEXT = '⏹ 我說完了';

/**
 * ★ 慢速收音的時間規則（適配長者慢速說話、句中停頓）。
 *   silenceMs        連續多久沒有新語音 → 自動停止並進入確認
 *   noInputTimeoutMs 完全沒有語音輸入 → 多久後提示「沒聽清楚」
 *   maxSessionMs     單次收音上限（避免無限占用麥克風）
 */
export const VOICE_TIMING = {
  silenceMs: 2800,
  noInputTimeoutMs: 6000,
  maxSessionMs: 15000,
};

/* ---------------------------------------------------------------------------
   環境偵測
   ------------------------------------------------------------------------- */

/**
 * 瀏覽器是否支援 Web Speech API。
 * @returns {boolean}
 */
export function isVoiceSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * 取 SpeechRecognition 建構子（相容 webkit 前綴）。
 * @returns {Function|null}
 */
export function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/* ---------------------------------------------------------------------------
   ★ 純函式：解析
   ------------------------------------------------------------------------- */

/** 比對前先去掉空白與常見標點（中英文皆可） */
export function normalizeForMatch(text) {
  return String(text ?? '')
    .replace(/[\s，。！？、,.!?;；:：""''「」『』（）()【】\[\]]/g, '');
}

/** 金額擷取規則（依類別） */
const AMOUNT_RULES = {
  vault: { re: /(\d+(?:\.\d+)?)\s*(?:元|圓|塊|塊錢|台幣|新台幣|\$)/, unit: '元' },
  water: { re: /(\d+(?:\.\d+)?)\s*(?:cc|CC|毫升|ml|ML)/, unit: 'cc' },
};

/**
 * ★ 從原文抓金額（純函式）。
 * @param {string} text 原始辨識文字
 * @param {string} [type] 已判定的類別（只抓該類的金額單位）
 * @returns {{value:number, unit:string}|null}
 */
export function extractAmount(text, type = null) {
  const s = String(text ?? '');
  const types = type ? [type] : Object.keys(AMOUNT_RULES);
  for (const t of types) {
    const rule = AMOUNT_RULES[t];
    if (!rule) continue;
    const m = s.match(rule.re);
    if (m) {
      const value = Number(m[1]);
      if (Number.isFinite(value)) return { value, unit: rule.unit };
    }
  }
  return null;
}

/**
 * ★ 語音文字 → 類別 / 名稱 / 金額（純函式、無副作用、無網路）。
 *
 * 規則：
 *   · 命中關鍵字者取「最長命中」；同長度依 `priority`（藥局優先）。
 *   · 正則規則視為極長命中（優先於一般關鍵字）。
 *   · 比對 `friends` 姓名 → 一律判為 social（姓名比關鍵字更明確）。
 *
 * @param {string} text 辨識到的原文
 * @param {{friends?: Array<{name?:string}>}} [options]
 * @returns {{
 *  ok:boolean, raw:string, type:string|null, itemName:string,
 *  amount:number|null, unit:string, keyword:string, reason:string|null
 * }}
 */
export function parseVoiceText(text, options = {}) {
  const raw = String(text ?? '').trim();
  const friends = Array.isArray(options.friends) ? options.friends : [];
  const hay = normalizeForMatch(raw);

  const fail = (reason) => ({
    ok: false, raw, type: null, itemName: '', amount: null, unit: '',
    keyword: '', reason,
  });
  if (!hay) return fail('empty');

  /** 候選：{ type, keyword, len, source } */
  const candidates = [];

  // ① 朋友姓名（比對 friends 名單）→ 一律 social
  for (const f of friends) {
    const name = normalizeForMatch(f?.name || '');
    if (name.length >= 2 && hay.includes(name)) {
      candidates.push({ type: 'social', keyword: String(f.name), len: name.length, source: 'friend' });
    }
  }

  // ② 類別關鍵字（最長命中；同長度依 priority）
  for (const cat of CATEGORIES) {
    const rule = VOICE_RULES[cat.type];
    if (!rule) continue;
    for (const w of rule.words || []) {
      const key = normalizeForMatch(w);
      if (key && hay.includes(key)) {
        candidates.push({ type: cat.type, keyword: w, len: key.length, source: 'literal' });
      }
    }
  }

  // ③ 正則規則（比關鍵字更明確 → 視為極長命中）
  for (const cat of CATEGORIES) {
    const rule = VOICE_RULES[cat.type];
    if (!rule) continue;
    for (const p of rule.patterns || []) {
      if (p.re.test(hay)) {
        candidates.push({ type: cat.type, keyword: p.name || cat.actionLabel, len: 50, source: 'pattern' });
      }
    }
  }

  if (!candidates.length) return fail('no-match');

  // 勝出者：命中字數長者先贏；同長度 → priority 小的先贏（藥局優先）
  candidates.sort((a, b) => {
    if (b.len !== a.len) return b.len - a.len;
    return (VOICE_RULES[a.type]?.priority ?? 99) - (VOICE_RULES[b.type]?.priority ?? 99);
  });
  const win = candidates[0];

  // ★ 名稱：命中關鍵字 → 建議名稱；
  //   正則命中時，優先用「同類別中最長的字面關鍵字」當名稱（「花了50元買菜」→ 買菜）
  let itemName = '';
  if (win.source === 'friend') {
    itemName = win.keyword;
  } else {
    let literal = '';
    for (const w of VOICE_RULES[win.type]?.words || []) {
      const key = normalizeForMatch(w);
      if (key && hay.includes(key) && key.length > literal.length) literal = w;
    }
    const nameKey = literal || win.keyword;
    itemName = VOICE_NAME_MAP[nameKey] || nameKey || getCategory(win.type).actionLabel;
  }

  const amount = extractAmount(raw, win.type);
  return {
    ok: true,
    raw,
    type: win.type,
    itemName,
    amount: amount ? amount.value : null,
    unit: amount ? amount.unit : '',
    keyword: win.keyword,
    reason: null,
  };
}

/* ---------------------------------------------------------------------------
   ★ 慢速收音：純邏輯（可在 Node 端 Mock 測試）
   ------------------------------------------------------------------------- */

/**
 * ★ 語音片段累積器（純函式工廠，無 DOM / 無網路）。
 *
 * 瀏覽器在 `continuous + interimResults` 模式下會把一句話拆成多個
 * `results` 片段；本累積器以「片段索引 → 文字」保存，
 * 之後依索引順序拼接 → 得到完整句子（句中停頓不會被截斷）。
 *
 * @returns {{
 *   ingest: (results:ArrayLike<any>, resultIndex?:number, offset?:number) => string,
 *   nextOffset: () => number,
 *   text: string,
 *   hasText: boolean,
 *   reset: () => void,
 * }}
 */
export function createTranscriptAccumulator() {
  /** @type {Map<number, string>} */
  const segments = new Map();

  return {
    /**
     * 餵入一批瀏覽器結果。
     * @param {ArrayLike<any>} results SpeechRecognitionResultList（近似陣列）
     * @param {number} [resultIndex] 本次變動的起始索引
     * @param {number} [offset] 本批結果在整句中的起始偏移（重啟收音時用）
     */
    ingest(results, resultIndex = 0, offset = 0) {
      const list = Array.from(results || []);
      for (let i = resultIndex; i < list.length; i++) {
        const r = list[i];
        const t = r && r[0] ? String(r[0].transcript || '') : '';
        if (!t) continue;
        segments.set(offset + i, t.replace(/\s+/g, ' ').trim());
      }
      return this.text;
    },

    /** 下一批結果應使用的起始偏移（避免重啟收音時覆蓋舊片段） */
    nextOffset() {
      if (!segments.size) return 0;
      let max = -1;
      for (const k of segments.keys()) if (k > max) max = k;
      return max + 1;
    },

    /** 完整句子 */
    get text() {
      const keys = [...segments.keys()].sort((a, b) => a - b);
      return keys.map((k) => segments.get(k)).join('');
    },

    /** 是否已經有語音內容 */
    get hasText() {
      return this.text.length > 0;
    },

    /** 清空 */
    reset() {
      segments.clear();
    },
  };
}

/**
 * ★ 收音狀態判定（純函式）。
 *
 * @param {{startedAt?:number, lastResultAt?:number, now?:number, hasText?:boolean, timing?:object}} state
 * @returns {'continue'|'silence-stop'|'no-input-timeout'|'max-stop'}
 */
export function evaluateCaptureState(state = {}) {
  const t = state.timing || VOICE_TIMING;
  const startedAt = Number(state.startedAt) || 0;
  const lastResultAt = Number(state.lastResultAt) || startedAt;
  const now = Number(state.now) || 0;
  const hasText = Boolean(state.hasText);

  if (now - startedAt >= t.maxSessionMs) return 'max-stop';
  if (!hasText && now - startedAt >= t.noInputTimeoutMs) return 'no-input-timeout';
  if (hasText && now - lastResultAt >= t.silenceMs) return 'silence-stop';
  return 'continue';
}

/**
 * ★ 建立慢速收音工作階段（瀏覽器端）。
 *
 * @param {{
 *   onPartial?: (text:string) => void,
 *   onFinal?: (text:string, reason:string) => void,
 *   onError?: (message:string, reason:string) => void,
 *   onUnsupported?: () => void,
 *   timing?: object,
 * }} [handlers]
 * @returns {{
 *   start: () => boolean,
 *   stop: () => void,
 *   destroy: () => void,
 *   isActive: () => boolean,
 *   text: string,
 * }}
 */
export function createSlowVoiceSession(handlers = {}) {
  const {
    onPartial = () => {},
    onFinal = () => {},
    onError = () => {},
    onUnsupported = () => {},
    timing = VOICE_TIMING,
  } = handlers;

  const acc = createTranscriptAccumulator();
  let recognition = null;
  let active = false;
  let startedAt = 0;
  let lastResultAt = 0;
  let timer = null;
  let baseIndex = 0;
  let restarts = 0;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  /** 收音結束（自動或手動）：有內容 → onFinal；沒內容 → onError */
  const finalize = (reason) => {
    if (!active) return;
    active = false;
    clearTimer();
    try { if (recognition) recognition.abort(); } catch { /* 已停止 */ }
    recognition = null;
    const text = acc.text;
    if (!text) {
      onError(reason === 'denied' ? VOICE_DENIED_TEXT : VOICE_NOT_CLEAR_TEXT, reason);
      return;
    }
    onFinal(text, reason);
  };

  /** 每 250ms 檢查一次靜音 / 逾時 / 上限 */
  const tick = () => {
    timer = null;
    if (!active) return;
    const verdict = evaluateCaptureState({
      startedAt,
      lastResultAt,
      now: Date.now(),
      hasText: acc.hasText,
      timing,
    });
    if (verdict === 'continue') {
      timer = setTimeout(tick, 250);
      return;
    }
    if (verdict === 'no-input-timeout') {
      finalize('no-input-timeout');
      return;
    }
    finalize(verdict);
  };

  /** 啟動（或重啟）一次瀏覽器收音 */
  const runRecognition = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      active = false;
      clearTimer();
      onUnsupported();
      return false;
    }
    try {
      recognition = new Ctor();
    } catch {
      active = false;
      clearTimer();
      onUnsupported();
      return false;
    }

    recognition.lang = 'zh-TW';
    // ★ 慢速收音：句子不因停頓被瀏覽器截斷 + 即時回饋已辨識文字
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const text = acc.ingest(event?.results, event?.resultIndex ?? 0, baseIndex);
      lastResultAt = Date.now();
      onPartial(text);
    };

    recognition.onerror = (event) => {
      const err = String(event?.error || '');
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        finalize('denied');
        return;
      }
      if (err === 'no-speech' || err === 'aborted') return; // 由計時器接手
      finalize('error');
    };

    recognition.onend = () => {
      // ★ 瀏覽器自行結束收音的處置：
      //   · 已有語音內容 → 視為「話說完了」直接收尾（避免重開收音把同一句話接兩次）
      //   · 尚無內容   → 在時限內重新開啟，等使用者開口（最多 3 次）
      if (!active) return;
      if (Date.now() - startedAt >= timing.maxSessionMs) {
        finalize('max-stop');
        return;
      }
      if (acc.hasText) {
        finalize('end');
        return;
      }
      if (restarts >= 3) {
        finalize('no-input-timeout');
        return;
      }
      restarts++;
      baseIndex = acc.nextOffset();
      try {
        recognition.start();
      } catch {
        finalize('end');
      }
    };

    try {
      recognition.start();
    } catch {
      active = false;
      clearTimer();
      onError(VOICE_NOT_CLEAR_TEXT, 'start-failed');
      return false;
    }
    return true;
  };

  return {
    /** 開始收音 */
    start() {
      if (active) return false;
      acc.reset();
      active = true;
      startedAt = Date.now();
      lastResultAt = startedAt;
      baseIndex = 0;
      if (!runRecognition()) return false;
      clearTimer();
      timer = setTimeout(tick, 250);
      return true;
    },

    /** 使用者按「我說完了」→ 立即結束（走同一條確認流程） */
    stop() {
      finalize('manual');
    },

    /** 銷毀（關視窗 / 換頁時呼叫，確保麥克風關閉） */
    destroy() {
      active = false;
      clearTimer();
      try { if (recognition) recognition.abort(); } catch { /* 已停止 */ }
      recognition = null;
    },

    /** 是否正在收音 */
    isActive() {
      return active;
    },

    /** 目前已辨識的完整句子 */
    get text() {
      return acc.text;
    },
  };
}

/**
 * ★ Step 2「用說的填」：把辨識文字轉成要填入輸入框的內容（純函式）。
 *
 * · water：偵測到 cc / ml 數字 → **自動保留容量文字**（例如「喝水 300cc」）
 * · vault：偵測到金額數字 → 同步回填選填金額欄
 * · 其他類別：直接帶入解析出的項目名稱
 * · `preferRaw`：新增藥品名等「原話比較重要」的欄位 → 直接帶入原文
 *
 * @param {string} text 辨識到的原文
 * @param {string} [type] 目前所在類別
 * @param {{friends?: Array<{name?:string}>, preferRaw?: boolean}} [options]
 * @returns {{name:string, amount:number|null, unit:string, raw:string, parsed:object}}
 */
export function buildDictationFill(text, type = null, options = {}) {
  const raw = String(text ?? '').trim();
  const parsed = parseVoiceText(raw, options);
  let name = parsed.ok && parsed.itemName ? parsed.itemName : raw;
  let amount = parsed.amount;
  let unit = parsed.unit;

  if (options.preferRaw) {
    // ★ 藥品名稱等欄位：保留原話（使用者說什麼就填什麼，可再自行修改）
    name = raw;
  } else if (type === 'water') {
    const cap = extractAmount(raw, 'water');
    if (cap) {
      amount = cap.value;
      unit = cap.unit;
      const capText = `${cap.value}cc`;
      // ★ 自動保留容量文字（避免「300cc」被吃掉）
      if (!name.includes(capText)) name = name ? `${name} ${capText}` : capText;
    }
  } else if (type === 'vault') {
    const money = extractAmount(raw, 'vault');
    if (money) {
      amount = money.value;
      unit = money.unit;
    }
  }

  return { name, amount, unit, raw, parsed };
}

/* ---------------------------------------------------------------------------
   ★ 語音槽位控制器（渲染 + 收音 + 確認卡片）
   ------------------------------------------------------------------------- */

/**
 * 在「記事 Step 1」最上方的槽位掛上語音快速記事。
 *
 * @param {HTMLElement} container 槽位容器（index.html 的 #note-voice-slot）
 * @param {{
 *   onConfirm?: (payload:{type:string,itemName:string,amount:number|null,unit:string,raw:string}) => void,
 *   onStatus?: (status:string) => void,
 *   getFriends?: () => Promise<Array<object>>,
 * }} [handlers]
 * @returns {{destroy:()=>void, reset:()=>void, getState:()=>string}}
 */
export function mountVoiceSlot(container, handlers = {}) {
  const {
    onConfirm = () => {},
    onStatus = () => {},
    getFriends = async () => [],
  } = handlers;

  let session = null;
  let state = 'idle';
  let destroyed = false;

  const root = document.createElement('div');
  root.className = 'voice';
  root.id = 'voice-root';
  container.innerHTML = '';
  container.appendChild(root);

  const clear = () => { root.innerHTML = ''; };
  const setState = (s) => { state = s; onStatus(s); };

  /* ---------------- 不支援語音（柔和提示，不隱藏、不報錯） ---------------- */
  function renderUnsupported() {
    clear();
    setState('unsupported');
    const p = document.createElement('p');
    p.className = 'voice__unsupported';
    p.id = 'voice-unsupported';
    p.textContent = VOICE_UNSUPPORTED_TEXT;
    root.appendChild(p);
  }

  /* ---------------- 待機：大按鈕 ---------------- */
  function renderIdle() {
    clear();
    setState('idle');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--voice';
    btn.id = 'voice-start-btn';
    btn.textContent = '🎤 按一下，用說的記';
    btn.addEventListener('click', () => { start(); });
    root.appendChild(btn);

    const tip = document.createElement('p');
    tip.className = 'voice__tip';
    tip.textContent = '不會打字也沒關係，按一下就好。';
    root.appendChild(tip);
  }

  /* ---------------- 收音中（狀態 + 即時預覽 + 「我說完了」） ---------------- */
  function renderListening() {
    clear();
    setState('listening');

    const status = document.createElement('p');
    status.className = 'voice__status is-listening';
    status.id = 'voice-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.textContent = VOICE_LISTENING_TEXT;
    root.appendChild(status);

    // ★ 收音過程中即時顯示已辨識的文字預覽
    const preview = document.createElement('p');
    preview.className = 'voice__preview';
    preview.id = 'voice-preview';
    preview.setAttribute('aria-live', 'polite');
    preview.textContent = '';
    root.appendChild(preview);

    const stop = document.createElement('button');
    stop.type = 'button';
    stop.className = 'btn btn--soft btn--block';
    stop.id = 'voice-stop-btn';
    stop.textContent = VOICE_DONE_TEXT;
    stop.setAttribute('aria-label', '停止收音（我說完了）');
    stop.addEventListener('click', () => { stopListening(); });
    root.appendChild(stop);
  }

  /* ---------------- 聽不清楚 ---------------- */
  function renderError(message) {
    clear();
    setState('error');
    const p = document.createElement('p');
    p.className = 'voice__error';
    p.id = 'voice-error';
    p.setAttribute('role', 'alert');
    p.textContent = message;
    root.appendChild(p);

    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn btn--primary btn--block';
    again.id = 'voice-again-btn';
    again.textContent = '🔁 再說一次';
    again.addEventListener('click', () => { start(); });
    root.appendChild(again);

    const manual = document.createElement('button');
    manual.type = 'button';
    manual.className = 'btn btn--ghost btn--block';
    manual.id = 'voice-manual-btn';
    manual.textContent = '✏️ 我自己選類別';
    manual.addEventListener('click', () => { renderIdle(); });
    root.appendChild(manual);
  }

  /* ---------------- ★ 大字體確認卡片 ---------------- */
  function renderConfirm(parse) {
    clear();
    setState('confirm');
    const card = document.createElement('div');
    card.className = 'voice__card';
    card.id = 'voice-confirm-card';

    const title = document.createElement('p');
    title.className = 'voice__card-title';
    title.textContent = '我這樣聽對了嗎？';
    card.appendChild(title);

    const raw = document.createElement('p');
    raw.className = 'voice__raw';
    raw.id = 'voice-raw';
    raw.textContent = `「${parse.raw}」`;
    card.appendChild(raw);

    if (!parse.type) {
      const hint = document.createElement('p');
      hint.className = 'voice__error';
      hint.id = 'voice-nomatch';
      hint.setAttribute('role', 'alert');
      hint.textContent = '沒聽懂這是哪一類，請點一個類別。';
      card.appendChild(hint);
    }

    // ── 類別（可微調） ──
    let currentType = parse.type || null;
    const catWrap = document.createElement('div');
    catWrap.className = 'voice__cats';
    catWrap.setAttribute('role', 'group');
    catWrap.setAttribute('aria-label', '選擇類別');
    const catButtons = new Map();

    for (const cat of CATEGORIES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn--step voice__cat' + (cat.type === currentType ? ' is-on' : '');
      b.dataset.type = cat.type;
      b.textContent = `${cat.emoji} ${cat.actionLabel}`;
      b.setAttribute('aria-pressed', cat.type === currentType ? 'true' : 'false');
      catButtons.set(cat.type, b);
      catWrap.appendChild(b);
    }
    card.appendChild(catWrap);

    // ── 名稱（可微調） ──
    const nameField = document.createElement('div');
    nameField.className = 'field';
    const nameLabel = document.createElement('label');
    nameLabel.className = 'field__label';
    nameLabel.setAttribute('for', 'voice-name');
    nameLabel.textContent = '記什麼？（可以自己改）';
    const nameInput = document.createElement('input');
    nameInput.className = 'field__input';
    nameInput.id = 'voice-name';
    nameInput.type = 'text';
    nameInput.autocomplete = 'off';
    nameInput.enterkeyhint = 'done';
    nameInput.value = parse.itemName || (currentType ? (VOICE_DEFAULT_NAMES[currentType] || '') : '');
    nameField.append(nameLabel, nameInput);
    card.appendChild(nameField);

    let nameTouched = false;
    nameInput.addEventListener('input', () => { nameTouched = true; });

    // ── 金額（選填；只有金庫 / 喝水需要） ──
    const amountField = document.createElement('div');
    amountField.className = 'field';
    const amountLabel = document.createElement('label');
    amountLabel.className = 'field__label';
    amountLabel.setAttribute('for', 'voice-amount');
    const amountInput = document.createElement('input');
    amountInput.className = 'field__input';
    amountInput.id = 'voice-amount';
    amountInput.type = 'number';
    amountInput.inputMode = 'numeric';
    amountInput.min = '0';
    if (parse.amount != null) amountInput.value = String(parse.amount);
    amountField.append(amountLabel, amountInput);
    card.appendChild(amountField);

    const unitOf = (type) => (type === 'water' ? 'cc' : '元');

    const syncAmountField = () => {
      const t = currentType;
      const need = t === 'vault' || t === 'water';
      amountField.hidden = !need;
      if (need) amountLabel.textContent = t === 'water' ? '幾 cc？（可以不填）' : '多少錢？（可以不填）';
    };
    syncAmountField();

    const syncNameWithType = () => {
      if (nameTouched) return;
      const def = currentType ? (VOICE_DEFAULT_NAMES[currentType] || '') : '';
      if (def) nameInput.value = def;
    };

    for (const [type, b] of catButtons) {
      b.addEventListener('click', () => {
        currentType = type;
        for (const [t, btn2] of catButtons) {
          btn2.classList.toggle('is-on', t === currentType);
          btn2.setAttribute('aria-pressed', t === currentType ? 'true' : 'false');
        }
        syncNameWithType();
        syncAmountField();
      });
    }

    // ── 動作 ──
    const actions = document.createElement('div');
    actions.className = 'voice__actions';

    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'btn btn--primary btn--block';
    ok.id = 'voice-ok-btn';
    ok.textContent = '✅ 確認記下來';
    ok.addEventListener('click', () => {
      if (!currentType) {
        const hint = document.getElementById('voice-nomatch');
        if (hint) {
          hint.textContent = '請先點一個類別喔。';
          hint.focus?.();
        }
        return;
      }
      const name = nameInput.value.trim();
      if (!name) {
        nameInput.focus();
        return;
      }
      const rawAmount = Number(amountInput.value || 0);
      const useAmount = !amountField.hidden && Number.isFinite(rawAmount) && rawAmount > 0;
      onConfirm({
        type: currentType,
        itemName: name,
        amount: useAmount ? rawAmount : null,
        unit: useAmount ? unitOf(currentType) : '',
        raw: parse.raw,
      });
    });
    actions.appendChild(ok);

    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'btn btn--soft btn--block';
    again.id = 'voice-again-btn';
    again.textContent = '🔁 再說一次';
    again.addEventListener('click', () => { start(); });
    actions.appendChild(again);

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn btn--ghost btn--block';
    cancel.id = 'voice-cancel-btn';
    cancel.textContent = '✕ 取消';
    cancel.addEventListener('click', () => { renderIdle(); });
    actions.appendChild(cancel);

    card.appendChild(actions);
    root.appendChild(card);
  }

  /* ---------------- 收音流程 ---------------- */
  function handleText(text) {
    Promise.resolve(getFriends())
      .then((friends) => {
        if (destroyed) return;
        renderConfirm(parseVoiceText(text, { friends }));
      })
      .catch(() => {
        if (destroyed) return;
        renderConfirm(parseVoiceText(text, { friends: [] }));
      });
  }

  function start() {
    if (destroyed) return;
    if (!isVoiceSupported()) {
      renderUnsupported();
      return;
    }
    renderListening();
    session = createSlowVoiceSession({
      onPartial: (text) => {
        const p = document.getElementById('voice-preview');
        if (p) p.textContent = text ? `聽到：${text}` : '';
      },
      onFinal: (text) => {
        session = null;
        handleText(text);
      },
      onError: (message) => {
        session = null;
        renderError(message);
      },
      onUnsupported: () => {
        session = null;
        renderUnsupported();
      },
    });
    session.start();
  }

  function stopListening() {
    if (session) {
      const s = session;
      session = null;
      s.stop();
    }
  }

  function reset() {
    if (session) {
      session.destroy();
      session = null;
    }
    if (!destroyed) renderIdle();
  }

  function destroy() {
    destroyed = true;
    if (session) {
      session.destroy();
      session = null;
    }
    clear();
  }

  // 初始狀態
  if (isVoiceSupported()) renderIdle();
  else renderUnsupported();

  return {
    destroy,
    reset,
    getState: () => state,
  };
}
