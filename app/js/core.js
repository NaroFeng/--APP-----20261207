(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LohasCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ROLE_NAMES = { elder: '林阿公', family: '佳儒', chief: '里長伯' };
  const MAX_MESSAGES = 240;

  const MEDICINE_PRESETS = {
    amlodipine: {
      kind: 'amlodipine',
      name: '脈優錠 5mg',
      short: '高血壓',
      dose: '每次 1 顆',
      times: '早餐後 1 次',
      warning: '可能頭暈、腳踝水腫；起身請放慢，避免突然站立。',
      note: '血壓藥請每天固定時間服用，不可自行停藥。'
    },
    metformin: {
      kind: 'metformin',
      name: '伏糖錠 500mg',
      short: '糖尿病',
      dose: '每次 1 顆',
      times: '早晚飯後各 1 次',
      warning: '可能腸胃不適；請配溫開水，不要空腹服用。',
      note: '若忘記服藥，請依醫師指示補服，不要一次吃兩倍。'
    }
  };

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function todayKey(date) {
    const d = date ? new Date(date) : new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function uid(prefix) {
    return (
      (prefix || 'id') +
      '-' +
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2, 7)
    );
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function defaultState() {
    const now = nowISO();
    return {
      version: 1,
      revision: 1,
      coins: 8,
      water: {
        date: todayKey(),
        cc: 600,
        target: 2000,
        cup: 500,
        cupName: '標準保溫杯',
        bonusClaimed: false,
        history: [500, 100]
      },
      sos: {
        active: false,
        location: '',
        at: null,
        by: '',
        resolvedAt: null,
        resolvedBy: ''
      },
      groups: [
        {
          id: 'g-family',
          name: '我們這一家',
          icon: '🏠',
          members: ['林阿公', '佳儒', '里長伯'],
          createdAt: now,
          updatedAt: now,
          messages: [
            {
              id: 'm-seed-1',
              type: 'text',
              sender: 'family',
              senderName: '佳儒',
              text: '阿公早安！今天天氣涼，出門記得穿外套。',
              at: now
            },
            {
              id: 'm-seed-2',
              type: 'reminder',
              sender: 'family',
              senderName: '佳儒',
              text: '飯後配一杯溫開水，慢慢來。',
              at: now,
              reminder: { title: '吃降血壓藥', time: '14:00', doneBy: [], done: false }
            },
            {
              id: 'm-seed-3',
              type: 'activity',
              sender: 'chief',
              senderName: '里長伯',
              text: '歡迎大家一起來吃飯、聊聊天。',
              at: now,
              activity: {
                title: '社區共餐報名',
                time: '12/08（一）11:30',
                place: '幸福里活動中心',
                joinedBy: ['陳阿嬤']
              }
            }
          ]
        },
        {
          id: 'g-village',
          name: '幸福里村長廣播',
          icon: '📢',
          members: ['林阿公', '佳儒', '里長伯', '陳阿嬤', '王奶奶'],
          createdAt: now,
          updatedAt: now,
          messages: [
            {
              id: 'm-seed-5',
              type: 'text',
              sender: 'chief',
              senderName: '里長伯',
              text: '幸福里鄉親早安！下午三點在福安宮前有免費量血壓，志工會在那裡等大家。',
              at: now
            },
            {
              id: 'm-seed-6',
              type: 'activity',
              sender: 'chief',
              senderName: '里長伯',
              text: '一起動一動，身體更勇健。',
              at: now,
              activity: {
                title: '長青運動班',
                time: '每週三 09:00',
                place: '活動中心二樓',
                joinedBy: []
              }
            }
          ]
        }
      ],
      updatedAt: now
    };
  }

  function normalizeCards(message) {
    if (!message || typeof message !== 'object') return message;
    if (message.type === 'reminder') {
      const r = message.reminder && typeof message.reminder === 'object' ? message.reminder : {};
      message.reminder = {
        title: String(r.title || '吃藥提醒').slice(0, 60),
        time: String(r.time || '').slice(0, 40),
        doneBy: Array.isArray(r.doneBy) ? r.doneBy.map(String) : [],
        done: Boolean(r.done)
      };
    }
    if (message.type === 'activity') {
      const a = message.activity && typeof message.activity === 'object' ? message.activity : {};
      message.activity = {
        title: String(a.title || '社區公告').slice(0, 60),
        time: String(a.time || '').slice(0, 40),
        place: String(a.place || '').slice(0, 60),
        joinedBy: Array.isArray(a.joinedBy) ? a.joinedBy.map(String) : []
      };
    }
    if (message.type === 'sos') {
      const s = message.sos && typeof message.sos === 'object' ? message.sos : {};
      message.sos = {
        location: String(s.location || message.sosLocation || '幸福里福安宮前'),
        at: s.at || message.at || null,
        resolved: Boolean(s.resolved),
        resolvedBy: String(s.resolvedBy || '')
      };
    }
    if (message.type === 'water') {
      const w = message.water && typeof message.water === 'object' ? message.water : {};
      message.water = {
        cc: Math.max(0, Math.round(Number(w.cc) || 0)),
        target: Math.max(1, Math.round(Number(w.target) || 2000))
      };
    }
    if (message.type === 'medicine') {
      const m = message.medicine && typeof message.medicine === 'object' ? message.medicine : {};
      const preset = MEDICINE_PRESETS[m.kind] || MEDICINE_PRESETS.amlodipine;
      message.medicine = {
        kind: preset.kind,
        name: preset.name,
        short: preset.short,
        dose: preset.dose,
        times: preset.times,
        warning: preset.warning,
        note: preset.note
      };
    }
    if (message.type === 'voice') {
      message.voiceSeconds = Math.max(1, Math.min(600, Math.round(Number(message.voiceSeconds) || 2)));
      const wave = Array.isArray(message.waveform) ? message.waveform : [];
      message.waveform = wave
        .slice(0, 32)
        .map(function (value) {
          return Math.max(12, Math.min(100, Math.round(Number(value) || 40)));
        });
      if (!message.waveform.length) {
        message.waveform = [28, 52, 76, 44, 88, 62, 36, 70, 94, 58, 40, 78, 54, 84, 46, 66];
      }
    }
    if (message.type === 'score') {
      message.score = Math.max(0, Math.round(Number(message.score) || 0));
      message.win = Boolean(message.win);
    }
    return message;
  }

  function normalize(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return defaultState();
    }

    state.version = 1;
    state.revision = Math.max(1, parseInt(state.revision, 10) || 1);
    state.coins = Math.max(0, Math.round(Number(state.coins) || 0));

    if (!Array.isArray(state.groups)) state.groups = [];
    state.groups = state.groups
      .filter(function (group) {
        return group && typeof group === 'object' && group.id && group.name;
      })
      .map(function (group) {
        group.icon = String(group.icon || '💬').slice(0, 4);
        group.name = String(group.name).slice(0, 40);
        group.members = Array.isArray(group.members) ? group.members.map(String) : [];
        group.messages = Array.isArray(group.messages) ? group.messages : [];
        group.messages = group.messages
          .filter(function (m) {
            return m && typeof m === 'object';
          })
          .slice(-MAX_MESSAGES)
          .map(function (m) {
            m.id = String(m.id || uid('m'));
            m.type = String(m.type || 'text');
            m.sender = String(m.sender || 'system');
            m.senderName = String(m.senderName || ROLE_NAMES[m.sender] || '系統');
            m.text = String(m.text || '').slice(0, 2000);
            m.at = m.at || nowISO();
            return normalizeCards(m);
          });
        if (!group.updatedAt) {
          const last = group.messages[group.messages.length - 1];
          group.updatedAt = last ? last.at : nowISO();
        }
        return group;
      });

    const today = todayKey();
    if (!state.water || typeof state.water !== 'object') {
      state.water = defaultState().water;
    } else {
      const water = state.water;
      water.target = Math.max(200, Math.round(Number(water.target) || 2000));
      water.cup = Math.max(100, Math.round(Number(water.cup) || 500));
      water.cupName = String(water.cupName || '標準保溫杯').slice(0, 30);
      water.cc = Math.max(0, Math.round(Number(water.cc) || 0));
      water.history = Array.isArray(water.history)
        ? water.history.map(function (n) {
            return Math.max(0, Math.round(Number(n) || 0));
          })
        : [];
      water.bonusClaimed = Boolean(water.bonusClaimed);
      if (!water.date) {
        water.date = today;
      } else if (water.date !== today) {
        water.date = today;
        water.cc = 0;
        water.history = [];
        water.bonusClaimed = false;
      }
    }

    if (!state.sos || typeof state.sos !== 'object') {
      state.sos = {
        active: false,
        location: '',
        at: null,
        by: '',
        resolvedAt: null,
        resolvedBy: ''
      };
    } else {
      state.sos.active = Boolean(state.sos.active);
      state.sos.location = String(state.sos.location || '');
      state.sos.by = String(state.sos.by || '');
      state.sos.resolvedBy = String(state.sos.resolvedBy || '');
    }

    if (!state.updatedAt) state.updatedAt = nowISO();
    return state;
  }

  function findGroup(state, groupId) {
    return state.groups.find(function (group) {
      return group.id === groupId;
    });
  }

  function findMessage(state, messageId) {
    for (let i = 0; i < state.groups.length; i += 1) {
      const found = state.groups[i].messages.find(function (message) {
        return message.id === messageId;
      });
      if (found) return found;
    }
    return null;
  }

  function appendMessage(state, groupId, input) {
    const group = findGroup(state, groupId);
    if (!group) return null;
    const message = normalizeCards(
      Object.assign(
        {
          id: uid('m'),
          type: 'text',
          sender: 'system',
          senderName: '系統',
          text: '',
          at: nowISO()
        },
        input || {}
      )
    );
    message.id = String(message.id || uid('m'));
    message.at = message.at || nowISO();
    group.messages.push(message);
    if (group.messages.length > MAX_MESSAGES) {
      group.messages = group.messages.slice(-MAX_MESSAGES);
    }
    group.updatedAt = message.at;
    return message;
  }

  function award(state, amount, reason) {
    const points = Math.round(Number(amount) || 0);
    state.coins = Math.max(0, state.coins + points);
    state.lastAward = {
      amount: points,
      reason: String(reason || '').slice(0, 60),
      at: nowISO()
    };
    return state.coins;
  }

  function familyGroup(state) {
    return findGroup(state, 'g-family') || state.groups[0] || null;
  }

  function apply(state, action) {
    if (!state) state = defaultState();
    normalize(state);
    const a = action || {};
    const type = a.type;

    if (type === 'reset') {
      const next = normalize(clone(a.seed || defaultState()));
      next.revision = Math.max(1, (parseInt(state.revision, 10) || 1) + 1);
      next.updatedAt = nowISO();
      return next;
    }

    if (type === 'message') {
      const group = findGroup(state, a.groupId);
      if (!group) throw new Error('找不到這個群組');
      const input = Object.assign({}, a.message || {});
      if (!input.sender) input.sender = a.actor && a.actor.role ? a.actor.role : 'system';
      if (!input.senderName) {
        input.senderName =
          (a.actor && a.actor.name) || ROLE_NAMES[input.sender] || '系統';
      }
      input.text = String(input.text || '').slice(0, 2000);
      if (input.type === 'photo' && input.photo) {
        input.photo = String(input.photo).slice(0, 4 * 1024 * 1024);
      }
      normalizeCards(input);
      const message = appendMessage(state, group.id, input);
      if (group.members && input.senderName && group.members.indexOf(input.senderName) < 0) {
        group.members.push(input.senderName);
      }
      state.lastMessageId = message.id;
    } else if (type === 'group') {
      const actor = a.actor || {};
      const name = String(a.name || '').trim().slice(0, 40);
      if (!name) throw new Error('請輸入群組名稱');
      if (
        state.groups.some(function (group) {
          return group.name === name;
        })
      ) {
        throw new Error('已經有同名群組了');
      }
      const members = Array.isArray(a.members)
        ? a.members
            .map(function (m) {
              return String(m).trim();
            })
            .filter(Boolean)
        : [];
      const creator = actor.name || ROLE_NAMES[actor.role] || '家人';
      if (members.indexOf(creator) < 0) members.unshift(creator);
      const group = {
        id: uid('g'),
        name: name,
        icon: String(a.icon || '💬').slice(0, 4),
        members: members.slice(0, 30),
        createdAt: nowISO(),
        updatedAt: nowISO(),
        messages: []
      };
      state.groups.push(group);
      appendMessage(state, group.id, {
        type: 'system',
        sender: 'system',
        senderName: '系統',
        text: creator + ' 建立了「' + name + '」群組，大家可以開始聊天了。'
      });
      state.lastGroupId = group.id;
    } else if (type === 'cardAction') {
      const message = findMessage(state, a.messageId);
      if (!message) throw new Error('找不到這張卡片');
      const actor = a.actor || {};
      const actorName = actor.name || ROLE_NAMES[actor.role] || '家人';
      if (a.action === 'reminder-done') {
        if (!message.reminder) throw new Error('這不是提醒卡');
        if (message.reminder.doneBy.indexOf(actorName) < 0) {
          message.reminder.doneBy.push(actorName);
        }
        message.reminder.done = true;
        if (actor.role === 'elder' && !message.reminder.coinAwarded) {
          award(state, 5, '完成吃藥提醒');
          message.reminder.coinAwarded = true;
        }
      } else if (a.action === 'join') {
        if (!message.activity) throw new Error('這不是活動卡');
        if (message.activity.joinedBy.indexOf(actorName) < 0) {
          message.activity.joinedBy.push(actorName);
        }
      } else if (a.action === 'medicine-switch') {
        const preset = MEDICINE_PRESETS[a.kind];
        if (!preset) throw new Error('找不到這筆藥品資料');
        if (!message.medicine) throw new Error('這不是藥袋解讀卡');
        message.medicine = clone(preset);
      } else if (a.action === 'sos-resolve') {
        state.sos.active = false;
        state.sos.resolvedAt = nowISO();
        state.sos.resolvedBy = actorName;
        if (message.type === 'sos' && message.sos) {
          message.sos.resolved = true;
          message.sos.resolvedBy = actorName;
        }
      } else {
        throw new Error('不支援的卡片動作');
      }
    } else if (type === 'sos') {
      const actor = a.actor || {};
      const location = String(a.location || '幸福里福安宮前').slice(0, 80);
      const at = nowISO();
      state.sos = {
        active: true,
        location: location,
        at: at,
        by: actor.name || ROLE_NAMES.elder,
        resolvedAt: null,
        resolvedBy: ''
      };
      const group = familyGroup(state);
      if (group) {
        appendMessage(state, group.id, {
          type: 'sos',
          sender: 'elder',
          senderName: actor.name || ROLE_NAMES.elder,
          text: '🚨 緊急求助，請家人盡快聯絡我！',
          at: at,
          sos: { location: location, at: at, resolved: false, resolvedBy: '' }
        });
      }
    } else if (type === 'sosResolve') {
      const actor = a.actor || {};
      state.sos.active = false;
      state.sos.resolvedAt = nowISO();
      state.sos.resolvedBy = actor.name || ROLE_NAMES.family;
      state.groups.forEach(function (group) {
        group.messages.forEach(function (message) {
          if (message.type === 'sos' && message.sos && !message.sos.resolved) {
            message.sos.resolved = true;
            message.sos.resolvedBy = state.sos.resolvedBy;
          }
        });
      });
    } else if (type === 'water') {
      const water = state.water;
      if (a.op === 'settings') {
        water.cup = Math.max(100, Math.min(2000, Math.round(Number(a.cup) || water.cup)));
        water.cupName = String(a.cupName || water.cupName).slice(0, 30);
        water.target = Math.max(200, Math.min(6000, Math.round(Number(a.target) || water.target)));
      } else if (a.op === 'undo') {
        const last = water.history.pop();
        water.cc = Math.max(0, water.cc - (last || 0));
      } else if (a.op === 'share') {
        const group = familyGroup(state);
        if (group) {
          appendMessage(state, group.id, {
            type: 'water',
            sender: 'elder',
            senderName: ROLE_NAMES.elder,
            text: '📤 分享我的喝水進度',
            water: { cc: water.cc, target: water.target }
          });
        }
      } else {
        const amount = Math.max(1, Math.min(3000, Math.round(Number(a.amount) || 0)));
        water.cc += amount;
        water.history.push(amount);
        if (water.history.length > 80) water.history = water.history.slice(-80);
        if (water.cc >= water.target && !water.bonusClaimed) {
          water.bonusClaimed = true;
          award(state, 15, '今日喝水達標');
          const group = familyGroup(state);
          if (group) {
            appendMessage(state, group.id, {
              type: 'water',
              sender: 'elder',
              senderName: ROLE_NAMES.elder,
              text: '🎉 我今天喝水達標了，跟家人報平安！',
              water: { cc: water.cc, target: water.target }
            });
          }
        }
      }
    } else if (type === 'coins') {
      award(state, a.amount, a.reason);
    } else if (type !== 'noop') {
      throw new Error('不支援的操作');
    }

    state.revision = Math.max(1, (parseInt(state.revision, 10) || 1) + 1);
    state.updatedAt = nowISO();
    return state;
  }

  return {
    ROLE_NAMES: ROLE_NAMES,
    MEDICINE_PRESETS: MEDICINE_PRESETS,
    todayKey: todayKey,
    nowISO: nowISO,
    uid: uid,
    clone: clone,
    defaultState: defaultState,
    normalize: normalize,
    normalizeCards: normalizeCards,
    apply: apply,
    appendMessage: appendMessage,
    findMessage: findMessage,
    award: award
  };
});
