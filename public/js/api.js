/* 樂活在地通｜前端 API 模組（雙模即時同步引擎）
 * - Node.js 伺服器模式：REST API + /api/events SSE 即時同步
 * - GitHub Pages／純靜態模式：BroadcastChannel + localStorage 跨視窗即時同步
 * - 兩種模式共用同一組 API 介面，前端完全不需要判斷自己跑在哪裡
 */
(function attachLohasApi(global) {
  'use strict';

  const BASE = '';
  const STATE_KEY = 'lohas-state-v2';
  const QUEUE_KEY = 'lohas-pending-actions-v2';
  const FONT_KEY = 'lohas-font-v2';
  const SHARED_KEY = 'lohas_shared_state';
  const CHANNEL_NAME = 'lohas_kinmen_sync';
  const CURRENT_ELDER = { name: '林阿公', group: '長青A班' };
  const SHUTTLE_KEYS = ['hospital', 'market'];
  const QUIZ_ANSWERS = {
    'quiz-greeting': 0,
    'quiz-store': 1,
    'quiz-banquet': 2
  };

  /* 內建預設資料：靜態環境若抓不到 data/seed.json 也能直接運作。 */
  const DEFAULT_SEED = {
    version: 2,
    revision: 1,
    currentElder: CURRENT_ELDER,
    groups: {
      '全體長輩': ['林阿公', '陳阿嬤', '王奶奶', '李阿伯'],
      '長青A班': ['林阿公', '陳阿嬤'],
      '長青B班': ['王奶奶', '李阿伯']
    },
    reminders: [
      {
        id: 'reminder-medicine',
        content: '吃降血壓藥',
        note: '配一杯溫開水，飯後服用。',
        time: '14:00',
        group: '長青A班',
        type: 'pill',
        speech: '阿公阿嬤，佳儒提醒您，下午兩點記得吃高血壓的藥喔！',
        doneBy: ['陳阿嬤'],
        createdAt: '今天'
      },
      {
        id: 'reminder-clinic',
        content: '到社區活動中心量血壓',
        note: '活動中心有志工幫您量血壓，還會送一杯溫茶。',
        time: '16:00',
        group: '全體長輩',
        type: 'clinic',
        speech: '阿公阿嬤，下午四點，請到社區活動中心量血壓，志工會在那裡等您喔！',
        doneBy: [],
        createdAt: '今天'
      }
    ],
    photos: [],
    steps: 4200,
    goal: 5000,
    coins: 8,
    coinBuffer: 0,
    goalBonusClaimed: false,
    rewards: [
      {
        id: 'pharmacy',
        cost: 10,
        title: '在地藥局保健品折價券',
        description: '保健食品現折 50 元，照顧身體更輕鬆。',
        location: '幸福藥局（中山路 12 號）',
        expiry: '2026/12/31',
        icon: 'pill',
        redeemed: false,
        voucherCode: null
      },
      {
        id: 'egg',
        cost: 20,
        title: '社區關懷據點免費茶葉蛋',
        description: '運動完補充體力，一顆熱騰騰的茶葉蛋。',
        location: '幸福里社區活動中心',
        expiry: '每週一至週五 09:00–16:00',
        icon: 'egg',
        redeemed: false,
        voucherCode: null
      },
      {
        id: 'bag',
        cost: 50,
        title: '里長辦公室領取環保袋',
        description: '實用又環保，陪您一起愛護幸福里。',
        location: '幸福里里長辦公室',
        expiry: '2026/12/31',
        icon: 'shopping-bag',
        redeemed: false,
        voucherCode: null
      }
    ],
    mealMembers: ['陳阿嬤', '王奶奶', '李阿伯', '張阿公', '劉阿嬤', '黃阿伯'],
    mealCount: 6,
    mealSignedUp: false,
    sosAlerts: [],
    messages: [
      {
        id: 'm1',
        sender: 'admin',
        senderName: '佳儒管理員',
        targetElder: '林阿公',
        text: '林阿公早安！今天古寧頭風比較大，出門散步記得多穿件外套喔！',
        time: '08:30',
        read: true
      },
      {
        id: 'm2',
        sender: 'elder',
        senderName: '林阿公',
        targetElder: '林阿公',
        text: '好喔謝謝佳儒，我等等去活動中心找老友泡茶！',
        time: '08:35',
        read: true
      }
    ],
    notices: [
      {
        id: 'medical',
        icon: 'stethoscope',
        category: '健康服務',
        title: '行動醫療車明天到廟口',
        meta: '里長辦公室 · 今天發布',
        body: '明天早上 9:00，福安宮廟口有免費量血壓、血糖與醫師諮詢。請記得帶健保卡，慢慢來就好。',
        speech: '里長伯廣播：明天早上九點，行動醫療車會到福安宮廟口，免費幫大家量血壓、血糖，還有醫師諮詢。請記得帶健保卡喔！'
      },
      {
        id: 'meal',
        icon: 'utensils',
        category: '社區共餐',
        title: '週五社區共餐，歡迎作伙來',
        meta: '社區關懷據點 · 今天發布',
        body: '每週五中午 11:30 在活動中心共餐，這週菜單有滷肉飯、排骨湯與時令青菜。一起吃飯，卡熱鬧。',
        speech: '里長伯廣播：每週五中午十一點半，在社區活動中心有共餐。這週有滷肉飯、排骨湯和青菜，歡迎阿公阿嬤作伙來報名。'
      },
      {
        id: 'fraud',
        icon: 'shield-check',
        category: '防詐提醒',
        title: '接到陌生電話，先掛斷再查證',
        meta: '幸福里派出所 · 今天發布',
        body: '如果有人自稱檢察官或警察，要您匯款、交出存摺，請先掛斷電話，再打 165 反詐騙專線查證。',
        speech: '里長伯提醒大家：接到陌生電話，說您涉案要匯款，都是詐騙。請先掛斷，再打一六五反詐騙專線查證，保護自己的退休金。'
      }
    ],
    gatherings: [
      {
        id: 'tea-chen',
        host: '陳阿嬤',
        activity: '下午3點廟口泡茶聊天',
        time: '下午 3:00',
        place: '福安宮廟口',
        note: '帶杯子和板凳，慢慢聊。',
        members: ['陳阿嬤', '王奶奶']
      },
      {
        id: 'tea-li',
        host: '李阿伯',
        activity: '傍晚5點國中操場散步',
        time: '傍晚 5:00',
        place: '幸福國中操場',
        note: '一圈一圈走，邊走邊開講。',
        members: ['李阿伯', '陳阿嬤', '王奶奶']
      }
    ],
    shuttles: {
      hospital: { eta: 5, members: ['陳阿嬤', '王奶奶', '李阿伯'], booked: false },
      market: { eta: 14, members: ['陳阿嬤', '張阿公'], booked: false }
    },
    quiz: { index: 0, solved: [], lastChoice: null },
    medBag: { selected: 0 }
  };

  let syncCallback = null;
  let eventSource = null;
  let pollTimer = null;
  let reconnectTimer = null;
  let flushing = false;
  let stopped = true;

  let channel = null;
  let storageBound = false;
  let backendAvailable = null; // null = 尚未偵測，true = 有 Node 後端，false = 純靜態模式
  let localState = null;
  let seedPromise = null;
  let lastPolledRevision = 0;
  const CLIENT_ID = `lohas-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  function safeParse(value, fallback) {
    try {
      return JSON.parse(value);
    } catch (error) {
      return fallback;
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function nowClock() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  function makeLocalId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function normalizeState(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const base = clone(DEFAULT_SEED);
    const state = { ...base, ...source };

    state.version = 2;
    state.revision = Math.max(1, Number(source.revision) || Number(base.revision) || 1);
    state.reminders = Array.isArray(source.reminders) ? source.reminders : base.reminders;
    state.photos = Array.isArray(source.photos) ? source.photos : base.photos;
    state.rewards = Array.isArray(source.rewards) ? source.rewards : base.rewards;
    state.notices = Array.isArray(source.notices) ? source.notices : base.notices;
    state.gatherings = Array.isArray(source.gatherings) ? source.gatherings : base.gatherings;
    state.mealMembers = Array.isArray(source.mealMembers) ? source.mealMembers : base.mealMembers;
    state.messages = Array.isArray(source.messages) ? source.messages : base.messages;
    state.sosAlerts = Array.isArray(source.sosAlerts) ? source.sosAlerts : [];
    state.steps = Math.max(0, Number(source.steps) || 0);
    state.goal = Math.max(1, Number(source.goal) || 5000);
    state.coins = Math.max(0, Number(source.coins) || 0);
    state.coinBuffer = Math.max(0, Number(source.coinBuffer) || 0);
    state.goalBonusClaimed = Boolean(source.goalBonusClaimed);
    state.mealCount = Math.max(0, Number(source.mealCount) || state.mealMembers.length || 0);
    state.mealSignedUp = Boolean(source.mealSignedUp);
    state.currentElder = source.currentElder || base.currentElder;
    state.groups = source.groups && typeof source.groups === 'object' ? source.groups : base.groups;

    state.gatherings = state.gatherings.map((group) => ({
      ...group,
      members: Array.isArray(group && group.members) ? group.members : []
    }));

    const incomingShuttles = source.shuttles && typeof source.shuttles === 'object' ? source.shuttles : {};
    state.shuttles = {};
    for (const key of SHUTTLE_KEYS) {
      const incoming = incomingShuttles[key] || {};
      const fallback = base.shuttles[key] || {};
      const members = Array.isArray(incoming.members)
        ? incoming.members
        : Array.isArray(fallback.members) ? fallback.members : [];
      state.shuttles[key] = {
        eta: Math.max(1, Number(incoming.eta) || Number(fallback.eta) || 5),
        members,
        booked: incoming.booked !== undefined
          ? Boolean(incoming.booked)
          : members.includes(CURRENT_ELDER.name)
      };
    }

    state.quiz = {
      index: Number.isInteger(source.quiz && source.quiz.index) ? source.quiz.index : 0,
      solved: Array.isArray(source.quiz && source.quiz.solved) ? source.quiz.solved : [],
      lastChoice: source.quiz && Number.isInteger(source.quiz.lastChoice) ? source.quiz.lastChoice : null
    };
    state.medBag = {
      selected: Number.isInteger(source.medBag && source.medBag.selected) ? source.medBag.selected : 0
    };

    state.helpRequest = source.helpRequest !== undefined
      ? source.helpRequest
      : (state.sosAlerts.find((alert) => alert && alert.status === 'pending') || null);

    return state;
  }

  /* ---------- localStorage ---------- */

  function readCachedState() {
    try {
      const raw = global.localStorage.getItem(STATE_KEY);
      return raw ? safeParse(raw, null) : null;
    } catch (error) {
      return null;
    }
  }

  function readSharedState() {
    try {
      const raw = global.localStorage.getItem(SHARED_KEY);
      return raw ? safeParse(raw, null) : null;
    } catch (error) {
      return null;
    }
  }

  function cacheState(state) {
    if (!state || typeof state !== 'object') return;
    try {
      global.localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch (error) {
      // 照片較大時可能超過 localStorage 配額；仍以記憶體中的狀態運作。
    }
  }

  function writeSharedState(state) {
    try {
      global.localStorage.setItem(SHARED_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn('本機共享狀態寫入失敗（可能超過瀏覽器容量）：', error);
    }
  }

  function getCachedState() {
    const cached = readCachedState();
    const shared = readSharedState();
    if (!cached) return shared;
    if (!shared) return cached;
    return (Number(shared.revision) || 0) >= (Number(cached.revision) || 0) ? shared : cached;
  }

  function readQueue() {
    try {
      const raw = global.localStorage.getItem(QUEUE_KEY);
      const queue = raw ? safeParse(raw, []) : [];
      return Array.isArray(queue) ? queue : [];
    } catch (error) {
      return [];
    }
  }

  function writeQueue(queue) {
    try {
      global.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    } catch (error) {
      // 忽略儲存失敗。
    }
  }

  function enqueue(action) {
    const queue = readQueue();
    queue.push({ ...action, queuedAt: Date.now() });
    writeQueue(queue);
  }

  function setFont(font) {
    const safeFont = font === 'xlarge' ? 'xlarge' : 'large';
    try {
      global.localStorage.setItem(FONT_KEY, safeFont);
    } catch (error) {
      // 忽略儲存失敗。
    }
    return safeFont;
  }

  function getFont() {
    try {
      return global.localStorage.getItem(FONT_KEY) === 'xlarge' ? 'xlarge' : 'large';
    } catch (error) {
      return 'large';
    }
  }

  /* ---------- 事件回呼 ---------- */

  function emit(state, meta) {
    if (state && typeof state === 'object') {
      lastPolledRevision = Math.max(lastPolledRevision, Number(state.revision) || 0);
    }
    if (typeof syncCallback === 'function') {
      try {
        syncCallback(state, meta || {});
      } catch (error) {
        console.error('同步回呼發生錯誤：', error);
      }
    }
    try {
      global.dispatchEvent(new CustomEvent('lohas:state', { detail: { state, meta: meta || {} } }));
    } catch (error) {
      // 舊瀏覽器沒有 CustomEvent 時不影響主要流程。
    }
  }

  function emitConnection(online, meta) {
    try {
      global.dispatchEvent(new CustomEvent('lohas:connection', {
        detail: { online, ...(meta || {}) }
      }));
    } catch (error) {
      // 忽略。
    }
  }

  /* ---------- REST 呼叫 ---------- */

  async function request(path, options = {}) {
    const method = options.method || 'GET';
    const headers = { 'Accept': 'application/json', ...(options.headers || {}) };
    let body;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeout = global.setTimeout(() => {
      if (controller) controller.abort();
    }, options.timeout || 12000);

    try {
      const response = await fetch(`${BASE}${path}`, {
        method,
        headers,
        body,
        cache: 'no-store',
        signal: controller ? controller.signal : undefined
      });
      const text = await response.text();
      const payload = text ? safeParse(text, null) : null;
      if (!response.ok) {
        const error = new Error((payload && payload.error) || `請求失敗（${response.status}）`);
        error.status = response.status;
        error.payload = payload;
        throw error;
      }
      if (!payload || typeof payload !== 'object') {
        const error = new Error('後端回應格式不是 JSON，研判為純靜態環境。');
        error.status = 404;
        throw error;
      }
      return payload;
    } finally {
      global.clearTimeout(timeout);
    }
  }

  /* ---------- 純靜態模式：seed 初始化 ---------- */

  async function loadSeed() {
    const candidates = [
      '../data/seed.json',
      './data/seed.json',
      'data/seed.json',
      '../public/data/seed.json',
      '/data/seed.json'
    ];
    for (const candidate of candidates) {
      try {
        const response = await fetch(candidate, { cache: 'no-store' });
        if (!response.ok) continue;
        const text = await response.text();
        const data = safeParse(text, null);
        if (data && typeof data === 'object' && Array.isArray(data.reminders)) return data;
      } catch (error) {
        // 換下一個路徑。
      }
    }
    return clone(DEFAULT_SEED);
  }

  async function ensureLocalState() {
    if (localState) return localState;
    const shared = readSharedState();
    if (shared && typeof shared === 'object') {
      localState = normalizeState(shared);
      cacheState(localState);
      return localState;
    }
    if (!seedPromise) seedPromise = loadSeed();
    const seed = await seedPromise;
    localState = normalizeState(seed);
    writeSharedState(localState);
    cacheState(localState);
    return localState;
  }

  async function getLocalState() {
    const shared = readSharedState();
    if (shared && typeof shared === 'object') {
      const incoming = normalizeState(shared);
      if (!localState || (Number(incoming.revision) || 0) >= (Number(localState.revision) || 0)) {
        localState = incoming;
      }
    }
    if (!localState) await ensureLocalState();
    cacheState(localState);
    emitConnection(true, { source: 'local', mode: 'local' });
    return localState;
  }

  /**
   * 純靜態模式寫入：更新 localStorage、revision + 1，並透過 BroadcastChannel 廣播。
   */
  function publishLocal(updater, meta) {
    const base = normalizeState(readSharedState() || localState || DEFAULT_SEED);
    let next = base;
    if (typeof updater === 'function') {
      try {
        const updated = updater(clone(base));
        if (updated && typeof updated === 'object') next = updated;
      } catch (error) {
        console.warn('本機樂觀更新失敗：', error);
      }
    }
    next = normalizeState(next);
    next.revision = Math.max(Number(base.revision) || 1, Number(localState && localState.revision) || 0) + 1;
    next.updatedAt = new Date().toISOString();
    localState = next;
    writeSharedState(next);
    cacheState(next);

    if (channel) {
      try {
        channel.postMessage({ type: 'state', state: next, sender: CLIENT_ID });
      } catch (error) {
        // BroadcastChannel 失敗時，storage 事件仍會接手同步。
      }
    }

    emit(next, { source: 'local', local: true, ...(meta || {}) });
    emitConnection(true, { source: 'local', mode: 'local' });
    return next;
  }

  /* ---------- 跨視窗即時同步 ---------- */

  function applyIncomingState(raw, source) {
    if (backendAvailable === true) return; // 有伺服器時以 SSE 為準
    const incoming = normalizeState(raw);
    const currentRevision = Number(localState && localState.revision) || 0;
    if ((Number(incoming.revision) || 0) <= currentRevision) return;
    backendAvailable = false;
    localState = incoming;
    cacheState(incoming);
    emit(incoming, { source, local: true });
    emitConnection(true, { source, mode: 'local' });
  }

  function setupLocalSync() {
    if (!storageBound) {
      storageBound = true;
      global.addEventListener('storage', (event) => {
        if (event.key !== SHARED_KEY || !event.newValue) return;
        const state = safeParse(event.newValue, null);
        if (state && typeof state === 'object') applyIncomingState(state, 'storage');
      });
    }

    if (channel || !('BroadcastChannel' in global)) return;
    try {
      channel = new global.BroadcastChannel(CHANNEL_NAME);
      channel.addEventListener('message', (event) => {
        const payload = event.data;
        if (!payload || typeof payload !== 'object') return;
        if (payload.sender && payload.sender === CLIENT_ID) return;
        const state = payload.state || payload;
        if (state && typeof state === 'object') applyIncomingState(state, 'broadcast');
      });
    } catch (error) {
      channel = null;
    }
  }

  async function detectBackend() {
    if (backendAvailable !== null) return backendAvailable;
    try {
      const state = await request('/api/state', { timeout: 4500 });
      if (state && typeof state === 'object' && Number(state.revision)) {
        backendAvailable = true;
        cacheState(state);
        localState = null;
        return true;
      }
    } catch (error) {
      // 沒有後端，切換為本機同步模式。
    }
    backendAvailable = false;
    return false;
  }

  /* ---------- 狀態讀取 ---------- */

  async function getState() {
    if (backendAvailable === false) {
      return getLocalState();
    }

    try {
      const state = await request('/api/state', { timeout: backendAvailable === true ? 9000 : 4500 });
      if (state && typeof state === 'object' && Number(state.revision)) {
        backendAvailable = true;
        cacheState(state);
        emitConnection(true, { source: 'state', mode: 'server' });
        return state;
      }
      throw new Error('後端沒有回傳有效狀態。');
    } catch (error) {
      if (backendAvailable === true) {
        const cached = getCachedState();
        emitConnection(false, { source: 'cache', mode: 'server', error: error.message });
        return cached ? { ...cached, __offline: true } : null;
      }
      backendAvailable = false;
      return getLocalState();
    }
  }

  /* ---------- 寫入 ---------- */

  /**
   * 寫入 API。
   * - 有 Node 後端：走 REST，失敗時保留原本的離線佇列行為。
   * - 純靜態環境：直接更新 localStorage 共享狀態並廣播給另一個視窗。
   */
  async function mutate(path, body, localUpdater) {
    if (backendAvailable === false) {
      const state = publishLocal(localUpdater, { path });
      return { ok: true, state, local: true, __offline: true, __local: true };
    }

    try {
      const result = await request(path, { method: 'POST', body, timeout: 9000 });
      backendAvailable = true;
      if (result && result.state) {
        cacheState(result.state);
        emit(result.state, { source: 'mutation', mode: 'server' });
      }
      emitConnection(true, { source: 'mutation', mode: 'server' });
      return { ...(result || {}), __offline: false };
    } catch (error) {
      const networkLike = !error.status || error.status >= 500 || error.status === 404;
      if (!networkLike) throw error;

      if (backendAvailable === true) {
        // 伺服器暫時斷線：保留排隊補送與樂觀更新。
        enqueue({ path, body });
        let cached = getCachedState();
        if (cached && typeof localUpdater === 'function') {
          try {
            const updated = localUpdater(clone(cached));
            if (updated) {
              cached = updated;
              cacheState(updated);
              emit(updated, { source: 'offline', queued: true });
            }
          } catch (updateError) {
            console.warn('離線樂觀更新失敗：', updateError);
          }
        }
        emitConnection(false, { source: 'queue', error: error.message });
        return {
          ok: true,
          queued: true,
          offline: true,
          error: error.message,
          state: cached
        };
      }

      // 第一次就找不到後端 → 直接切換成本機即時同步模式。
      backendAvailable = false;
      const state = publishLocal(localUpdater, { path });
      return { ok: true, state, local: true, __offline: true, __local: true };
    }
  }

  async function flushQueue() {
    if (flushing || !global.navigator.onLine) return;
    if (backendAvailable === false) {
      writeQueue([]);
      return;
    }
    const queue = readQueue();
    if (queue.length === 0) return;

    flushing = true;
    const remaining = [];
    for (const action of queue) {
      try {
        const result = await request(action.path, { method: 'POST', body: action.body });
        if (result && result.state) cacheState(result.state);
      } catch (error) {
        remaining.push(action);
      }
    }
    writeQueue(remaining);
    flushing = false;

    if (remaining.length === 0) {
      const state = await getState();
      if (state) emit(state, { source: 'queue-flushed' });
    } else {
      emitConnection(false, { source: 'queue', pending: remaining.length });
    }
  }

  /* ---------- SSE / 輪詢 ---------- */

  function stopPolling() {
    if (pollTimer) {
      global.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function pollOnce() {
    if (backendAvailable !== false && global.navigator.onLine) await flushQueue();
    const state = await getState();
    if (!state) return;
    const revision = Number(state.revision) || 0;
    // revision 沒變就不重繪，避免每 3 秒打斷長輩閱讀或聊天捲動位置。
    if (revision && revision <= lastPolledRevision) return;
    lastPolledRevision = revision;
    emit(state, { source: backendAvailable === false ? 'local-poll' : 'poll', offline: Boolean(state.__offline) });
  }

  function startPolling() {
    if (pollTimer) return;
    pollOnce();
    pollTimer = global.setInterval(pollOnce, 3000);
  }

  function closeEvents() {
    if (eventSource) {
      try {
        eventSource.close();
      } catch (error) {
        // 忽略。
      }
      eventSource = null;
    }
  }

  function scheduleReconnect() {
    if (reconnectTimer || stopped) return;
    reconnectTimer = global.setTimeout(() => {
      reconnectTimer = null;
      if (!stopped && backendAvailable !== false) connectEvents();
    }, 10000);
  }

  function connectEvents() {
    closeEvents();
    if (stopped || backendAvailable === false) return;

    if (!('EventSource' in global)) {
      startPolling();
      return;
    }

    try {
      eventSource = new global.EventSource(`${BASE}/api/events`);
      eventSource.addEventListener('state', (event) => {
        const payload = safeParse(event.data, null);
        if (!payload) return;
        const state = payload.state || payload;
        if (!state || typeof state !== 'object') return;
        backendAvailable = true;
        cacheState(state);
        stopPolling();
        emit(state, { source: 'sse', mode: 'server' });
        emitConnection(true, { source: 'sse', mode: 'server' });
      });
      eventSource.addEventListener('open', () => {
        backendAvailable = true;
        stopPolling();
        emitConnection(true, { source: 'sse', mode: 'server' });
        flushQueue();
      });
      eventSource.addEventListener('error', () => {
        closeEvents();
        startPolling();
        emitConnection(false, { source: 'sse', mode: 'server' });
        scheduleReconnect();
      });
    } catch (error) {
      startPolling();
      scheduleReconnect();
    }
  }

  async function startSync(callback) {
    syncCallback = callback;
    stopped = false;
    setupLocalSync();

    const hasBackend = await detectBackend();
    if (stopped) return;

    if (hasBackend) {
      connectEvents();
      startPolling();
    } else {
      const state = await getLocalState();
      if (stopped || !state) return;
      emit(state, { source: 'local-init', local: true });
      startPolling(); // 作為 BroadcastChannel 之外的安全網（每 3 秒比對 revision）
    }

    global.addEventListener('online', () => {
      emitConnection(true, { source: 'browser' });
      flushQueue();
      if (backendAvailable !== false) connectEvents();
    });
    global.addEventListener('offline', () => {
      emitConnection(false, { source: 'browser' });
      startPolling();
    });
    global.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        pollOnce();
        flushQueue();
        if (!eventSource && backendAvailable !== false) connectEvents();
      }
    });
  }

  function stopSync() {
    stopped = true;
    syncCallback = null;
    closeEvents();
    stopPolling();
    if (reconnectTimer) {
      global.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  /* ---------- 本機樂觀更新小工具 ---------- */

  function localAddSteps(state, amount) {
    state.steps = (Number(state.steps) || 0) + amount;
    state.coinBuffer = (Number(state.coinBuffer) || 0) + amount;
    let earnedCoins = 0;
    while (state.coinBuffer >= 500) {
      state.coinBuffer -= 500;
      state.coins = (Number(state.coins) || 0) + 2;
      earnedCoins += 2;
    }
    let goalBonus = 0;
    if (!state.goalBonusClaimed && state.steps >= state.goal) {
      state.goalBonusClaimed = true;
      state.coins = (Number(state.coins) || 0) + 20;
      goalBonus = 20;
    }
    return { earnedCoins, goalBonus };
  }

  function sortMessages(state) {
    if (!Array.isArray(state.messages)) state.messages = [];
    state.messages.sort((a, b) => {
      const timeA = String((a && (a.createdAtISO || a.time)) || '');
      const timeB = String((b && (b.createdAtISO || b.time)) || '');
      return timeA.localeCompare(timeB);
    });
    return state;
  }

  /* ---------- 對外 API ---------- */

  const API = {
    getState,
    getCachedState,
    cacheState,
    getFont,
    setFont,
    startSync,
    stopSync,
    flushQueue,

    /* 方便頁面顯示目前模式 */
    getMode() {
      if (backendAvailable === true) return 'server';
      if (backendAvailable === false) return 'local';
      return 'detecting';
    },

    createReminder(data) {
      return mutate('/api/reminders', data, (state) => {
        const content = String(data.content || '').trim();
        state.reminders.unshift({
          id: `local-reminder-${Date.now()}`,
          content,
          note: `佳儒提醒：${content}。有需要可以找社區志工幫忙。`,
          time: data.time || '14:00',
          group: data.group || '長青A班',
          type: data.type || 'other',
          speech: `阿公阿嬤，佳儒提醒您，${content}。`,
          doneBy: [],
          createdAt: '剛剛'
        });
        return state;
      });
    },

    completeReminder(reminderId, elderName) {
      return mutate(`/api/reminders/${encodeURIComponent(reminderId)}/complete`, {
        elderName: elderName || CURRENT_ELDER.name
      }, (state) => {
        const reminder = state.reminders.find((item) => item.id === reminderId);
        if (reminder) {
          reminder.doneBy = Array.isArray(reminder.doneBy) ? reminder.doneBy : [];
          if (!reminder.doneBy.includes(elderName || CURRENT_ELDER.name)) {
            reminder.doneBy.push(elderName || CURRENT_ELDER.name);
          }
        }
        return state;
      });
    },

    triggerSos(data) {
      return mutate('/api/sos', data || {}, (state) => {
        const alert = {
          id: `local-sos-${Date.now()}`,
          elderName: (data && data.elderName) || CURRENT_ELDER.name,
          location: (data && data.location) || '幸福里福安宮前',
          createdAt: '剛剛',
          createdAtISO: new Date().toISOString(),
          status: 'pending',
          resolvedAt: null
        };
        state.sosAlerts = Array.isArray(state.sosAlerts) ? state.sosAlerts : [];
        state.sosAlerts.unshift(alert);
        state.helpRequest = alert;
        return state;
      });
    },

    resolveSos(id) {
      return mutate('/api/sos/resolve', id ? { id } : {}, (state) => {
        const alert = id
          ? (state.sosAlerts || []).find((item) => item.id === id)
          : (state.sosAlerts || []).find((item) => item.status === 'pending');
        if (alert) {
          alert.status = 'resolved';
          alert.resolvedAt = '剛剛';
          alert.resolvedAtISO = new Date().toISOString();
        }
        state.helpRequest = null;
        return state;
      });
    },

    createPhoto(data) {
      return mutate('/api/photos', data, (state) => {
        state.photos.unshift({
          id: `local-photo-${Date.now()}`,
          author: data.author || CURRENT_ELDER.name,
          title: data.title || '平安喜樂',
          image: data.image,
          likes: 0,
          liked: false,
          hasVoice: false,
          voiceText: '',
          time: '剛剛'
        });
        return state;
      });
    },

    likePhoto(photoId) {
      return mutate(`/api/photos/${encodeURIComponent(photoId)}/like`, {}, (state) => {
        const photo = state.photos.find((item) => item.id === photoId);
        if (photo) {
          photo.liked = !photo.liked;
          photo.likes = Math.max(0, (Number(photo.likes) || 0) + (photo.liked ? 1 : -1));
        }
        return state;
      });
    },

    savePhotoVoice(photoId, voiceText) {
      return mutate(`/api/photos/${encodeURIComponent(photoId)}/voice`, { voiceText }, (state) => {
        const photo = state.photos.find((item) => item.id === photoId);
        if (photo) {
          photo.hasVoice = true;
          photo.voiceText = voiceText;
        }
        return state;
      });
    },

    async addSteps(amount) {
      let localExtra = { earnedCoins: 0, goalBonus: 0 };
      const result = await mutate('/api/health/steps', { amount }, (state) => {
        localExtra = localAddSteps(state, Math.max(0, Number(amount) || 0));
        return state;
      });
      if (result.__offline) {
        result.earnedCoins = localExtra.earnedCoins;
        result.goalBonus = localExtra.goalBonus;
      }
      return result;
    },

    redeemReward(rewardId) {
      return mutate('/api/health/redeem', { rewardId }, (state) => {
        const reward = state.rewards.find((item) => item.id === rewardId);
        if (!reward || reward.redeemed || state.coins < reward.cost) return state;
        state.coins -= reward.cost;
        reward.redeemed = true;
        reward.voucherCode = `LOHAS-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        return state;
      });
    },

    async answerQuiz(questionId, optionIndex) {
      const answer = QUIZ_ANSWERS[questionId];
      let localExtra = { correct: optionIndex === answer, awarded: 0 };
      const result = await mutate('/api/health/quiz', { questionId, optionIndex }, (state) => {
        state.quiz = state.quiz || { index: 0, solved: [], lastChoice: null };
        state.quiz.lastChoice = optionIndex;
        if (optionIndex === answer && !state.quiz.solved.includes(questionId)) {
          state.quiz.solved.push(questionId);
          state.coins = (Number(state.coins) || 0) + 10;
          localExtra.awarded = 10;
        }
        return state;
      });
      if (result.__offline) {
        result.correct = localExtra.correct;
        result.awarded = localExtra.awarded;
      }
      return result;
    },

    nextQuiz(index) {
      return mutate('/api/health/quiz', { action: 'next', index }, (state) => {
        state.quiz = state.quiz || { index: 0, solved: [], lastChoice: null };
        state.quiz.index = Number.isInteger(index) ? index : ((state.quiz.index + 1) % 3);
        state.quiz.lastChoice = null;
        return state;
      });
    },

    signUpMeal(elderName) {
      return mutate('/api/community/meal', { elderName: elderName || CURRENT_ELDER.name }, (state) => {
        const name = elderName || CURRENT_ELDER.name;
        state.mealMembers = Array.isArray(state.mealMembers) ? state.mealMembers : [];
        if (!state.mealMembers.includes(name)) state.mealMembers.push(name);
        state.mealCount = state.mealMembers.length;
        state.mealSignedUp = true;
        const mealNotice = (state.notices || []).find((notice) => notice.id === 'meal');
        if (mealNotice) mealNotice.mealCount = state.mealCount;
        return state;
      });
    },

    joinGathering(gatheringId, elderName) {
      return mutate('/api/community/gathering', {
        gatheringId,
        elderName: elderName || CURRENT_ELDER.name
      }, (state) => {
        const group = (state.gatherings || state.teaGroups || []).find((item) => item.id === gatheringId);
        if (group) {
          group.members = Array.isArray(group.members) ? group.members : [];
          const name = elderName || CURRENT_ELDER.name;
          if (!group.members.includes(name)) group.members.push(name);
        }
        state.teaGroups = state.gatherings;
        return state;
      });
    },

    toggleShuttle(key, elderName) {
      return mutate('/api/community/shuttle', { key, elderName: elderName || CURRENT_ELDER.name }, (state) => {
        const shuttle = state.shuttles && state.shuttles[key];
        if (!shuttle) return state;
        const name = elderName || CURRENT_ELDER.name;
        shuttle.members = Array.isArray(shuttle.members) ? shuttle.members : [];
        const index = shuttle.members.indexOf(name);
        if (index >= 0) shuttle.members.splice(index, 1);
        else shuttle.members.push(name);
        shuttle.booked = shuttle.members.includes(name);
        return state;
      });
    },

    createNotice(data) {
      return mutate('/api/notices', data, (state) => {
        state.notices.unshift({
          id: `local-notice-${Date.now()}`,
          icon: data.icon || 'megaphone',
          category: data.category || '社區消息',
          title: data.title,
          meta: data.meta || '佳儒 · 剛剛發布',
          body: data.body,
          speech: data.speech || `里長伯廣播：${data.title}。${data.body}`
        });
        return state;
      });
    },

    /* ---------- 即時雙向通訊 ---------- */

    sendMessage(data) {
      const payload = data || {};
      const sender = payload.sender === 'admin' ? 'admin' : 'elder';
      return mutate('/api/messages', {
        sender,
        senderName: payload.senderName || (sender === 'admin' ? '佳儒管理員' : CURRENT_ELDER.name),
        targetElder: payload.targetElder || CURRENT_ELDER.name,
        text: payload.text
      }, (state) => {
        const text = String(payload.text || '').trim().replace(/\s+/g, ' ');
        if (!text) return state;
        state.messages = Array.isArray(state.messages) ? state.messages : [];
        state.messages.push({
          id: makeLocalId('msg'),
          sender,
          senderName: payload.senderName || (sender === 'admin' ? '佳儒管理員' : CURRENT_ELDER.name),
          targetElder: payload.targetElder || CURRENT_ELDER.name,
          text: text.slice(0, 300),
          time: nowClock(),
          read: false,
          createdAtISO: new Date().toISOString()
        });
        return sortMessages(state);
      });
    },

    markMessagesRead(reader, targetElder) {
      const who = reader === 'admin' ? 'admin' : 'elder';
      return mutate('/api/messages/read', {
        reader: who,
        targetElder: targetElder || CURRENT_ELDER.name
      }, (state) => {
        (state.messages || []).forEach((message) => {
          if (!message || message.read) return;
          if (targetElder && message.targetElder !== targetElder) return;
          const fromOther = who === 'admin' ? message.sender === 'elder' : message.sender === 'admin';
          if (fromOther) message.read = true;
        });
        return state;
      });
    },

    async reset() {
      if (backendAvailable === false) {
        seedPromise = null;
        const seed = await loadSeed();
        const state = publishLocal(() => normalizeState(seed), { path: '/api/reset' });
        return { ok: true, state, local: true };
      }
      try {
        const result = await request('/api/reset', { method: 'POST', body: {} });
        if (result && result.state) {
          backendAvailable = true;
          cacheState(result.state);
          emit(result.state, { source: 'reset' });
        }
        return result;
      } catch (error) {
        backendAvailable = false;
        seedPromise = null;
        const seed = await loadSeed();
        const state = publishLocal(() => normalizeState(seed), { path: '/api/reset' });
        return { ok: true, state, local: true };
      }
    }
  };

  global.LohasAPI = API;
})(window);
