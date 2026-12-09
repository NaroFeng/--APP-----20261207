(function () {
  'use strict';

  const Core = window.LohasCore;
  const Keys = window.LohasStorageKeys;
  const sync = new window.LohasSync();

  const ROLE_META = {
    elder: { name: '林阿公', label: '長輩', short: '長輩', icon: '👵' },
    family: { name: '佳儒', label: '家人', short: '家人', icon: '👨‍👩‍👧' },
    chief: { name: '里長伯', label: '里長伯', short: '里長', icon: '📢' }
  };

  const GROUP_ICONS = ['💬', '🏠', '📢', '🌳', '🍵', '🎉', '🧺', '🌼'];

  const ICONS = {
    volume: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    play: '<path d="m7 4 12 8-12 8V4Z"/>',
    pill: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    mapPin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z"/>',
    sparkles: '<path d="m12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z"/><path d="M5 17l.9 2.1L8 20l-2.1.9L5 23l-.9-2.1L2 20l2.1-.9L5 17Z"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    droplet: '<path d="M12 2.7S5.5 9.6 5.5 14a6.5 6.5 0 0 0 13 0c0-4.4-6.5-11.3-6.5-11.3Z"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 1 0 4h-3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/><rect x="8" y="8" width="8" height="8" rx="2"/>'
  };

  const state = {
    role: 'elder',
    tab: 'chat',
    groupId: null,
    read: {},
    reminderTimer: null,
    scannerTimer: null,
    scanKind: 'amlodipine',
    recording: false,
    recordStart: 0,
    recordTimer: null,
    toastTimer: null,
    speechCleanup: null,
    currentSpeechBtn: null,
    user: null,
    token: null,
    demo: false,
    authTab: 'elder',
    familyMode: 'login',
    fontSaveTimer: null
  };

  const AUTH_TOKEN_KEY = 'lohas-auth-token';
  let S = null;
  let syncBound = false;

  const $ = function (selector, scope) {
    return (scope || document).querySelector(selector);
  };
  const $$ = function (selector, scope) {
    return Array.prototype.slice.call((scope || document).querySelectorAll(selector));
  };

  const desktopQuery = window.matchMedia('(min-width: 840px)');
  function isDesktop() {
    return desktopQuery.matches;
  }

  function roleActor() {
    if (state.user) {
      return { role: state.user.role, name: state.user.displayName };
    }
    return { role: state.role, name: ROLE_META[state.role].name };
  }

  function currentUserName() {
    return state.user ? state.user.displayName : ROLE_META[state.role].name;
  }

  function isOwnMessage(message) {
    if (message.senderId && state.user) return message.senderId === state.user.id;
    return message.sender === state.role;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function timeLabel(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function dayLabel(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    if (Core.todayKey(d) === Core.todayKey(now)) return '今天 ' + timeLabel(iso);
    return d.getMonth() + 1 + '/' + d.getDate() + ' ' + timeLabel(iso);
  }

  function durationLabel(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    return Math.floor(total / 60) + ':' + pad(total % 60);
  }

  function svgIcon(name, size) {
    const paths = ICONS[name] || ICONS.sparkles;
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' +
      (size ? ' width="' + size + '" height="' + size + '"' : '') +
      '>' + paths + '</svg>'
    );
  }

  function avatarHtml(role, custom) {
    if (custom && ['elder', 'family', 'chief'].indexOf(custom) < 0) {
      return '<span class="avatar-emoji" aria-hidden="true">' + escapeHtml(custom) + '</span>';
    }
    const palettes = {
      elder: { a: '#F9D79B', b: '#D97706', skin: '#F3CBA8', hair: '#E5E7EB', shirt: '#166534' },
      family: { a: '#A7E8D4', b: '#0D9488', skin: '#F6D3B4', hair: '#3B2A22', shirt: '#0F766E' },
      chief: { a: '#BFDBFE', b: '#2563EB', skin: '#EFC5A2', hair: '#4B5563', shirt: '#1E40AF' }
    };
    const p = palettes[role] || palettes.family;
    const gid = 'av-' + role;
    let extra = '';
    if (role === 'elder') {
      extra =
        '<path d="M18 33c0-10 6-17 14-17s14 7 14 17c-4-4-8-6-14-6s-10 2-14 6Z" fill="' + p.hair + '"/>' +
        '<circle cx="25.5" cy="33.5" r="4.2" fill="none" stroke="#4B5563" stroke-width="1.2"/>' +
        '<circle cx="38.5" cy="33.5" r="4.2" fill="none" stroke="#4B5563" stroke-width="1.2"/>' +
        '<path d="M29.7 33.5h4.6" stroke="#4B5563" stroke-width="1.2"/>' +
        '<path d="M27 42c3 2.2 7 2.2 10 0" fill="none" stroke="#9A3412" stroke-width="1.6" stroke-linecap="round"/>';
    } else if (role === 'family') {
      extra =
        '<path d="M17 38c0-13 6-21 15-21s15 8 15 21c-4-6-8-9-15-9s-11 3-15 9Z" fill="' + p.hair + '"/>' +
        '<path d="M23 31.5c1.3-1.6 3-2.2 4.7-1.8M36.3 29.7c1.7-.4 3.4.2 4.7 1.8" fill="none" stroke="#374151" stroke-width="1.2" stroke-linecap="round"/>' +
        '<path d="M27 41.5c3 2.4 7 2.4 10 0" fill="none" stroke="#B45309" stroke-width="1.6" stroke-linecap="round"/>';
    } else {
      extra =
        '<path d="M18 31c1.5-9 6.5-14 14-14s12.5 5 14 14" fill="' + p.hair + '"/>' +
        '<path d="M16 31h32" stroke="#1E3A8A" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M27 42c3 2.2 7 2.2 10 0" fill="none" stroke="#92400E" stroke-width="1.6" stroke-linecap="round"/>';
    }
    return (
      '<svg viewBox="0 0 64 64" class="avatar-svg" aria-hidden="true">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="' + p.a + '"/><stop offset="100%" stop-color="' + p.b + '"/>' +
      '</linearGradient></defs>' +
      '<rect width="64" height="64" rx="32" fill="url(#' + gid + ')"/>' +
      '<circle cx="32" cy="34" r="14.5" fill="' + p.skin + '"/>' +
      extra +
      '<path d="M14 64c1-10 8-16 18-16s17 6 18 16" fill="' + p.shirt + '"/>' +
      '<circle cx="25.5" cy="34" r="1.6" fill="#1F2937"/>' +
      '<circle cx="38.5" cy="34" r="1.6" fill="#1F2937"/>' +
      '</svg>'
    );
  }

  function roleAvatarSlot(slot, role, custom) {
    if (!slot) return;
    slot.innerHTML = avatarHtml(role, custom);
  }

  /* ---------------- 朗讀 ---------------- */

  function speakText(text, options) {
    const content = String(text || '').trim();
    if (!content) return;
    const opts = options || {};
    const dock = $('#speechDock');
    const label = $('#speechText');
    label.textContent = content;
    dock.hidden = false;
    if (state.currentSpeechBtn) {
      state.currentSpeechBtn.classList.remove('is-speaking');
      state.currentSpeechBtn = null;
    }
    if (opts.button) {
      opts.button.classList.add('is-speaking');
      state.currentSpeechBtn = opts.button;
    }
    const cleanup = function () {
      dock.hidden = true;
      if (opts.button) opts.button.classList.remove('is-speaking');
      if (state.currentSpeechBtn === opts.button) state.currentSpeechBtn = null;
      if (typeof opts.onEnd === 'function') opts.onEnd();
      state.speechCleanup = null;
    };
    state.speechCleanup = cleanup;
    if (!('speechSynthesis' in window)) {
      toast('這個瀏覽器不支援語音朗讀');
      window.setTimeout(cleanup, 1600);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(content);
      utter.lang = 'zh-TW';
      utter.rate = opts.rate || 0.9;
      utter.pitch = 1;
      utter.onend = cleanup;
      utter.onerror = cleanup;
      window.speechSynthesis.speak(utter);
    } catch (error) {
      cleanup();
    }
  }

  $('#stopSpeech').addEventListener('click', function () {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (state.speechCleanup) state.speechCleanup();
  });

  /* ---------------- 提示 / 彩帶 ---------------- */

  function toast(message, isError) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.toggle('is-error', Boolean(isError));
    el.hidden = false;
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      el.hidden = true;
    }, 2600);
  }

  function confetti() {
    const canvas = $('#confetti');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const colors = ['#15803D', '#C2410C', '#F59E0B', '#2563EB', '#DB2777', '#FEF08A'];
    const pieces = [];
    for (let i = 0; i < 120; i += 1) {
      pieces.push({
        x: Math.random() * window.innerWidth,
        y: -20 - Math.random() * window.innerHeight * 0.4,
        w: 6 + Math.random() * 9,
        h: 9 + Math.random() * 13,
        vx: -1.6 + Math.random() * 3.2,
        vy: 2.2 + Math.random() * 3.6,
        rot: Math.random() * Math.PI,
        vr: -0.16 + Math.random() * 0.32,
        color: colors[i % colors.length]
      });
    }
    const started = performance.now();
    function frame(now) {
      const elapsed = now - started;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      pieces.forEach(function (p) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.045;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (elapsed < 2600) window.requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
    window.requestAnimationFrame(frame);
  }

  /* ---------------- 狀態輔助 ---------------- */

  function currentGroup() {
    if (!S || !state.groupId) return null;
    return S.groups.find(function (g) {
      return g.id === state.groupId;
    }) || null;
  }

  function findMessage(messageId) {
    if (!S) return null;
    for (let i = 0; i < S.groups.length; i += 1) {
      const found = S.groups[i].messages.find(function (m) {
        return m.id === messageId;
      });
      if (found) return { group: S.groups[i], message: found };
    }
    return null;
  }

  function loadRead() {
    try {
      const raw = window.localStorage.getItem(Keys.read);
      state.read = raw ? JSON.parse(raw) : {};
    } catch (error) {
      state.read = {};
    }
    if (!state.read || typeof state.read !== 'object') state.read = {};
  }

  function saveRead() {
    try {
      window.localStorage.setItem(Keys.read, JSON.stringify(state.read));
    } catch (error) {
      /* ignore */
    }
  }

  function lastReadAt(groupId) {
    return (state.read[state.role] && state.read[state.role][groupId]) || '';
  }

  function unreadCount(group) {
    const since = lastReadAt(group.id);
    return group.messages.filter(function (m) {
      if (isOwnMessage(m) || m.sender === 'system') return false;
      return !since || String(m.at) > since;
    }).length;
  }

  function markRead(group) {
    if (!group) return;
    if (!state.read[state.role]) state.read[state.role] = {};
    const last = group.messages[group.messages.length - 1];
    if (last) {
      state.read[state.role][group.id] = String(last.at);
      saveRead();
    }
  }

  function previewFor(message) {
    if (!message) return '還沒有訊息，說聲嗨吧！';
    const body = message.text || '';
    if (body) return body;
    if (message.type === 'photo') return '📷 照片';
    if (message.type === 'voice') return '🎙️ 語音留言 ' + durationLabel(message.voiceSeconds);
    if (message.type === 'reminder') return '💊 吃藥提醒';
    if (message.type === 'activity') return '🍱 社區活動';
    if (message.type === 'sos') return '🚨 緊急求助';
    if (message.type === 'water') return '💧 喝水進度';
    if (message.type === 'score') return '🐍 遊戲成績';
    if (message.type === 'medicine') return '💊 AI 藥袋解讀';
    return '';
  }

  /* ---------------- 身分 / 字體 ---------------- */

  function readRoleFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const role = params.get('role');
    return ROLE_META[role] ? role : 'elder';
  }

  function renderRoleChrome() {
    const meta = ROLE_META[state.role];
    const avatar = state.user ? state.user.avatar : state.role;
    roleAvatarSlot($('#roleTriggerAvatar'), state.role, avatar);
    $('#roleTriggerName').textContent = currentUserName();
    $('#roleTriggerRole').textContent =
      meta.label + (state.user && state.user.village ? ' · ' + state.user.village : '');
    roleAvatarSlot($('#railAvatar'), state.role, avatar);
    $('#sosBtn').hidden = state.role !== 'elder';
    $('#roleGuardBadge').hidden = state.role === 'elder';

    const isElder = state.role === 'elder';
    const isFamily = state.role === 'family';
    $('#linkPinBtn').hidden = !isFamily;
    $('#linkPinBtnMobile').hidden = !isFamily;
    $('#myPinBtn').hidden = !isElder;
    $('#exploreGroupsBtn').hidden = false;
    $('#exploreGroupsBtnMobile').hidden = false;

    const menu = $('#roleDropdown');
    const items = [];
    if (isElder) {
      items.push({
        action: 'pin',
        icon: '🔑',
        title: '我的連結碼',
        sub: state.user && state.user.pairingPin ? formatPin(state.user.pairingPin) : '查看專屬 6 位數'
      });
    }
    if (isFamily) {
      items.push({ action: 'link', icon: '🔗', title: '連結長輩', sub: '輸入長輩的 6 位數 PIN' });
    }
    items.push({ action: 'explore', icon: '🧭', title: '探索村里群組', sub: '加入泡茶、共餐等社群' });
    items.push({ action: 'logout', icon: '🚪', title: '登出', sub: '換另一個帳號使用' });
    menu.innerHTML = items
      .map(function (item) {
        return (
          '<button type="button" class="role-option" role="menuitem" data-menu-action="' +
          item.action + '">' +
          '<span class="role-option-icon">' + item.icon + '</span>' +
          '<span class="role-option-text"><strong>' + item.title + '</strong><small>' + item.sub + '</small></span>' +
          '</button>'
        );
      })
      .join('');
    $$('[data-menu-action]', menu).forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeRoleMenu();
        const action = btn.dataset.menuAction;
        if (action === 'pin') openMyPin();
        else if (action === 'link') openLinkPin();
        else if (action === 'explore') openExploreGroups();
        else if (action === 'logout') logout();
      });
    });

    $$('.js-create-group').forEach(function (btn) {
      btn.hidden = isElder;
    });
    if (S) {
      const greet = greetingFor(state.role);
      $('#railGreeting').textContent = greet.title;
      $('#railGreetingSub').textContent = greet.sub;
    }
  }

  function formatPin(pin) {
    const value = String(pin || '');
    if (value.length !== 6) return value;
    return value.slice(0, 3) + ' - ' + value.slice(3);
  }

  function greetingFor(role) {
    const hour = new Date().getHours();
    let timeGreet = '早安';
    if (hour >= 11 && hour < 18) timeGreet = '午安';
    else if (hour >= 18) timeGreet = '晚安';
    const name = currentUserName();
    if (role === 'family') {
      return { title: timeGreet + '，' + name, sub: '看看長輩今天過得好不好。' };
    }
    if (role === 'chief') {
      return { title: timeGreet + '，' + name, sub: '村里的長輩們都在線上。' };
    }
    return { title: timeGreet + '，' + name, sub: '慢慢來，今天也要好好喝水。' };
  }

  function setRole(role, opts) {
    if (!ROLE_META[role]) role = 'elder';
    state.role = role;
    if (!opts || opts.updateUrl !== false) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('role', role);
        window.history.replaceState(null, '', url);
      } catch (error) {
        /* ignore */
      }
    }
    renderRoleChrome();
    renderAll();
  }

  function closeRoleMenu() {
    $('#roleDropdown').hidden = true;
    $('#roleTrigger').setAttribute('aria-expanded', 'false');
  }

  function applyFont(size, persist) {
    const value = size === 'xlarge' ? 'xlarge' : 'large';
    document.documentElement.dataset.font = value;
    $$('.font-btn').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.font === value));
    });
    try {
      window.localStorage.setItem(Keys.font, value);
    } catch (error) {
      /* ignore */
    }
    if (window.__lohasHost && window.__lohasHost.syncFont) window.__lohasHost.syncFont(value);
    if (state.user) state.user.fontPref = value;
    if (persist !== false && state.token) {
      apiFetch('auth/font', {
        method: 'POST',
        token: state.token,
        body: { font: value }
      }).catch(function () {
        /* 離線時仍保留本機設定 */
      });
    }
  }

  function initFont() {
    let saved = 'large';
    try {
      saved = window.localStorage.getItem(Keys.font) || 'large';
    } catch (error) {
      saved = 'large';
    }
    applyFont(saved);
  }

  /* ---------------- 分頁 ---------------- */

  function setTab(tab) {
    if (['chat', 'water', 'brain', 'town'].indexOf(tab) < 0) tab = 'chat';
    state.tab = tab;
    $$('.nav-btn').forEach(function (btn) {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    ['chat', 'water', 'brain', 'town'].forEach(function (name) {
      const panel = $('#tab-' + name);
      if (panel) panel.hidden = name !== tab;
    });
    if (tab === 'town') {
      try { var f = $('#townFrame'); if (f && f.contentWindow) f.contentWindow.postMessage({ type: 'lohas-sync-ping' }, window.location.origin); } catch (e) {}
    }
    /* ★ 切到提醒首頁／小鎮 → 立即通知小鎮同步（藥品改完馬上回寫） */
    if (tab === 'chat' || tab === 'town') { try { if (window.__lohasHost) window.__lohasHost.pingTown(); } catch (e) {} }
    if (tab === 'brain') Game.resumeIfNeeded();
    else Game.pauseForTab();
    if (tab === 'water') renderWater();
    if (tab === 'chat') renderChat();
  }

  /* ---------------- 左欄 ---------------- */

  function renderRail() {
    if (!S) return;
    const greet = greetingFor(state.role);
    $('#railGreeting').textContent = greet.title;
    $('#railGreetingSub').textContent = greet.sub;
    roleAvatarSlot($('#railAvatar'), state.role);

    const water = S.water;
    const percent = Math.min(100, Math.round((water.cc / water.target) * 100));
    const circumference = 2 * Math.PI * 52;
    const ring = $('#ringProgress');
    ring.style.strokeDashoffset = String(circumference * (1 - percent / 100));
    $('#railWaterCc').textContent = String(water.cc);
    $('#railWaterTarget').textContent = String(water.target);
    $('#railWaterPercent').textContent = percent + '%';
    $('#railCoins').textContent = String(S.coins);
    $('#railBottles').textContent = (water.cc / water.cup).toFixed(1);
    $('#railDrinkLabel').textContent = '喝一杯（' + water.cup + ' cc）';

    const groups = S.groups.slice().sort(function (a, b) {
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
    $('#railGroupList').innerHTML = groups.map(renderRailGroup).join('');
    bindGroupClicks($('#railGroupList'));
  }

  function renderRailGroup(group) {
    const last = group.messages[group.messages.length - 1];
    const unread = unreadCount(group);
    return (
      '<button type="button" class="rail-group' + (group.id === state.groupId ? ' is-active' : '') +
      '" data-group="' + escapeHtml(group.id) + '">' +
      '<span class="group-avatar" aria-hidden="true">' + escapeHtml(group.icon || '💬') + '</span>' +
      '<span class="rail-group-body">' +
      '<span class="rail-group-name"><span>' + escapeHtml(group.name) + '</span>' +
      (unread > 0 ? '<span class="unread-badge">' + unread + '</span>' : '') + '</span>' +
      '<span class="rail-group-preview">' + escapeHtml(previewFor(last)) + '</span>' +
      '</span>' +
      '<span class="rail-meta"><span class="rail-time">' + (last ? timeLabel(last.at) : '新建') + '</span></span>' +
      '</button>'
    );
  }

  /* ---------------- 聊天 ---------------- */

  function renderChat() {
    if (!S) return;
    if (isDesktop() && !state.groupId) {
      const first = S.groups.slice().sort(function (a, b) {
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      })[0];
      if (first) state.groupId = first.id;
    }
    const group = currentGroup();
    const groupView = $('#groupListView');
    const threadView = $('#threadView');
    groupView.hidden = isDesktop() || Boolean(group);
    threadView.hidden = !group;

    $('#quickReplies').hidden = state.role !== 'elder';
    $('#sendReminderBtn').hidden = state.role === 'elder';
    $('#sendActivityBtn').hidden = state.role === 'elder';

    if (!group) {
      renderGroupList();
    } else {
      markRead(group);
      renderThread(group);
    }
    renderSos();
  }

  function renderGroupList() {
    const wrap = $('#groupList');
    const groups = S.groups.slice().sort(function (a, b) {
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
    if (!groups.length) {
      wrap.innerHTML = '<p class="soft-note">目前還沒有群組，按「建立」開始吧。</p>';
      return;
    }
    wrap.innerHTML = groups
      .map(function (group) {
        const last = group.messages[group.messages.length - 1];
        const unread = unreadCount(group);
        return (
          '<button type="button" class="group-card" data-group="' + escapeHtml(group.id) + '">' +
          '<span class="group-avatar" aria-hidden="true">' + escapeHtml(group.icon || '💬') + '</span>' +
          '<span class="group-card-body">' +
          '<span class="group-card-top"><span class="group-card-name">' + escapeHtml(group.name) + '</span>' +
          (unread > 0 ? '<span class="unread-badge">' + unread + '</span>' : '') + '</span>' +
          '<span class="group-card-preview">' + escapeHtml(previewFor(last)) + '</span>' +
          '<span class="group-card-meta">' + group.members.length + ' 位成員 · ' +
          (last ? dayLabel(last.at) : '剛建立') + '</span>' +
          '</span>' +
          '<span class="group-card-side"><span class="group-card-time">' +
          (last ? timeLabel(last.at) : '') + '</span><span class="group-card-arrow">›</span></span>' +
          '</button>'
        );
      })
      .join('');
    bindGroupClicks(wrap);
  }

  function bindGroupClicks(scope) {
    $$('[data-group]', scope).forEach(function (btn) {
      btn.addEventListener('click', function () {
        enterGroup(btn.dataset.group);
      });
    });
  }

  function enterGroup(groupId) {
    if (!S) return;
    const group = S.groups.find(function (g) {
      return g.id === groupId;
    });
    if (!group) return;
    state.groupId = groupId;
    markRead(group);
    if (state.tab !== 'chat') setTab('chat');
    renderChat();
    renderRail();
    const scroll = $('#messageScroll');
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }

  function renderThread(group) {
    $('#threadIcon').textContent = group.icon || '💬';
    $('#threadName').textContent = group.name;
    const online = Math.min(group.members.length, 3);
    $('#threadMembers').innerHTML =
      '<span class="online-dot" aria-hidden="true"></span> ' + online + ' 人在線 · ' +
      group.members.length + ' 位成員';

    const list = $('#messageList');
    const scroll = $('#messageScroll');
    const nearBottom = !scroll || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 140;
    list.innerHTML = group.messages.length
      ? group.messages.map(renderMessage).join('')
      : '<p class="soft-note">還沒有人說話，先打個招呼吧。</p>';
    bindMessageActions(list);
    if (nearBottom || !list.dataset.rendered) {
      list.dataset.rendered = '1';
      window.requestAnimationFrame(function () {
        if (scroll) scroll.scrollTop = scroll.scrollHeight;
      });
    }
  }

  function readableMessage(message) {
    if (message.type === 'reminder' && message.reminder) {
      return '吃藥提醒：' + message.reminder.title + '，時間 ' + message.reminder.time + '。' + (message.text || '');
    }
    if (message.type === 'activity' && message.activity) {
      return '社區活動：' + message.activity.title + '，時間 ' + message.activity.time + '，地點 ' + message.activity.place + '。' + (message.text || '');
    }
    if (message.type === 'sos' && message.sos) {
      return '緊急求助，地點 ' + message.sos.location + '。' + (message.text || '');
    }
    if (message.type === 'water' && message.water) {
      return '喝水進度，已經喝了 ' + message.water.cc + ' cc，目標 ' + message.water.target + ' cc。';
    }
    if (message.type === 'score') {
      return '遊戲成績 ' + message.score + ' 分。' + (message.text || '');
    }
    if (message.type === 'medicine' && message.medicine) {
      const m = message.medicine;
      return 'AI 藥袋解讀：' + m.name + '。' + m.times + '，' + m.dose + '。注意事項：' + m.warning + ' ' + m.note;
    }
    if (message.type === 'voice') {
      return '語音留言，' + durationLabel(message.voiceSeconds) + '。' + (message.text || '');
    }
    return message.text || '照片';
  }

  function renderWaveform(message) {
    const wave = Array.isArray(message.waveform) && message.waveform.length
      ? message.waveform
      : [28, 52, 76, 44, 88, 62, 36, 70, 94, 58, 40, 78, 54, 84, 46, 66];
    return wave
      .map(function (value) {
        const height = Math.max(4, Math.round((Math.max(12, Math.min(100, value)) / 100) * 23));
        return '<span class="wave-bar" style="height:' + height + 'px"></span>';
      })
      .join('');
  }

  function listenPill(message, label) {
    return (
      '<button type="button" class="listen-pill" data-speak="' + escapeHtml(message.id) + '">' +
      svgIcon('volume') +
      '<span>' + (label || '聽語音') + '</span>' +
      '<span class="listen-eq" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '</button>'
    );
  }

  function renderMessage(message) {
    if (message.type === 'system') {
      return '<div class="system-message">' + escapeHtml(message.text) + '</div>';
    }

    const own = isOwnMessage(message);
    const isCard = ['reminder', 'activity', 'sos', 'water', 'score', 'medicine'].indexOf(message.type) >= 0;
    const classes = ['message-row'];
    if (own) classes.push('is-own');
    if (isCard) classes.push('is-card');
    classes.push('type-' + message.type);
    if (message.type === 'reminder' && message.reminder && (message.reminder.done || message.reminder.doneBy.length)) {
      classes.push('is-done');
    }

    const avatar = own ? '' : '<span class="msg-avatar">' + avatarHtml(message.sender) + '</span>';
    const meta =
      '<div class="msg-meta">' +
      (own ? '' : '<strong>' + escapeHtml(message.senderName) + '</strong>') +
      '<span>' + timeLabel(message.at) + '</span>' +
      '</div>';

    let inner = '';
    if (message.type === 'sos') {
      inner = renderSosCard(message);
    } else if (message.type === 'medicine') {
      inner = renderMedicineCard(message);
    } else if (message.type === 'reminder') {
      inner = renderReminderCard(message);
    } else if (message.type === 'activity') {
      inner = renderActivityCard(message);
    } else if (message.type === 'water') {
      inner = renderWaterCard(message);
    } else if (message.type === 'score') {
      inner = renderScoreCard(message);
    } else if (message.type === 'voice') {
      inner =
        '<button type="button" class="voice-bubble" data-play-voice="' + escapeHtml(message.id) + '">' +
        '<span class="voice-play">' + svgIcon('play') + '</span>' +
        '<span class="voice-wave" aria-hidden="true">' + renderWaveform(message) + '</span>' +
        '<span class="voice-duration">' + durationLabel(message.voiceSeconds) + '</span>' +
        '</button>';
    } else {
      inner = '<div class="bubble">';
      if (message.type === 'photo' && message.photo) {
        inner += '<img class="msg-photo" src="' + escapeHtml(message.photo) + '" alt="傳送的相片" loading="lazy" />';
      }
      if (message.text) inner += '<div class="msg-text">' + escapeHtml(message.text) + '</div>';
      if (message.type === 'photo' && !message.text) inner += '<div class="msg-text">📷 照片</div>';
      inner += '</div>';
    }

    let actions = '';
    if (!own && !isCard && message.type !== 'voice') {
      actions = '<div class="msg-actions">' + listenPill(message) + '</div>';
    }
    if (message.type === 'voice' && !own) {
      actions = '<div class="msg-actions">' + listenPill(message, '聽留言') + '</div>';
    }

    return (
      '<article class="' + classes.join(' ') + '" data-id="' + escapeHtml(message.id) + '">' +
      avatar +
      '<div class="msg-main">' + meta + inner + actions + '</div>' +
      '</article>'
    );
  }

  function renderReminderCard(message) {
    const r = message.reminder;
    const done = r.done || r.doneBy.length > 0;
    return (
      '<div class="bubble">' +
      '<div class="card-top">' +
      '<span class="card-icon">' + svgIcon('pill') + '</span>' +
      '<div><span class="card-kicker">MEDICATION</span><h3>吃藥提醒</h3></div>' +
      '</div>' +
      '<div class="card-body">' +
      '<div class="medicine-name" style="font-size:1.125rem;margin-top:0">' + escapeHtml(r.title) + '</div>' +
      '<div class="card-meta-grid">' +
      '<div class="meta-cell"><span>提醒時間</span><strong>' + escapeHtml(r.time || '今天') + '</strong></div>' +
      '<div class="meta-cell"><span>完成狀況</span><strong>' + (done ? '已完成' : '等待中') + '</strong></div>' +
      '</div>' +
      (message.text ? '<p class="card-note" style="margin-top:8px">' + escapeHtml(message.text) + '</p>' : '') +
      '<div class="status-strip ' + (done ? 'done' : 'warn') + '">' +
      svgIcon(done ? 'check' : 'clock') +
      (done ? '已完成' + (r.doneBy.length ? '：' + escapeHtml(r.doneBy.join('、')) : '') : '還沒完成，記得吃藥') +
      '</div>' +
      '</div>' +
      '<div class="card-actions">' +
      (state.role === 'elder' && !done
        ? '<button type="button" class="card-btn" data-card-action="reminder-done" data-message="' +
          escapeHtml(message.id) + '">✅ 我吃完了（+5 金幣）</button>'
        : '') +
      '<button type="button" class="card-btn secondary" data-speak="' + escapeHtml(message.id) + '">' +
      svgIcon('volume') + '聽提醒</button>' +
      '</div>' +
      '</div>'
    );
  }

  function renderActivityCard(message) {
    const a = message.activity;
    const joined = a.joinedBy.indexOf(currentUserName()) >= 0;
    return (
      '<div class="bubble">' +
      '<div class="card-top">' +
      '<span class="card-icon">' + svgIcon('calendar') + '</span>' +
      '<div><span class="card-kicker">COMMUNITY</span><h3>社區活動</h3></div>' +
      '</div>' +
      '<div class="card-body">' +
      '<div class="medicine-name" style="font-size:1.125rem;margin-top:0">' + escapeHtml(a.title) + '</div>' +
      '<div class="card-meta-grid">' +
      '<div class="meta-cell"><span>時間</span><strong>' + escapeHtml(a.time) + '</strong></div>' +
      '<div class="meta-cell"><span>地點</span><strong>' + escapeHtml(a.place || '活動中心') + '</strong></div>' +
      '</div>' +
      (message.text ? '<p class="card-note" style="margin-top:8px">' + escapeHtml(message.text) + '</p>' : '') +
      '<div class="status-strip">' + svgIcon('users') + '已報名 ' + a.joinedBy.length + ' 人</div>' +
      (a.joinedBy.length
        ? '<div class="joined-list">' + a.joinedBy.map(function (name) {
            return '<span class="joined-chip">' + escapeHtml(name) + '</span>';
          }).join('') + '</div>'
        : '') +
      '</div>' +
      '<div class="card-actions">' +
      (state.role === 'elder'
        ? (joined
          ? '<button type="button" class="card-btn secondary" disabled>✅ 已報名</button>'
          : '<button type="button" class="card-btn" data-card-action="join" data-message="' +
            escapeHtml(message.id) + '">🙋‍♂️ 我要參加</button>')
        : '') +
      '<button type="button" class="card-btn secondary" data-speak="' + escapeHtml(message.id) + '">' +
      svgIcon('volume') + '聽活動</button>' +
      '</div>' +
      '</div>'
    );
  }

  function renderWaterCard(message) {
    const w = message.water;
    const percent = Math.min(100, Math.round((w.cc / w.target) * 100));
    return (
      '<div class="bubble">' +
      '<div class="card-top">' +
      '<span class="card-icon">' + svgIcon('droplet') + '</span>' +
      '<div><span class="card-kicker">HYDRATION</span><h3>喝水進度</h3></div>' +
      '</div>' +
      '<div class="card-body">' +
      '<div class="water-big" style="margin-top:0"><strong style="font-size:2.125rem">' + w.cc + '</strong><span> / ' + w.target + ' cc</span></div>' +
      '<div class="water-mini-track"><span style="width:' + percent + '%"></span></div>' +
      (message.text ? '<p class="card-note" style="margin-top:8px">' + escapeHtml(message.text) + '</p>' : '') +
      '</div>' +
      '<div class="card-actions">' +
      '<button type="button" class="card-btn secondary" data-speak="' + escapeHtml(message.id) + '">' +
      svgIcon('volume') + '聽進度</button>' +
      '</div>' +
      '</div>'
    );
  }

  function renderScoreCard(message) {
    return (
      '<div class="bubble">' +
      '<div class="card-top">' +
      '<span class="card-icon">' + svgIcon('trophy') + '</span>' +
      '<div><span class="card-kicker">BRAIN GAME</span><h3>' + (message.win ? '破關成績' : '動腦成績') + '</h3></div>' +
      '</div>' +
      '<div class="card-body">' +
      '<div class="water-big" style="margin-top:0"><strong style="font-size:2.125rem">' + message.score + '</strong><span>分</span></div>' +
      (message.text ? '<p class="card-note" style="margin-top:5px">' + escapeHtml(message.text) + '</p>' : '') +
      '</div>' +
      '<div class="card-actions">' +
      '<button type="button" class="card-btn secondary" data-speak="' + escapeHtml(message.id) + '">' +
      svgIcon('volume') + '聽成績</button>' +
      '</div>' +
      '</div>'
    );
  }

  function renderMedicineCard(message) {
    const m = message.medicine;
    return (
      '<div class="bubble medicine-card">' +
      '<div class="card-top">' +
      '<span class="card-icon">' + svgIcon('scan') + '</span>' +
      '<div style="flex:1 1 auto"><span class="card-kicker">AI MEDICINE SCAN</span><h3>藥袋解讀卡</h3></div>' +
      '<span class="medicine-badge">' + svgIcon('sparkles') + 'AI</span>' +
      '</div>' +
      '<div class="card-body">' +
      '<div class="medicine-name">' + escapeHtml(m.name) + '</div>' +
      '<div class="medicine-sub">' + escapeHtml(m.short) + '用藥 · 請依醫師指示服用</div>' +
      '<div class="medicine-dose">' +
      '<div><span>服用時間</span><strong>' + escapeHtml(m.times) + '</strong></div>' +
      '<div><span>每次顆數</span><strong>' + escapeHtml(m.dose) + '</strong></div>' +
      '</div>' +
      '<div class="medicine-warning">' + svgIcon('alert') + '<span>' + escapeHtml(m.warning) + '</span></div>' +
      '<p class="card-note" style="margin-top:7px">' + escapeHtml(m.note) + '</p>' +
      '<div class="medicine-switch" role="group" aria-label="切換藥品">' +
      '<button type="button" data-med-switch="amlodipine" data-message="' + escapeHtml(message.id) + '" class="' +
      (m.kind === 'amlodipine' ? 'is-active' : '') + '">高血壓脈優錠</button>' +
      '<button type="button" data-med-switch="metformin" data-message="' + escapeHtml(message.id) + '" class="' +
      (m.kind === 'metformin' ? 'is-active' : '') + '">糖尿病伏糖錠</button>' +
      '</div>' +
      '</div>' +
      '<div class="card-actions">' +
      '<button type="button" class="card-btn" data-speak="' + escapeHtml(message.id) + '">' +
      svgIcon('volume') + '朗讀用藥說明</button>' +
      '</div>' +
      '</div>'
    );
  }

  function renderSosCard(message) {
    const s = message.sos;
    const resolved = Boolean(s.resolved);
    return (
      '<div class="sos-card">' +
      '<div class="sos-card-inner">' +
      '<div class="sos-radar" aria-hidden="true">' +
      '<svg viewBox="0 0 96 96">' +
      '<circle cx="48" cy="48" r="39" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1"/>' +
      '<circle cx="48" cy="48" r="29" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1"/>' +
      '<circle class="sos-ring" cx="48" cy="48" r="35" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2"/>' +
      '<circle class="sos-ring" cx="48" cy="48" r="35" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="2"/>' +
      '<circle class="sos-ring" cx="48" cy="48" r="35" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/>' +
      '<circle cx="48" cy="48" r="6" fill="rgba(255,255,255,.22)"/>' +
      '<g class="sos-pin"><path d="M48 25c-6.6 0-11.5 4.8-11.5 11 0 8.2 11.5 18.5 11.5 18.5S59.5 44.2 59.5 36c0-6.2-4.9-11-11.5-11Z" fill="#fff"/>' +
      '<circle cx="48" cy="36" r="4" fill="#dc2626"/></g>' +
      '</svg>' +
      '</div>' +
      '<div class="sos-copy">' +
      '<span class="sos-kicker">' + svgIcon('alert') + 'EMERGENCY SOS</span>' +
      '<h3>緊急求助</h3>' +
      '<div class="sos-location">' + svgIcon('mapPin') + escapeHtml(s.location) + '</div>' +
      '<div class="sos-time">' + dayLabel(s.at) + ' 送出求助</div>' +
      (resolved
        ? '<div class="sos-resolved-note">' + svgIcon('check') + '已由 ' + escapeHtml(s.resolvedBy || '家人') + ' 解除警報</div>'
        : '<div class="sos-card-actions">' +
          (state.role !== 'elder'
            ? '<button type="button" class="sos-resolve-btn" data-card-action="sos-resolve" data-message="' +
              escapeHtml(message.id) + '">' + svgIcon('phone') + '📞 已聯繫並解除警報</button>'
            : '<span class="sos-resolved-note">' + svgIcon('clock') + '等待家人聯繫</span>') +
          '</div>') +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  function bindMessageActions(scope) {
    $$('[data-speak]', scope).forEach(function (btn) {
      btn.addEventListener('click', function () {
        const found = findMessage(btn.dataset.speak);
        if (!found) return;
        if (btn.classList.contains('is-speaking')) return;
        speakText(readableMessage(found.message), { button: btn });
      });
    });
    $$('[data-card-action]', scope).forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleCardAction(btn.dataset.cardAction, btn.dataset.message);
      });
    });
    $$('[data-med-switch]', scope).forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleCardAction('medicine-switch', btn.dataset.message, btn.dataset.medSwitch);
      });
    });
    $$('[data-play-voice]', scope).forEach(function (btn) {
      btn.addEventListener('click', function () {
        playVoice(btn);
      });
    });
  }

  function playVoice(btn) {
    const found = findMessage(btn.dataset.playVoice);
    if (!found) return;
    const message = found.message;
    btn.classList.add('is-playing');
    const cleanup = function () {
      btn.classList.remove('is-playing');
    };
    window.setTimeout(cleanup, Math.max(2200, (message.voiceSeconds || 2) * 1000 + 400));
    speakText(message.text || '這是一段語音留言。', {
      rate: 0.78,
      onEnd: cleanup
    });
  }

  async function handleCardAction(action, messageId, extra) {
    try {
      if (action === 'sos-resolve' && S && !S.sos.active) {
        toast('目前沒有進行中的警報');
      }
      await sync.dispatch({
        type: 'cardAction',
        messageId: messageId,
        action: action,
        kind: extra,
        actor: roleActor()
      });
      if (action === 'reminder-done') {
        toast('已完成吃藥提醒，獲得 5 枚金幣');
        speakText('好棒，記得吃藥，身體健康。');
        confetti();
      } else if (action === 'join') {
        toast('報名成功，記得準時參加');
        speakText('報名成功，記得準時參加喔。');
      } else if (action === 'sos-resolve') {
        toast('已解除警報，大家都平安');
        speakText('已聯繫並解除警報，大家都平安。');
      } else if (action === 'medicine-switch') {
        toast('已切換藥品資訊');
      }
      renderAll();
    } catch (error) {
      toast(error.message || '操作失敗', true);
    }
  }

  /* ---------------- 送訊息 ---------------- */

  async function sendMessage(payload, options) {
    const group = currentGroup();
    if (!group) {
      toast('請先選一個群組', true);
      return null;
    }
    const message = Object.assign(
      {
        sender: state.role,
        senderName: currentUserName(),
        at: Core.nowISO()
      },
      payload
    );
    try {
      const next = await sync.dispatch({
        type: 'message',
        groupId: group.id,
        message: message,
        actor: roleActor()
      });
      if (next) {
        renderAll();
        markRead(currentGroup());
        if (!(options && options.keepInput)) {
          const input = $('#messageInput');
          if (input) {
            input.value = '';
            input.style.height = 'auto';
          }
        }
        const scroll = $('#messageScroll');
        if (scroll) {
          window.requestAnimationFrame(function () {
            scroll.scrollTop = scroll.scrollHeight;
          });
        }
      }
      return next;
    } catch (error) {
      toast(error.message || '訊息送出失敗', true);
      return null;
    }
  }

  /* ---------------- Modal ---------------- */

  function openModal(html) {
    const root = $('#modalRoot');
    root.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true">' + html + '</div>';
    root.hidden = false;
    const first = $('input, textarea, button', root);
    if (first) first.focus();
    return root;
  }

  function closeModal() {
    const root = $('#modalRoot');
    root.hidden = true;
    root.innerHTML = '';
  }

  function openCreateGroup() {
    let icon = '💬';
    const isChief = state.role === 'chief';
    const iconButtons = GROUP_ICONS.map(function (item) {
      return '<button type="button" data-icon="' + item + '" class="' + (item === icon ? 'is-active' : '') + '">' + item + '</button>';
    }).join('');
    const root = openModal(
      '<h3>' + (isChief ? '建立社區群組' : '建立新群組') + '</h3>' +
      '<p class="modal-sub">' +
      (isChief ? '建立後，同村里的長輩可在「探索村里群組」加入。' : '取個好記的名字，邀請家人一起加入。') +
      '</p>' +
      '<form class="modal-form">' +
      '<div class="modal-field"><label for="groupName">群組名稱</label>' +
      '<input id="groupName" maxlength="20" placeholder="例如：週末聚餐" required /></div>' +
      '<div class="modal-field"><label>選一個圖示</label><div class="icon-picker">' + iconButtons + '</div></div>' +
      (isChief
        ? ''
        : '<div class="modal-field"><label for="groupMembers">成員（用、或逗號分隔）</label>' +
          '<input id="groupMembers" value="林阿公、佳儒、里長伯" /></div>') +
      '<div class="modal-actions"><button type="button" class="modal-cancel">取消</button>' +
      '<button type="submit" class="modal-confirm">建立群組</button></div></form>'
    );
    $$('.icon-picker button', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        icon = btn.dataset.icon;
        $$('.icon-picker button', root).forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
      });
    });
    $('.modal-cancel', root).addEventListener('click', closeModal);
    root.addEventListener('click', function (event) {
      if (event.target === root) closeModal();
    });
    $('form', root).addEventListener('submit', async function (event) {
      event.preventDefault();
      const name = $('#groupName').value.trim();
      if (!name) return;
      const membersInput = $('#groupMembers');
      const members = membersInput
        ? membersInput.value
            .split(/[、,，\s]+/)
            .map(function (m) {
              return m.trim();
            })
            .filter(Boolean)
        : [];
      const submit = $('.modal-confirm', root);
      submit.disabled = true;
      try {
        const next = await sync.dispatch({
          type: 'group',
          name: name,
          icon: icon,
          members: members,
          actor: roleActor()
        });
        closeModal();
        if (next) {
          const created = next.groups.find(function (g) {
            return g.name === name;
          });
          if (created) state.groupId = created.id;
          renderAll();
          toast('群組建立了，可以開始聊天');
        }
      } catch (error) {
        submit.disabled = false;
        toast(error.message || '建立失敗', true);
      }
    });
  }

  function openReminderComposer() {
    const root = openModal(
      '<h3>發送吃藥提醒卡</h3>' +
      '<p class="modal-sub">長輩按「我吃完了」會獲得 5 枚金幣。</p>' +
      '<form class="modal-form">' +
      '<div class="modal-field"><label for="reminderTitle">提醒內容</label>' +
      '<input id="reminderTitle" maxlength="20" value="吃降血壓藥" required /></div>' +
      '<div class="modal-field"><label for="reminderTime">提醒時間</label>' +
      '<input id="reminderTime" maxlength="12" value="14:00" /></div>' +
      '<div class="modal-field"><label for="reminderNote">給長輩的話</label>' +
      '<textarea id="reminderNote" maxlength="80">配一杯溫開水，飯後服用。</textarea></div>' +
      '<div class="modal-actions"><button type="button" class="modal-cancel">取消</button>' +
      '<button type="submit" class="modal-confirm">送出提醒</button></div></form>'
    );
    $('.modal-cancel', root).addEventListener('click', closeModal);
    root.addEventListener('click', function (event) {
      if (event.target === root) closeModal();
    });
    $('form', root).addEventListener('submit', async function (event) {
      event.preventDefault();
      const title = $('#reminderTitle').value.trim() || '吃藥提醒';
      const time = $('#reminderTime').value.trim() || '今天';
      const note = $('#reminderNote').value.trim();
      closeModal();
      await sendMessage({
        type: 'reminder',
        text: note,
        reminder: { title: title, time: time, doneBy: [], done: false }
      });
      toast('提醒卡已送出');
      speakText('已送出吃藥提醒卡。');
    });
  }

  function openActivityComposer() {
    const root = openModal(
      '<h3>發送社區活動卡</h3>' +
      '<p class="modal-sub">長輩按「我要參加」即可報名，人數會即時更新。</p>' +
      '<form class="modal-form">' +
      '<div class="modal-field"><label for="activityTitle">活動名稱</label>' +
      '<input id="activityTitle" maxlength="20" value="社區共餐" required /></div>' +
      '<div class="modal-field"><label for="activityTime">時間</label>' +
      '<input id="activityTime" maxlength="24" value="12/08（一）11:30" /></div>' +
      '<div class="modal-field"><label for="activityPlace">地點</label>' +
      '<input id="activityPlace" maxlength="30" value="幸福里活動中心" /></div>' +
      '<div class="modal-field"><label for="activityNote">活動說明</label>' +
      '<textarea id="activityNote" maxlength="80">歡迎一起來吃飯、聊聊天。</textarea></div>' +
      '<div class="modal-actions"><button type="button" class="modal-cancel">取消</button>' +
      '<button type="submit" class="modal-confirm">送出公告</button></div></form>'
    );
    $('.modal-cancel', root).addEventListener('click', closeModal);
    root.addEventListener('click', function (event) {
      if (event.target === root) closeModal();
    });
    $('form', root).addEventListener('submit', async function (event) {
      event.preventDefault();
      const title = $('#activityTitle').value.trim() || '社區活動';
      const time = $('#activityTime').value.trim();
      const place = $('#activityPlace').value.trim();
      const note = $('#activityNote').value.trim();
      closeModal();
      await sendMessage({
        type: 'activity',
        text: note,
        activity: { title: title, time: time, place: place, joinedBy: [] }
      });
      toast('活動卡已送出');
      speakText('已送出社區活動卡。');
    });
  }

  /* ---------------- AI 藥袋掃描 ---------------- */

  function medicineOptions() {
    return (
      '<div class="medicine-picker" role="group" aria-label="選擇藥品">' +
      '<button type="button" class="medicine-option is-active" data-scan-kind="amlodipine">' +
      '<strong>高血壓脈優錠</strong><span>Amlodipine 5mg</span></button>' +
      '<button type="button" class="medicine-option" data-scan-kind="metformin">' +
      '<strong>糖尿病伏糖錠</strong><span>Metformin 500mg</span></button>' +
      '</div>'
    );
  }

  function openScanner() {
    if (!currentGroup()) {
      toast('請先選一個群組', true);
      return;
    }
    state.scanKind = 'amlodipine';
    const overlay = $('#scannerOverlay');
    overlay.innerHTML =
      '<div class="scanner-shell" role="dialog" aria-modal="true" aria-label="AI 藥袋掃描">' +
      '<div class="scanner-head"><div><strong>AI 藥袋辨識</strong><br><span>CAMERA SCAN</span></div>' +
      '<button type="button" class="scanner-close" id="scannerClose" aria-label="關閉掃描">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
      '</button></div>' +
      '<div class="scanner-frame">' +
      '<div class="pill-illustration">' +
      '<svg class="pill-svg" viewBox="0 0 120 120" aria-hidden="true">' +
      '<defs><linearGradient id="pillGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff"/><stop offset="100%" stop-color="#d1fae5"/></linearGradient></defs>' +
      '<g transform="rotate(0 60 60)">' +
      '<rect x="18" y="42" width="84" height="38" rx="19" fill="url(#pillGrad)" stroke="#166534" stroke-width="2"/>' +
      '<path d="M60 42v38" stroke="#166534" stroke-width="2"/>' +
      '<path d="M27 51c8-2 14-2 22 0" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".8"/>' +
      '</g></svg>' +
      '</div>' +
      '<div class="scan-line"></div>' +
      '</div>' +
      '<div class="scanner-status"><i></i><span id="scannerStatusText">正在辨識藥袋文字…</span></div>' +
      medicineOptions() +
      '</div>';
    overlay.hidden = false;
    const closeBtn = $('#scannerClose');
    if (closeBtn) closeBtn.addEventListener('click', closeScanner);
    $$('[data-scan-kind]', overlay).forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.scanKind = btn.dataset.scanKind;
        $$('[data-scan-kind]', overlay).forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        const label = Core.MEDICINE_PRESETS[state.scanKind];
        const status = $('#scannerStatusText');
        if (status) status.textContent = '已鎖定：' + label.name + '，正在比對用藥資訊…';
      });
    });
    if (state.scannerTimer) window.clearTimeout(state.scannerTimer);
    state.scannerTimer = window.setTimeout(function () {
      const kind = state.scanKind;
      closeScanner();
      sendMedicineCard(kind);
    }, 1250);
  }

  function closeScanner() {
    if (state.scannerTimer) {
      window.clearTimeout(state.scannerTimer);
      state.scannerTimer = null;
    }
    const overlay = $('#scannerOverlay');
    overlay.hidden = true;
    overlay.innerHTML = '';
  }

  async function sendMedicineCard(kind) {
    const preset = Core.clone(Core.MEDICINE_PRESETS[kind] || Core.MEDICINE_PRESETS.amlodipine);
    const next = await sendMessage(
      {
        type: 'medicine',
        text: 'AI 已完成藥袋辨識，請家人一起確認用藥資訊。',
        medicine: preset
      },
      { keepInput: true }
    );
    if (next) {
      toast('AI 已辨識並傳送藥袋解讀卡');
      speakText('AI 藥袋辨識完成，' + preset.name + '，' + preset.times + '，' + preset.dose + '。' + preset.warning);
    }
  }

  /* ---------------- 語音錄製 ---------------- */

  function openVoiceOverlay() {
    const overlay = $('#voiceOverlay');
    overlay.innerHTML =
      '<div class="voice-shell" role="dialog" aria-modal="true" aria-label="正在錄音">' +
      '<div class="voice-mic">' + svgIcon('volume') + '</div>' +
      '<h3>正在錄音，請說話</h3>' +
      '<div class="voice-timer" id="voiceTimer">0:00</div>' +
      '<div class="recording-wave" aria-hidden="true">' +
      '<i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>' +
      '</div>' +
      '<p>放開麥克風就送出語音留言</p>' +
      '<button type="button" class="voice-cancel" id="voiceCancel">取消錄音</button>' +
      '</div>';
    overlay.hidden = false;
    const cancel = $('#voiceCancel');
    if (cancel) {
      cancel.addEventListener('click', function () {
        stopVoiceRecording(false);
      });
    }
    state.recording = true;
    state.recordStart = Date.now();
    $('#voiceBtn').classList.add('is-recording');
    $('#voiceHint').classList.add('is-recording');
    $('#voiceHint').textContent = '正在錄音…放開麥克風就送出';
    if (state.recordTimer) window.clearInterval(state.recordTimer);
    state.recordTimer = window.setInterval(function () {
      const seconds = Math.floor((Date.now() - state.recordStart) / 1000);
      const timer = $('#voiceTimer');
      if (timer) timer.textContent = '0:' + pad(Math.min(seconds, 59));
    }, 200);
  }

  async function stopVoiceRecording(send) {
    if (!state.recording) return;
    state.recording = false;
    if (state.recordTimer) {
      window.clearInterval(state.recordTimer);
      state.recordTimer = null;
    }
    const elapsed = Math.max(1, Math.round((Date.now() - state.recordStart) / 1000));
    $('#voiceBtn').classList.remove('is-recording');
    const hint = $('#voiceHint');
    if (hint) {
      hint.classList.remove('is-recording');
      hint.textContent = '按住麥克風可以錄語音，放開就送出。';
    }
    const overlay = $('#voiceOverlay');
    overlay.hidden = true;
    overlay.innerHTML = '';
    if (!send) return;
    const seconds = Math.max(2, elapsed);
    const wave = [];
    for (let i = 0; i < 20; i += 1) {
      wave.push(22 + Math.round(Math.random() * 72));
    }
    await sendMessage({
      type: 'voice',
      voiceSeconds: seconds,
      waveform: wave,
      text: '今天心情很好，謝謝家人的關心，晚一點再一起吃飯。'
    });
    toast('語音留言已送出');
  }

  /* ---------------- SOS ---------------- */

  async function sendSos() {
    if (S && S.sos && S.sos.active) {
      toast('警報已送出，家人正在趕來');
      return;
    }
    try {
      await sync.dispatch({
        type: 'sos',
        location: '幸福里福安宮前',
        actor: roleActor()
      });
      state.groupId = 'g-family';
      setTab('chat');
      renderAll();
      toast('已通知家人，請在原地等候');
      speakText('已經通知家人，請在原地等候，不要緊張。');
    } catch (error) {
      toast(error.message || '求助送出失敗', true);
    }
  }

  async function resolveSos() {
    try {
      await sync.dispatch({ type: 'sosResolve', actor: roleActor() });
      renderAll();
      toast('已解除警報');
      speakText('已聯繫並解除警報。');
    } catch (error) {
      toast(error.message || '解除失敗', true);
    }
  }

  function renderSos() {
    if (!S) return;
    const active = Boolean(S.sos && S.sos.active);
    $('#sosFloat').hidden = !active;
    if (active) {
      $('#sosFloatDetail').textContent =
        (S.sos.location || '幸福里福安宮前') + ' · ' + dayLabel(S.sos.at);
      $('#sosFloatResolve').hidden = state.role === 'elder';
    }
  }

  /* ---------------- 喝水 ---------------- */

  function renderWater() {
    if (!S) return;
    const water = S.water;
    const percent = Math.min(100, Math.round((water.cc / water.target) * 100));
    $('#waterCc').textContent = String(water.cc);
    $('#waterTarget').textContent = String(water.target);
    $('#waterPercent').textContent = percent + '%';
    $('#waterBottles').textContent = '（' + (water.cc / water.cup).toFixed(1) + ' 瓶）';
    $('#waterProgressBar').style.width = percent + '%';
    $('#cupPercent').textContent = percent + '%';
    $('#waterFill').style.height = Math.max(percent, water.cc > 0 ? 3 : 0) + '%';
    $('#cupName').textContent = water.cupName;
    $('#cupSize').textContent = water.cup + ' cc';
    $('#fullAmount').textContent = String(water.cup);
    $('#halfAmount').textContent = String(Math.round(water.cup / 2));
    const goalMsg = $('#waterGoalMsg');
    if (water.cc >= water.target) {
      goalMsg.hidden = false;
      goalMsg.textContent = water.bonusClaimed
        ? '🎉 今天喝水達標，太棒了！'
        : '🎉 太棒了！今天喝水達標，獲得 15 枚樂活金幣！';
    } else {
      goalMsg.hidden = true;
    }
    $$('.cup-choices > button[data-cup]').forEach(function (btn) {
      btn.classList.toggle('is-active', Number(btn.dataset.cup) === water.cup);
    });
    const date = new Date();
    const week = ['日', '一', '二', '三', '四', '五', '六'][date.getDay()];
    $('#waterDate').textContent =
      date.getFullYear() + ' 年 ' + (date.getMonth() + 1) + ' 月 ' + date.getDate() + ' 日（週' + week + '）';
  }

  function waterSound() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!waterSound.ctx) waterSound.ctx = new AudioCtx();
      const ctx = waterSound.ctx;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(350, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(750, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.22, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.24);
    } catch (error) {
      /* ignore */
    }
  }

  async function addWater(kind) {
    if (!S) return;
    const before = S.water;
    const cup = before.cup;
    let amount = cup;
    if (kind === 'half') amount = Math.round(cup / 2);
    if (kind === 'sip') amount = 100;
    const next = await sync.dispatch({ type: 'water', op: 'add', amount: amount, actor: roleActor() });
    if (!next) return;
    waterSound();
    if (before.cc < before.target && next.water.cc >= next.water.target) {
      confetti();
      speakText('太棒了，今天喝水達標，獲得 15 枚金幣。');
      toast('🎉 今天喝水達標，獲得 15 枚金幣！');
    } else {
      toast('喝了 ' + amount + ' cc，累積 ' + next.water.cc + ' cc');
    }
    renderAll();
    if (window.__lohasHost) window.__lohasHost.pingTown();
    if (window.__lohasReminders) window.__lohasReminders.refresh();
  }

  async function undoWater() {
    if (!S || !S.water.history.length) {
      toast('還沒有可以扣回的紀錄');
      return;
    }
    try {
      const next = await sync.dispatch({ type: 'water', op: 'undo' });
      if (next) {
        toast('已扣回上一口');
        renderAll();
        if (window.__lohasHost) window.__lohasHost.pingTown();
        if (window.__lohasReminders) window.__lohasReminders.refresh();
      }
    } catch (error) {
      toast(error.message || '扣回失敗', true);
    }
  }

  /* ---------------- 小鎮 → 主 App：喝水雙向操作（town-host.js 派送） ---------------- */
  window.addEventListener('lohas:water-op', async function (ev) {
    var d = (ev && ev.detail) || {};
    var op = String(d.op || '');
    try {
      if (op === 'add') {
        var n1 = await sync.dispatch({ type: 'water', op: 'add', amount: Number(d.amount) || 250, actor: roleActor() });
        if (!n1) return;
      } else if (op === 'undo') {
        if (!S || !S.water || !S.water.history.length) return;
        if (!await sync.dispatch({ type: 'water', op: 'undo' })) return;
      } else if (op === 'align') {
        var t = Math.max(0, Number(d.waterCount) || 0), st = sync.state;
        if (!st || !st.water) return;
        var h = Array.isArray(st.water.history) ? st.water.history.slice() : [], cc = Number(st.water.cc) || 0;
        while (h.length > t) { cc = Math.max(0, cc - (Number(h.pop()) || 0)); }
        while (h.length < t) { h.push(250); cc += 250; }
        st.water.history = h; st.water.cc = t === 0 ? 0 : cc; st.water.date = Core.todayKey();
        sync.persistLocal(); sync.emit();
      } else { return; }
      renderAll();
      if (window.__lohasReminders) window.__lohasReminders.refresh();
      if (op === 'add' && window.__lohasHost) window.__lohasHost.pingTown();
    } catch (error) { toast(error.message || '同步失敗', true); }
  });

  async function shareWater() {
    try {
      await sync.dispatch({ type: 'water', op: 'share' });
      renderAll();
      toast('已分享到家人群');
      speakText('已將喝水進度分享到家人群。');
    } catch (error) {
      toast(error.message || '分享失敗', true);
    }
  }

  async function setCup(cup, cupName) {
    try {
      const next = await sync.dispatch({
        type: 'water',
        op: 'settings',
        cup: cup,
        cupName: cupName,
        target: S ? S.water.target : 2000
      });
      if (next) {
        toast('杯子已設定為 ' + cup + ' cc');
        renderAll();
      }
    } catch (error) {
      toast(error.message || '設定失敗', true);
    }
  }

  function reminderFire() {
    toast('💧 該喝水囉，慢慢喝幾口');
    speakText('該喝水囉，慢慢喝幾口，身體更健康。');
  }

  function setReminder(on) {
    if (state.reminderTimer) {
      window.clearInterval(state.reminderTimer);
      state.reminderTimer = null;
    }
    if (!on) {
      $('#toggleReminder').textContent = '開啟提醒';
      $('#reminderStatus').textContent = '尚未開啟提醒';
      return;
    }
    const minutes = Number($('#reminderMinutes').value) || 60;
    state.reminderTimer = window.setInterval(reminderFire, minutes * 60000);
    $('#toggleReminder').textContent = '關閉提醒';
    $('#reminderStatus').textContent = '已開啟，每 ' + minutes + ' 分鐘提醒一次';
    toast('喝水提醒已開啟');
  }

  /* ---------------- 動腦：貪吃蛇 ---------------- */

  const QUIZ_BANK = [
    { q: '接到電話說「你的健保卡被盜用，要監管帳戶」，該怎麼做？', options: ['照他的指示操作', '先掛斷，打 165 查證', '把存款匯到安全帳戶'], answer: 1, tip: '政府不會電話要求監管帳戶，165 是反詐騙專線。' },
    { q: '165 是什麼專線？', options: ['報案專線', '反詐騙諮詢專線', '掛號專線'], answer: 1, tip: '165 是反詐騙諮詢專線，有疑問先打 165。' },
    { q: '網路認識的朋友說要教你投資，保證高獲利，應該？', options: ['先小額試試', '相信對方', '不要匯款，可能是詐騙'], answer: 2, tip: '網路交友談投資，多半是詐騙。' },
    { q: '有人自稱檢察官，說要凍結你的帳戶，並要你交出存摺，應該？', options: ['交給對方', '掛電話並報警', '照約定面交'], answer: 1, tip: '檢察官不會要求交出存摺或提款卡。' },
    { q: '收到簡訊說「包裹未領，點連結查詢」，應該？', options: ['馬上點連結', '回撥簡訊電話', '不要點，先向物流公司確認'], answer: 2, tip: '不明簡訊連結可能是釣魚網站。' },
    { q: '接到自稱醫院的電話，說家人急診要匯款，應該？', options: ['立刻匯款', '先打電話向家人或醫院確認', '照對方指示操作 ATM'], answer: 1, tip: '先掛斷，再用自己知道的電話確認。' },
    { q: '什麼是「假投資」詐騙常見手法？', options: ['要你下載不明 APP 並匯款', '提供正式合約', '請你到銀行臨櫃辦理'], answer: 0, tip: '不明投資 APP 與要求匯款都是警訊。' },
    { q: 'ATM 不能做什麼？', options: ['提款', '轉帳', '解除分期付款設定'], answer: 2, tip: 'ATM 沒有解除分期付款的功能。' },
    { q: '有人要借用你的存摺或提款卡，應該？', options: ['借給他', '收一點租金', '絕對不要借'], answer: 2, tip: '出借帳戶可能成為人頭帳戶。' },
    { q: '接到電話說你中獎了，要先付稅金才能領獎，應該？', options: ['先匯稅金', '這是詐騙，不要理會', '提供銀行密碼'], answer: 1, tip: '先付錢才能領獎，就是詐騙。' },
    { q: '假冒親友借錢的電話，最好的處理方式是？', options: ['馬上匯款', '掛斷後用舊號碼回撥確認', '加對方的新 LINE'], answer: 1, tip: '用原本知道的電話回撥確認最安全。' },
    { q: '收到「健保卡違規使用」的語音電話，應該？', options: ['按指示轉接', '掛斷，向健保署或 165 查證', '提供身分證字號'], answer: 1, tip: '語音通知多為詐騙，請自行查證。' },
    { q: '投資群組裡老師說「今天不買就來不及」，這是？', options: ['好機會', '製造緊張感的詐騙話術', '正常投資建議'], answer: 1, tip: '催促匯款是常見詐騙話術。' },
    { q: '在哪裡不可以隨便輸入網路銀行的帳號密碼？', options: ['銀行官方 APP', '不明連結的網頁', '銀行臨櫃'], answer: 1, tip: '只在官方 APP 或官網輸入帳密。' },
    { q: '發現自己可能被詐騙了，第一步應該？', options: ['繼續匯款', '撥打 165 或 110 求助', '刪除所有紀錄'], answer: 1, tip: '越快求助，越有機會攔阻匯款。' }
  ];

  const Game = {
    canvas: null,
    ctx: null,
    grid: 24,
    snake: [],
    dir: { x: 1, y: 0 },
    nextDir: { x: 1, y: 0 },
    fruit: null,
    score: 0,
    running: false,
    started: false,
    over: false,
    won: false,
    paused: false,
    quizActive: false,
    quizAnswered: false,
    countdownVal: 0,
    countdownTimer: 0,
    doubleUntil: 0,
    doubleRemainMs: 0,
    nextQuizAt: 0,
    nextQuizRemainMs: 30000,
    lastTick: 0,
    accumulator: 0,
    tickMs: 150,
    lastRender: 0,
    quizTimer: 0,

    init: function () {
      this.canvas = $('#gameCanvas');
      this.ctx = this.canvas.getContext('2d');
      this.reset();
      this.renderOverlay('start');
      this.bind();
      this.loop(performance.now());
      const self = this;
      this.quizTimer = window.setInterval(function () {
        if (state.tab !== 'brain') return;
        self.updateQuizCountdown();
        if (self.running && !self.quizActive && !self.paused && !self.countdownVal && Date.now() >= self.nextQuizAt) {
          self.askQuiz();
        }
      }, 1000);
    },

    bind: function () {
      const self = this;
      const pauseBtn = $('#gamePause');
      if (pauseBtn) {
        pauseBtn.addEventListener('click', function () {
          self.togglePause();
        });
      }
      const shareBtn = $('#shareScore');
      if (shareBtn) {
        shareBtn.addEventListener('click', function () {
          self.shareScore();
        });
      }
      document.addEventListener('keydown', function (event) {
        if (state.tab !== 'brain') return;
        const map = {
          ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
          w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right'
        };
        if (map[event.key]) {
          event.preventDefault();
          self.turn(map[event.key]);
        }
      });
      let touchStart = null;
      this.canvas.addEventListener('touchstart', function (event) {
        if (!event.touches.length) return;
        touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      }, { passive: true });
      this.canvas.addEventListener('touchend', function (event) {
        if (!touchStart || !event.changedTouches.length) return;
        const dx = event.changedTouches[0].clientX - touchStart.x;
        const dy = event.changedTouches[0].clientY - touchStart.y;
        touchStart = null;
        if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
        if (Math.abs(dx) > Math.abs(dy)) self.turn(dx > 0 ? 'right' : 'left');
        else self.turn(dy > 0 ? 'down' : 'up');
      });
    },

    syncPauseBtn: function () {
      const btn = $('#gamePause');
      if (!btn) return;
      const showPlay = this.paused && !this.countdownVal;
      btn.textContent = showPlay ? '▶' : '⏸';
      btn.setAttribute('aria-label', showPlay ? '繼續遊戲' : '暫停遊戲');
      btn.title = showPlay ? '繼續' : '暫停';
    },

    clearCountdown: function () {
      if (this.countdownTimer) {
        window.clearInterval(this.countdownTimer);
        this.countdownTimer = 0;
      }
      this.countdownVal = 0;
    },

    freezeTimers: function () {
      const now = Date.now();
      if (this.doubleUntil > now) {
        this.doubleRemainMs = Math.max(this.doubleRemainMs, this.doubleUntil - now);
      }
      this.doubleUntil = 0;
      if (this.nextQuizAt > now) {
        this.nextQuizRemainMs = Math.max(1000, this.nextQuizAt - now);
      }
      this.syncDoubleBadge();
      this.updateQuizCountdown();
    },

    unfreezeTimers: function () {
      const now = Date.now();
      this.doubleUntil = this.doubleRemainMs > 0 ? now + this.doubleRemainMs : 0;
      this.doubleRemainMs = 0;
      this.nextQuizAt = now + Math.max(3000, this.nextQuizRemainMs || 30000);
      this.syncDoubleBadge();
      this.updateQuizCountdown();
    },

    syncDoubleBadge: function () {
      const el = $('#gameDouble');
      if (!el) return;
      const ms = (this.paused || this.quizActive || this.countdownVal)
        ? this.doubleRemainMs
        : Math.max(0, this.doubleUntil - Date.now());
      if (ms > 0) {
        el.hidden = false;
        el.textContent = '雙倍 ' + Math.ceil(ms / 1000) + ' 秒';
      } else {
        el.hidden = true;
      }
    },

    startCountdown: function () {
      if (this.over || this.won || this.quizActive) return;
      this.clearCountdown();
      this.paused = true;
      this.countdownVal = 3;
      this.syncPauseBtn();
      this.syncDoubleBadge();
      this.renderOverlay('countdown');
      const self = this;
      this.countdownTimer = window.setInterval(function () {
        if (state.tab !== 'brain') {
          self.pauseForTab();
          return;
        }
        self.countdownVal -= 1;
        if (self.countdownVal > 0) {
          self.renderOverlay('countdown');
        } else {
          self.clearCountdown();
          self.paused = false;
          self.accumulator = 0;
          self.lastTick = performance.now();
          self.unfreezeTimers();
          self.renderOverlay(null);
          self.syncPauseBtn();
        }
      }, 1000);
    },

    reset: function () {
      this.clearCountdown();
      this.snake = [
        { x: 8, y: 12 },
        { x: 7, y: 12 },
        { x: 6, y: 12 }
      ];
      this.dir = { x: 1, y: 0 };
      this.nextDir = { x: 1, y: 0 };
      this.score = 0;
      this.over = false;
      this.won = false;
      this.paused = false;
      this.quizActive = false;
      this.quizAnswered = false;
      this.doubleUntil = 0;
      this.doubleRemainMs = 0;
      this.accumulator = 0;
      this.running = false;
      this.started = false;
      this.nextQuizRemainMs = 30000;
      this.nextQuizAt = Date.now() + 30000;
      this.spawnFruit();
      this.updateScore();
      this.syncDoubleBadge();
      $('#shareScore').hidden = true;
      this.syncPauseBtn();
      this.updateQuizCountdown();
      this.draw();
    },

    restart: function () {
      this.reset();
      this.running = true;
      this.started = true;
      this.renderOverlay(null);
      this.nextQuizAt = Date.now() + 30000;
      this.syncPauseBtn();
      speakText('遊戲開始，加油。');
    },

    turn: function (direction) {
      const map = {
        up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 }
      };
      const next = map[direction];
      if (!next) return;
      if (!this.running && !this.over && !this.won && !this.quizActive && !this.paused && !this.countdownVal) {
        this.running = true;
        this.started = true;
        this.renderOverlay(null);
        this.nextQuizAt = Date.now() + 30000;
        this.syncPauseBtn();
      }
      if (this.over || this.won || this.quizActive || this.paused || this.countdownVal) return;
      if (next.x === -this.dir.x && next.y === -this.dir.y) return;
      this.nextDir = next;
    },

    spawnFruit: function () {
      const free = [];
      for (let x = 0; x < this.grid; x += 1) {
        for (let y = 0; y < this.grid; y += 1) {
          const occupied = this.snake.some(function (s) {
            return s.x === x && s.y === y;
          });
          if (!occupied) free.push({ x: x, y: y });
        }
      }
      if (!free.length) return;
      const spot = free[Math.floor(Math.random() * free.length)];
      const roll = Math.random();
      let type = 'blue';
      if (roll > 0.94) type = 'gold';
      else if (roll > 0.72) type = 'red';
      this.fruit = { x: spot.x, y: spot.y, type: type };
    },

    loop: function (now) {
      const self = this;
      window.requestAnimationFrame(function (time) {
        self.loop(time);
      });
      if (!this.lastTick) this.lastTick = now;
      const delta = now - this.lastTick;
      this.lastTick = now;
      if (this.running && !this.paused && !this.quizActive && !this.countdownVal && !this.over && !this.won && state.tab === 'brain') {
        this.accumulator += delta;
        while (this.accumulator >= this.tickMs) {
          this.accumulator -= this.tickMs;
          this.step();
        }
        this.syncDoubleBadge();
      }
      if (now - this.lastRender > 90) {
        this.lastRender = now;
        this.draw();
      }
    },

    step: function () {
      this.dir = this.nextDir;
      const head = {
        x: this.snake[0].x + this.dir.x,
        y: this.snake[0].y + this.dir.y
      };
      if (head.x < 0 || head.y < 0 || head.x >= this.grid || head.y >= this.grid) {
        return this.gameOver();
      }
      const hitSelf = this.snake.some(function (segment, index) {
        if (index === this.snake.length - 1) return false;
        return segment.x === head.x && segment.y === head.y;
      }, this);
      if (hitSelf) return this.gameOver();

      this.snake.unshift(head);
      let ate = false;
      if (this.fruit && head.x === this.fruit.x && head.y === this.fruit.y) {
        ate = true;
        const base = this.fruit.type === 'gold' ? 150 : this.fruit.type === 'red' ? 50 : 10;
        const double = Date.now() < this.doubleUntil;
        this.score += double ? base * 2 : base;
        this.updateScore();
        this.spawnFruit();
        if (this.score >= 5000) return this.win();
      }
      if (!ate) this.snake.pop();
      this.draw();
    },

    updateScore: function () {
      $('#gameScore').textContent = String(this.score);
      $('#gameScoreInline').textContent = String(this.score);
    },

    gameOver: function () {
      this.clearCountdown();
      this.running = false;
      this.over = true;
      $('#shareScore').hidden = this.score <= 0;
      this.renderOverlay('over');
      speakText('遊戲結束，得到 ' + this.score + ' 分，再試一次。');
    },

    win: function () {
      this.clearCountdown();
      this.running = false;
      this.won = true;
      this.renderOverlay('win');
      $('#shareScore').hidden = false;
      confetti();
      sync.dispatch({ type: 'coins', amount: 20, reason: '貪吃蛇破關 5000 分' }).then(function () {
        renderAll();
      });
      speakText('太厲害了，破了五千分，獲得二十枚金幣。');
    },

    askQuiz: function () {
      const self = this;
      this.clearCountdown();
      this.freezeTimers();
      this.quizActive = true;
      this.quizAnswered = false;
      this.paused = true;
      this.syncPauseBtn();
      const quiz = QUIZ_BANK[Math.floor(Math.random() * QUIZ_BANK.length)];
      const overlay = $('#gameOverlay');
      const card = $('#gameOverlayCard');
      overlay.classList.remove('is-countdown');
      card.innerHTML =
        '<h3>防詐小問答</h3>' +
        '<p>' + escapeHtml(quiz.q) + '</p>' +
        '<div class="quiz-options"></div>' +
        '<p class="quiz-tip" hidden>' + escapeHtml(quiz.tip) + '</p>' +
        '<button type="button" class="game-go" data-game="quiz-close" hidden>關閉並繼續</button>';
      const optionWrap = $('.quiz-options', card);
      const closeBtn = $('[data-game="quiz-close"]', card);
      closeBtn.addEventListener('click', function () {
        if (!self.quizActive || !self.quizAnswered) return;
        self.quizActive = false;
        self.quizAnswered = false;
        self.startCountdown();
      });
      quiz.options.forEach(function (option, index) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'opt-btn';
        btn.textContent = option;
        btn.addEventListener('click', function () {
          if (!self.quizActive || self.quizAnswered) return;
          self.quizAnswered = true;
          $$('.opt-btn', card).forEach(function (b, i) {
            b.disabled = true;
            if (i === quiz.answer) b.classList.add('is-correct');
          });
          if (index === quiz.answer) {
            btn.classList.add('is-correct');
            self.doubleRemainMs = 10000;
            self.nextQuizRemainMs = 30000;
            toast('答對了！關閉後享 10 秒雙倍分數，+5 金幣');
            sync.dispatch({ type: 'coins', amount: 5, reason: '答對防詐問答' }).then(function () {
              renderAll();
            });
          } else {
            btn.classList.add('is-wrong');
            self.nextQuizRemainMs = 30000;
            toast('再接再厲，正確答案已標示');
          }
          self.syncDoubleBadge();
          const tip = $('.quiz-tip', card);
          if (tip) tip.hidden = false;
          closeBtn.hidden = false;
        });
        optionWrap.appendChild(btn);
      });
      overlay.hidden = false;
      this.draw();
      speakText(quiz.q + '。' + quiz.options.join('，'));
    },

    togglePause: function () {
      if (!this.running && !this.started) {
        this.restart();
        return;
      }
      if (this.over || this.won || this.quizActive) return;
      if (this.countdownVal > 0) {
        this.clearCountdown();
        this.paused = true;
        this.renderOverlay('pause');
        this.syncPauseBtn();
        return;
      }
      if (!this.paused) {
        this.freezeTimers();
        this.paused = true;
        this.renderOverlay('pause');
        this.syncPauseBtn();
      } else {
        this.startCountdown();
      }
    },

    pauseForTab: function () {
      if (this.countdownVal > 0) {
        this.clearCountdown();
        this.paused = true;
        this.renderOverlay('pause');
        this.syncPauseBtn();
        return;
      }
      if (this.running && !this.paused && !this.over && !this.won && !this.quizActive) {
        this.freezeTimers();
        this.paused = true;
        this.renderOverlay('pause');
        this.syncPauseBtn();
      }
    },

    resumeIfNeeded: function () {
      if (this.started && this.paused && !this.over && !this.won && !this.quizActive && !this.countdownVal) {
        this.renderOverlay('pause');
        this.syncPauseBtn();
      }
    },

    updateQuizCountdown: function () {
      const ms = (this.paused || this.quizActive || this.countdownVal)
        ? (this.nextQuizRemainMs || 0)
        : (this.nextQuizAt - Date.now());
      const remain = Math.max(0, Math.ceil(ms / 1000));
      const el = $('#gameNextQuiz');
      if (el) el.textContent = String(remain);
    },

    renderOverlay: function (kind) {
      const overlay = $('#gameOverlay');
      const card = $('#gameOverlayCard');
      overlay.classList.toggle('is-countdown', kind === 'countdown');
      if (!kind) {
        overlay.hidden = true;
        card.innerHTML = '';
        return;
      }
      overlay.hidden = false;
      if (kind === 'start') {
        card.innerHTML =
          '<h3>防詐貪吃蛇</h3>' +
          '<p>在畫面滑動控制方向。吃果實得分：🟦 10 分、🟥 50 分、🟨 150 分。每 30 秒一題防詐問答，答對 10 秒雙倍分數，滿 5000 分過關。</p>' +
          '<button type="button" class="game-go" data-game="start">開始遊戲</button>';
        $('[data-game="start"]', card).addEventListener('click', this.restart.bind(this));
      } else if (kind === 'pause') {
        card.innerHTML =
          '<h3>暫停中</h3><p>休息一下，準備好再繼續。</p>' +
          '<button type="button" class="game-go" data-game="resume">繼續遊戲</button>' +
          '<button type="button" class="game-secondary" data-game="restart">重新開始</button>';
        $('[data-game="resume"]', card).addEventListener('click', this.startCountdown.bind(this));
        $('[data-game="restart"]', card).addEventListener('click', this.restart.bind(this));
      } else if (kind === 'countdown') {
        card.innerHTML =
          '<div class="game-countdown-num">' + this.countdownVal + '</div>' +
          '<p class="game-countdown-sub">準備繼續</p>';
      } else if (kind === 'over') {
        card.innerHTML =
          '<h3>遊戲結束</h3><p>這次得到 <strong>' + this.score + '</strong> 分。再試一次，越玩越聰明。</p>' +
          '<button type="button" class="game-go" data-game="again">再玩一次</button>';
        $('[data-game="again"]', card).addEventListener('click', this.restart.bind(this));
      } else if (kind === 'win') {
        card.innerHTML =
          '<h3>恭喜破關</h3><p>你得到 <strong>' + this.score + '</strong> 分，獲得 20 枚樂活金幣！</p>' +
          '<button type="button" class="game-go" data-game="again">再玩一次</button>';
        $('[data-game="again"]', card).addEventListener('click', this.restart.bind(this));
      }
    },

    draw: function () {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const cell = this.canvas.width / this.grid;
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.fillStyle = '#fbfbf8';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.strokeStyle = 'rgba(21, 128, 61, 0.07)';
      ctx.lineWidth = 1;
      for (let i = 1; i < this.grid; i += 1) {
        ctx.beginPath();
        ctx.moveTo(i * cell, 0);
        ctx.lineTo(i * cell, this.canvas.height);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * cell);
        ctx.lineTo(this.canvas.width, i * cell);
        ctx.stroke();
      }
      if (this.fruit) {
        const colors = { blue: '#2563EB', red: '#DC2626', gold: '#EAB308' };
        ctx.fillStyle = colors[this.fruit.type] || colors.blue;
        ctx.beginPath();
        ctx.arc((this.fruit.x + 0.5) * cell, (this.fruit.y + 0.5) * cell, cell * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold ' + Math.round(cell * 0.4) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.fruit.type === 'gold' ? '150' : this.fruit.type === 'red' ? '50' : '10',
          (this.fruit.x + 0.5) * cell, (this.fruit.y + 0.5) * cell + 1);
      }
      this.snake.forEach(function (segment, index) {
        ctx.fillStyle = index === 0 ? '#166534' : '#22c55e';
        const x = segment.x * cell + 2;
        const y = segment.y * cell + 2;
        const size = cell - 4;
        const radius = 5;
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + size, y, x + size, y + size, radius);
        ctx.arcTo(x + size, y + size, x, y + size, radius);
        ctx.arcTo(x, y + size, x, y, radius);
        ctx.arcTo(x, y, x + size, y, radius);
        ctx.closePath();
        ctx.fill();
        if (index === 0) {
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(x + size * 0.32, y + size * 0.34, 2.2, 0, Math.PI * 2);
          ctx.arc(x + size * 0.68, y + size * 0.34, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    },

    shareScore: async function () {
      const target =
        (S && (S.groups.find(function (g) { return g.type === 'family'; }) || S.groups[0])) || null;
      if (!target) {
        toast('目前沒有可以分享的群組', true);
        return;
      }
      try {
        await sync.dispatch({
          type: 'message',
          groupId: target.id,
          message: {
            type: 'score',
            sender: state.role,
            senderName: currentUserName(),
            text: this.won ? '我破關了，快來看看我的成績！' : '這是我今天的動腦成績。',
            score: this.score,
            win: this.won
          },
          actor: roleActor()
        });
        renderAll();
        toast('成績已分享到家人群');
        speakText('成績已分享到家人群。');
      } catch (error) {
        toast(error.message || '分享失敗', true);
      }
    }
  };

  /* ---------------- 全畫面更新 ---------------- */

  function renderHeader() {
    if (!S) return;
    $('#coinCount').textContent = String(S.coins);
    const status = $('#syncStatus');
    const label = $('#syncLabel');
    status.dataset.mode = sync.mode;
    if (sync.mode === 'server') label.textContent = '即時同步中（伺服器）';
    else if (sync.mode === 'local') label.textContent = '純離線運作';
    else label.textContent = '連線中';
  }

  function renderAll() {
    if (!S) return;
    renderHeader();
    renderRoleChrome();
    renderRail();
    renderChat();
    if (state.tab === 'water') renderWater();
    renderSos();
    Game.updateQuizCountdown();
  }

  /* ---------------- 事件綁定 ---------------- */

  function bindStatic() {
    $$('.font-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyFont(btn.dataset.font);
      });
    });

    $$('.auth-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchAuthTab(btn.dataset.authTab);
      });
    });
    $$('.avatar-choice').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $$('.avatar-choice').forEach(function (other) {
          other.classList.toggle('is-active', other === btn);
          other.setAttribute('aria-pressed', String(other === btn));
        });
      });
    });
    $$('[data-family-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setFamilyMode(btn.dataset.familyMode);
      });
    });

    $('#elderRegisterForm').addEventListener('submit', async function (event) {
      event.preventDefault();
      const form = this;
      const values = formValues(form);
      const avatarBtn = $('.avatar-choice.is-active');
      setAuthError('');
      setFormBusy(form, true, '建立中…');
      try {
        const data = await apiFetch('auth/register/elder', {
          method: 'POST',
          body: {
            displayName: values.displayName,
            village: values.village || '幸福里',
            avatar: avatarBtn ? avatarBtn.dataset.avatar : '👵'
          }
        });
        await handleAuthSuccess(data, { showPin: true });
      } catch (error) {
        setAuthError(error.message || '建立失敗');
        setFormBusy(form, false);
      }
    });

    $('#familyLoginForm').addEventListener('submit', async function (event) {
      event.preventDefault();
      const form = this;
      const values = formValues(form);
      setAuthError('');
      setFormBusy(form, true, '登入中…');
      try {
        const data = await apiFetch('auth/login', {
          method: 'POST',
          body: { username: values.username, password: values.password }
        });
        await handleAuthSuccess(data, {});
      } catch (error) {
        setAuthError(error.message || '登入失敗');
        setFormBusy(form, false);
      }
    });

    $('#familyRegisterForm').addEventListener('submit', async function (event) {
      event.preventDefault();
      const form = this;
      const values = formValues(form);
      setAuthError('');
      setFormBusy(form, true, '註冊中…');
      try {
        const data = await apiFetch('auth/register/family', {
          method: 'POST',
          body: {
            displayName: values.displayName,
            username: values.username,
            password: values.password,
            village: values.village || '幸福里'
          }
        });
        await handleAuthSuccess(data, {});
        window.setTimeout(openLinkPin, 420);
      } catch (error) {
        setAuthError(error.message || '註冊失敗');
        setFormBusy(form, false);
      }
    });

    $('#chiefLoginForm').addEventListener('submit', async function (event) {
      event.preventDefault();
      const form = this;
      const values = formValues(form);
      setAuthError('');
      setFormBusy(form, true, '登入中…');
      try {
        const data = await apiFetch('auth/login', {
          method: 'POST',
          body: { username: values.username, password: values.password }
        });
        if (data.user.role !== 'chief') {
          await apiFetch('auth/logout', { method: 'POST', token: data.token, body: {} });
          throw new Error('這組帳號不是里長帳號，請使用里長專用帳密');
        }
        await handleAuthSuccess(data, {});
      } catch (error) {
        setAuthError(error.message || '登入失敗');
        setFormBusy(form, false);
      }
    });

    $$('[data-demo-role]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        setAuthError('');
        btn.disabled = true;
        try {
          const data = await apiFetch('auth/demo', {
            method: 'POST',
            body: { role: btn.dataset.demoRole }
          });
          await handleAuthSuccess(data, {});
        } catch (error) {
          setAuthError(error.message || 'Demo 登入失敗');
        } finally {
          btn.disabled = false;
        }
      });
    });

    ['#linkPinBtn', '#linkPinBtnMobile'].forEach(function (selector) {
      const btn = $(selector);
      if (btn) btn.addEventListener('click', openLinkPin);
    });
    $('#myPinBtn').addEventListener('click', openMyPin);
    ['#exploreGroupsBtn', '#exploreGroupsBtnMobile'].forEach(function (selector) {
      const btn = $(selector);
      if (btn) btn.addEventListener('click', openExploreGroups);
    });

    $('#roleTrigger').addEventListener('click', function (event) {
      event.stopPropagation();
      const menu = $('#roleDropdown');
      const open = menu.hidden;
      menu.hidden = !open;
      this.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', function (event) {
      if (!event.target.closest('.role-menu')) closeRoleMenu();
    });

    $$('.nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setTab(btn.dataset.tab);
      });
    });

    $$('.js-create-group').forEach(function (btn) {
      btn.addEventListener('click', openCreateGroup);
    });

    $('#sosBtn').addEventListener('click', sendSos);
    $('#sosFloatResolve').addEventListener('click', resolveSos);

    $('#backToGroups').addEventListener('click', function () {
      state.groupId = null;
      renderChat();
      renderRail();
    });

    $('#threadSpeakBtn').addEventListener('click', function () {
      const group = currentGroup();
      if (!group) return;
      const last = group.messages.slice().reverse().find(function (m) {
        return m.type !== 'system';
      });
      if (!last) {
        toast('這個群組還沒有訊息');
        return;
      }
      speakText(readableMessage(last));
    });

    $('#scanMedicineBtn').addEventListener('click', openScanner);
    $('#sendReminderBtn').addEventListener('click', openReminderComposer);
    $('#sendActivityBtn').addEventListener('click', openActivityComposer);

    $$('#quickReplies button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendMessage({ type: 'text', text: btn.dataset.quick });
      });
    });

    $('#sendBtn').addEventListener('click', function () {
      const input = $('#messageInput');
      const text = input.value.trim();
      if (!text) {
        toast('請先輸入訊息');
        return;
      }
      sendMessage({ type: 'text', text: text });
    });

    $('#messageInput').addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        $('#sendBtn').click();
      }
    });
    $('#messageInput').addEventListener('input', function () {
      this.style.height = 'auto';
      this.style.height = Math.min(this.scrollHeight, 120) + 'px';
    });

    $('#photoInput').addEventListener('change', function () {
      const file = this.files && this.files[0];
      this.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) {
        toast('請選擇照片檔案', true);
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          const max = 1000;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const data = canvas.toDataURL('image/jpeg', 0.78);
          sendMessage({ type: 'photo', photo: data, text: '' });
        };
        img.onerror = function () {
          toast('照片讀取失敗', true);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    const voiceBtn = $('#voiceBtn');
    voiceBtn.addEventListener('pointerdown', function (event) {
      if (event.button !== undefined && event.button !== 0) return;
      if (!currentGroup()) {
        toast('請先選一個群組', true);
        return;
      }
      event.preventDefault();
      openVoiceOverlay();
    });
    window.addEventListener('pointerup', function () {
      if (state.recording) stopVoiceRecording(true);
    });
    window.addEventListener('pointercancel', function () {
      if (state.recording) stopVoiceRecording(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (state.recording) stopVoiceRecording(false);
        if (!$('#scannerOverlay').hidden) closeScanner();
        if (!$('#modalRoot').hidden) closeModal();
        closeRoleMenu();
      }
    });

    $('#railDrinkBtn').addEventListener('click', function () {
      addWater('full');
    });

    $('#undoWater').addEventListener('click', undoWater);
    $('#shareWater').addEventListener('click', shareWater);
    $$('.cup-choices > button[data-cup]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const cup = Number(btn.dataset.cup);
        const names = { 300: '小茶杯', 500: '標準保溫杯', 750: '大水瓶' };
        setCup(cup, names[cup] || cup + ' cc 杯');
      });
    });
    $('#saveCup').addEventListener('click', function () {
      const cup = Number($('#customCup').value);
      if (!cup || cup < 100 || cup > 2000) {
        toast('請輸入 100 到 2000 之間的容量', true);
        return;
      }
      setCup(Math.round(cup), '自訂杯 ' + Math.round(cup) + ' cc');
    });
    $$('.water-action').forEach(function (btn) {
      btn.addEventListener('click', function () {
        addWater(btn.dataset.water);
      });
    });
    $('#toggleReminder').addEventListener('click', function () {
      setReminder(!state.reminderTimer);
    });
    $('#testReminder').addEventListener('click', reminderFire);

    $('#sosFloatResolve').addEventListener('click', resolveSos);

    $('#modalRoot').addEventListener('click', function (event) {
      if (event.target === this) closeModal();
    });

    $('#scannerOverlay').addEventListener('click', function (event) {
      if (event.target === this) closeScanner();
    });

    desktopQuery.addEventListener('change', function () {
      if (isDesktop() && S && !state.groupId && S.groups.length) {
        state.groupId = S.groups[0].id;
      }
      renderAll();
    });
  }

  /* ---------------- 登入 / 註冊 ---------------- */

  function apiFetch(path, options) {
    /* 純離線免登入模式：停用所有後端 API 呼叫（auth/* 等一律不送出） */
    return Promise.reject(new Error('離線模式：伺服器連線已停用'));
  }

  function setAuthError(message) {
    const el = $('#authError');
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.textContent = message;
    el.hidden = false;
  }

  function showAuthGate() {
    document.body.classList.add('auth-locked');
    $('#authGate').hidden = false;
    window.setTimeout(function () {
      const active = $('.auth-panel:not([hidden]) input, .auth-panel:not([hidden]) button');
      if (active) active.focus();
    }, 60);
  }

  function hideAuthGate() {
    $('#authGate').hidden = true;
    document.body.classList.remove('auth-locked');
    setAuthError('');
  }

  function switchAuthTab(tab) {
    if (['elder', 'family', 'chief'].indexOf(tab) < 0) tab = 'elder';
    state.authTab = tab;
    $$('.auth-tab').forEach(function (btn) {
      const active = btn.dataset.authTab === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    $$('.auth-panel').forEach(function (panel) {
      panel.hidden = panel.dataset.authPanel !== tab;
    });
    setAuthError('');
  }

  function setFamilyMode(mode) {
    state.familyMode = mode === 'register' ? 'register' : 'login';
    $$('[data-family-mode]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.familyMode === state.familyMode);
    });
    $('#familyLoginForm').hidden = state.familyMode !== 'login';
    $('#familyRegisterForm').hidden = state.familyMode !== 'register';
    setAuthError('');
  }

  function formValues(form) {
    const values = {};
    new FormData(form).forEach(function (value, key) {
      values[key] = String(value).trim();
    });
    return values;
  }

  function setFormBusy(form, busy, label) {
    const submit = form.querySelector('[type="submit"]');
    if (!submit) return;
    if (busy) {
      submit.dataset.idleLabel = submit.textContent;
      submit.disabled = true;
      submit.textContent = label || '處理中…';
    } else {
      submit.disabled = false;
      if (submit.dataset.idleLabel) submit.textContent = submit.dataset.idleLabel;
    }
  }

  async function handleAuthSuccess(payload, options) {
    const opts = options || {};
    const user = payload.user;
    state.user = user;
    state.token = payload.token || state.token;
    state.demo = Boolean(opts.demo);
    state.role = user.role;
    if (!state.demo) {
      try {
        window.sessionStorage.setItem(AUTH_TOKEN_KEY, state.token);
      } catch (error) {
        /* ignore */
      }
    } else {
      try {
        window.sessionStorage.setItem('lohas-demo-token-' + user.role, state.token);
      } catch (error) {
        /* ignore */
      }
    }
    sync.setToken(state.token);
    applyFont(user.fontPref || window.localStorage.getItem(Keys.font) || 'large', false);
    setRole(user.role, { updateUrl: false });
    hideAuthGate();
    await startApp({ showPin: Boolean(opts.showPin) });
  }

  async function startApp(options) {
    try {
      await sync.init();
      S = sync.state;
      if (isDesktop() && !state.groupId) {
        const first = S.groups.slice().sort(function (a, b) {
          return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
        })[0];
        if (first) state.groupId = first.id;
      }
      if (!syncBound) {
        syncBound = true;
        sync.onState(function (nextState, mode) {
          const before = S;
          S = nextState;
          const sosJustStarted =
            S.sos && S.sos.active && (!before || !before.sos || !before.sos.active);
          if (sosJustStarted) {
            const sosGroup = S.groups.find(function (group) {
              return group.messages.some(function (message) {
                return message.type === 'sos' && message.sos && !message.sos.resolved;
              });
            });
            if (sosGroup) state.groupId = sosGroup.id;
            if (state.tab !== 'chat') setTab('chat');
          }
          if (before && mode === 'local' && before.water && S.water.cc > before.water.cc &&
            S.water.cc >= S.water.target && !before.water.bonusClaimed) {
            confetti();
          }
          if (state.groupId) {
            const group = currentGroup();
            if (!group) state.groupId = null;
            else if (state.tab === 'chat') markRead(group);
          }
          renderAll();
        });
      }
      renderAll();
      if (options && options.showPin) {
        window.setTimeout(openMyPin, 320);
      }
    } catch (error) {
      console.error(error);
      toast('載入失敗，請重新整理', true);
    }
  }

  async function logout() {
    /* 純離線免登入模式：沒有後端帳號可登出 */
    try {
      window.sessionStorage.removeItem(AUTH_TOKEN_KEY);
    } catch (error) {
      /* ignore */
    }
    if (sync.es) {
      sync.es.close();
      sync.es = null;
    }
    sync.setToken(null);
    state.user = null;
    state.token = null;
    state.groupId = null;
    S = null;
    if (state.tab !== 'chat') setTab('chat');
    /* 離線模式沒有其他帳號，直接回到本機預設長輩畫面 */
    hideAuthGate();
    await startOfflineElder();
    toast('已登出');
  }

  async function openMyPin() {
    if (!state.user) return;
    if (!state.user.pairingPin) {
      try {
        const me = await apiFetch('auth/me', { token: state.token });
        state.user = me.user;
      } catch (error) {
        toast(error.message || '無法取得連結碼', true);
        return;
      }
    }
    const pin = state.user.pairingPin;
    const html =
      '<div class="pin-modal">' +
      '<span class="eyebrow">FAMILY LINK CODE</span>' +
      '<h3>我的專屬連結碼</h3>' +
      '<p class="modal-sub">把這 6 位數字給家人，他們就能加入您的家庭群組。</p>' +
      '<div class="pin-display" aria-label="連結碼 ' + escapeHtml(pin) + '">' + formatPin(pin) + '</div>' +
      '<p class="pin-note">' + escapeHtml(state.user.displayName) + ' · ' + escapeHtml(state.user.village) + '</p>' +
      '<div class="modal-actions">' +
      '<button type="button" class="modal-cancel" data-close-modal>關閉</button>' +
      '<button type="button" class="modal-confirm" id="copyPinBtn">複製連結碼</button>' +
      '</div></div>';
    const root = openModal(html);
    $('[data-close-modal]', root).addEventListener('click', closeModal);
    $('#copyPinBtn').addEventListener('click', function () {
      const text = String(pin);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          toast('已複製連結碼 ' + formatPin(pin));
        }).catch(function () {
          toast('連結碼：' + formatPin(pin));
        });
      } else {
        toast('連結碼：' + formatPin(pin));
      }
    });
  }

  function openLinkPin() {
    if (!state.user || state.user.role !== 'family') return;
    const root = openModal(
      '<div class="pin-modal">' +
        '<span class="eyebrow">LINK AN ELDER</span>' +
        '<h3>連結長輩</h3>' +
        '<p class="modal-sub">請輸入長輩「我的連結碼」中的 6 位數字。</p>' +
        '<form class="modal-form pin-form">' +
        '<div class="modal-field"><label for="linkPinInput">6 位數連結碼</label>' +
        '<input id="linkPinInput" name="pin" type="text" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="one-time-code" required /></div>' +
        '<div class="modal-actions"><button type="button" class="modal-cancel" data-close-modal>取消</button>' +
        '<button type="submit" class="modal-confirm">確認連結</button></div></form></div>'
    );
    $('[data-close-modal]', root).addEventListener('click', closeModal);
    const form = $('.pin-form', root);
    const input = $('#linkPinInput', root);
    input.focus();
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      const pin = input.value.replace(/\D/g, '');
      if (pin.length !== 6) {
        toast('請輸入 6 位數連結碼', true);
        return;
      }
      setFormBusy(form, true, '連結中…');
      try {
        const data = await apiFetch('auth/link', {
          method: 'POST',
          token: state.token,
          body: { pin: pin }
        });
        S = Core.normalize(data.state);
        sync.state = S;
        closeModal();
        const group = S.groups.find(function (g) {
          return g.name.indexOf(data.elder.displayName) >= 0;
        });
        if (group) state.groupId = group.id;
        renderAll();
        toast('已連結 ' + data.elder.displayName + '，可以開始聊天了');
        speakText('已連結 ' + data.elder.displayName + '，可以開始聊天了。');
      } catch (error) {
        setFormBusy(form, false);
        toast(error.message || '連結失敗', true);
      }
    });
  }

  async function openExploreGroups() {
    let data;
    try {
      data = await apiFetch('community/groups', { token: state.token });
    } catch (error) {
      toast(error.message || '無法取得村里群組', true);
      return;
    }
    const groups = data.groups || [];
    const html =
      '<div class="explore-modal">' +
      '<span class="eyebrow">VILLAGE GROUPS</span>' +
      '<h3>探索村里群組</h3>' +
      '<p class="modal-sub">' + escapeHtml(state.user.village) + ' 的社區群組，點一下就能加入。</p>' +
      '<div class="explore-list">' +
      (groups.length
        ? groups
            .map(function (group) {
              return (
                '<div class="explore-item">' +
                '<span class="explore-icon">' + escapeHtml(group.icon || '💬') + '</span>' +
                '<span class="explore-copy"><strong>' + escapeHtml(group.name) + '</strong>' +
                '<small>' + group.memberCount + ' 位成員 · ' +
                (group.type === 'village' ? '村里廣播' : '社區群組') + '</small></span>' +
                '<button type="button" class="explore-join" data-join-group="' + escapeHtml(group.id) + '">加入</button>' +
                '</div>'
              );
            })
            .join('')
        : '<p class="soft-note">目前沒有其他村里群組，之后里長建立後會出現在這裡。</p>') +
      '</div>' +
      '<div class="modal-actions"><button type="button" class="modal-cancel" data-close-modal>關閉</button></div></div>';
    const root = openModal(html);
    $('[data-close-modal]', root).addEventListener('click', closeModal);
    $$('[data-join-group]', root).forEach(function (btn) {
      btn.addEventListener('click', async function () {
        btn.disabled = true;
        btn.textContent = '加入中…';
        try {
          const result = await apiFetch(
            'community/groups/' + encodeURIComponent(btn.dataset.joinGroup) + '/join',
            { method: 'POST', token: state.token, body: {} }
          );
          S = Core.normalize(result.state);
          sync.state = S;
          closeModal();
          renderAll();
          toast('已加入群組');
        } catch (error) {
          btn.disabled = false;
          btn.textContent = '加入';
          toast(error.message || '加入失敗', true);
        }
      });
    });
  }



  /* ---------------- 啟動 ---------------- */

  /* ---------------- 純離線免登入模式 ---------------- */

  /* 本機預設長輩身分：不登入、不連線，直接進入長輩畫面 */
  const OFFLINE_ELDER = {
    id: 'local-elder',
    displayName: '林阿公',
    role: 'elder',
    village: '幸福里',
    pairingPin: '123456',
    avatar: 'elder'
  };

  function readStoredFont() {
    try {
      return window.localStorage.getItem(Keys.font) || 'large';
    } catch (error) {
      return 'large';
    }
  }

  async function startOfflineElder() {
    state.user = Object.assign({}, OFFLINE_ELDER);
    state.user.fontPref = readStoredFont();
    state.token = null;
    state.demo = false;
    state.role = 'elder';
    sync.setToken(null);
    applyFont(state.user.fontPref, false);
    setRole('elder', { updateUrl: false });
    hideAuthGate();
    await startApp({ showPin: false });
  }

  async function boot() {
    loadRead();
    initFont();
    bindStatic();
    Game.init();
    setTab('chat');
    /* 免登入：啟動時自動隱藏「開始使用」登入遮罩 */
    hideAuthGate();
    await startOfflineElder();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
