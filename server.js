'use strict';

/**
 * 樂活在地通｜SQLite 即時同步伺服器
 * ------------------------------------------------------------
 * - 靜態網站：官網 index.html、landing/、assets/、app/
 * - 資料庫：data/lohas.db（Node 24 內建 node:sqlite）
 * - 驗證：scrypt 加鹽密碼雜湊 + DB session token
 * - REST API：/api/state、/api/messages、/api/groups、/api/cards/:id/action、
 *              /api/sos、/api/sos/resolve、/api/water、/api/coins、/api/reset
 * - 會員 API：/api/auth/*、/api/community/*
 * - 即時同步：/api/events（Server-Sent Events）
 */

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const Core = require('./app/js/core.js');

let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch (error) {
  console.error('此 Node.js 版本不支援 node:sqlite，請升級到 Node.js 22.5 以上。');
  process.exit(1);
}

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'lohas.db');
const SEED_PATH = path.join(DATA_DIR, 'seed.json');
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 6 * 1024 * 1024;
const DEFAULT_VILLAGE = '幸福里';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const NO_CACHE_EXTENSIONS = new Set(['.html', '.js', '.css', '.json', '.webmanifest']);

/* =========================================================
   SQLite
   ========================================================= */

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE,
    password_hash TEXT,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('elder', 'family', 'chief')),
    village TEXT NOT NULL DEFAULT '幸福里',
    avatar TEXT,
    pairing_pin TEXT UNIQUE,
    font_pref TEXT NOT NULL DEFAULT 'large',
    coins INTEGER NOT NULL DEFAULT 0,
    water_target INTEGER NOT NULL DEFAULT 2000,
    water_cup INTEGER NOT NULL DEFAULT 500,
    water_cup_name TEXT NOT NULL DEFAULT '標準保溫杯',
    water_bonus_date TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS elder_family_links (
    elder_id TEXT NOT NULL,
    family_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (elder_id, family_id)
  );

  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '💬',
    type TEXT NOT NULL CHECK (type IN ('family', 'village', 'custom')),
    village TEXT NOT NULL DEFAULT '幸福里',
    elder_owner_id TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS group_members (
    group_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    sender_id TEXT,
    msg_type TEXT NOT NULL DEFAULT 'text',
    content TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS card_actions (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS water_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    amount_cc INTEGER NOT NULL,
    log_date TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS game_scores (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    quiz_correct INTEGER NOT NULL DEFAULT 0,
    coins_earned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sos_events (
    id TEXT PRIMARY KEY,
    elder_id TEXT NOT NULL,
    group_id TEXT,
    location TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    resolved_at TEXT,
    resolved_by TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_messages_group ON messages (group_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_water_user_date ON water_logs (user_id, log_date);
  CREATE INDEX IF NOT EXISTS idx_members_user ON group_members (user_id);
`);

/* ---------------- helpers ---------------- */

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
  return (prefix || 'id') + '-' + crypto.randomUUID();
}

function getMeta(key, fallback) {
  const row = db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setMeta(key, value) {
  db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}

function revision() {
  return Math.max(1, parseInt(getMeta('revision', '1'), 10) || 1);
}

function bumpRevision() {
  const next = revision() + 1;
  setMeta('revision', next);
  setMeta('updatedAt', nowISO());
  return next;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  if (!stored || String(stored).indexOf(':') < 0) return false;
  const parts = String(stored).split(':');
  try {
    const expected = Buffer.from(parts[1], 'hex');
    const actual = crypto.scryptSync(String(password), parts[0], expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (error) {
    return false;
  }
}

function transaction(fn) {
  db.exec('BEGIN');
  try {
    fn();
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch (rollbackError) {
      /* ignore */
    }
    throw error;
  }
}

function userById(id) {
  return id ? db.prepare('SELECT * FROM users WHERE id = ?').get(id) : null;
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username || null,
    displayName: user.display_name,
    role: user.role,
    village: user.village,
    avatar: user.avatar || user.role,
    pairingPin: user.pairing_pin || null,
    fontPref: user.font_pref || 'large',
    coins: user.coins || 0,
    createdAt: user.created_at
  };
}

function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    nowISO()
  );
  return token;
}

function userFromToken(token) {
  if (!token) return null;
  const row = db
    .prepare(
      'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
    )
    .get(String(token));
  return row || null;
}

function uniquePin() {
  for (let i = 0; i < 60; i += 1) {
    const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const exists = db.prepare('SELECT 1 FROM users WHERE pairing_pin = ?').get(pin);
    if (!exists) return pin;
  }
  throw new Error('暫時無法產生連結碼，請再試一次');
}

/* ---------------- seed ---------------- */

function insertUser(row) {
  db.prepare(
    `INSERT INTO users
      (id, username, password_hash, display_name, role, village, avatar, pairing_pin,
       font_pref, coins, water_target, water_cup, water_cup_name, water_bonus_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    row.id,
    row.username || null,
    row.password_hash || null,
    row.display_name,
    row.role,
    row.village || DEFAULT_VILLAGE,
    row.avatar || row.role,
    row.pairing_pin || null,
    row.font_pref || 'large',
    Number(row.coins || 0),
    Number(row.water_target || 2000),
    Number(row.water_cup || 500),
    row.water_cup_name || '標準保溫杯',
    row.water_bonus_date || null,
    row.created_at || nowISO()
  );
}

function insertGroup(row) {
  db.prepare(
    `INSERT INTO groups (id, name, icon, type, village, elder_owner_id, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    row.id,
    row.name,
    row.icon || '💬',
    row.type,
    row.village || DEFAULT_VILLAGE,
    row.elder_owner_id || null,
    row.created_by || null,
    row.created_at || nowISO()
  );
}

function addMember(groupId, userId, at) {
  if (!groupId || !userId) return;
  db.prepare(
    'INSERT OR IGNORE INTO group_members (group_id, user_id, joined_at) VALUES (?, ?, ?)'
  ).run(groupId, userId, at || nowISO());
}

function insertLink(elderId, familyId) {
  db.prepare(
    'INSERT OR IGNORE INTO elder_family_links (elder_id, family_id, created_at) VALUES (?, ?, ?)'
  ).run(elderId, familyId, nowISO());
}

function insertMessageRow(row) {
  db.prepare(
    `INSERT INTO messages (id, group_id, sender_id, msg_type, content, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    row.id,
    row.group_id,
    row.sender_id || null,
    row.msg_type || 'text',
    String(row.content || '').slice(0, 2000),
    JSON.stringify(row.payload || {}),
    row.created_at || nowISO()
  );
}

function clearContent() {
  [
    'card_actions',
    'messages',
    'group_members',
    'water_logs',
    'game_scores',
    'sos_events',
    'elder_family_links',
    'groups',
    'users',
    'app_meta'
  ].forEach(function (table) {
    db.exec('DELETE FROM ' + table);
  });
  // sessions 保留，讓展示中的登入狀態在重設後仍然有效（種子使用者 ID 不變）。
}

function seedDatabase(options) {
  const opts = options || {};
  transaction(function () {
    clearContent();
    const now = nowISO();

    insertUser({
      id: 'u-elder',
      display_name: '林阿公',
      role: 'elder',
      village: '幸福里',
      avatar: 'elder',
      pairing_pin: '123456',
      coins: 8,
      created_at: '2026-12-01T08:00:00.000Z'
    });
    insertUser({
      id: 'u-chen',
      display_name: '陳阿嬤',
      role: 'elder',
      village: '幸福里',
      avatar: 'elder',
      pairing_pin: '654321',
      coins: 3,
      created_at: '2026-12-01T08:10:00.000Z'
    });
    insertUser({
      id: 'u-family',
      username: 'family',
      password_hash: hashPassword('1234'),
      display_name: '佳儒',
      role: 'family',
      village: '幸福里',
      avatar: 'family',
      created_at: '2026-12-01T08:20:00.000Z'
    });
    insertUser({
      id: 'u-chief',
      username: 'chief',
      password_hash: hashPassword('1234'),
      display_name: '里長伯',
      role: 'chief',
      village: '幸福里',
      avatar: 'chief',
      created_at: '2026-12-01T08:30:00.000Z'
    });

    insertLink('u-elder', 'u-family');
    insertLink('u-chen', 'u-family');

    insertGroup({
      id: 'g-family',
      name: '我們這一家',
      icon: '🏠',
      type: 'family',
      village: '幸福里',
      elder_owner_id: 'u-elder',
      created_by: 'u-elder',
      created_at: '2026-12-01T08:00:00.000Z'
    });
    addMember('g-family', 'u-elder', '2026-12-01T08:00:00.000Z');
    addMember('g-family', 'u-family', '2026-12-01T08:20:00.000Z');
    addMember('g-family', 'u-chief', '2026-12-01T08:30:00.000Z');

    insertGroup({
      id: 'g-village',
      name: '幸福里村長廣播',
      icon: '📢',
      type: 'village',
      village: '幸福里',
      created_by: 'u-chief',
      created_at: '2026-12-01T08:00:00.000Z'
    });
    addMember('g-village', 'u-elder', '2026-12-01T08:00:00.000Z');
    addMember('g-village', 'u-chen', '2026-12-01T08:10:00.000Z');
    addMember('g-village', 'u-family', '2026-12-01T08:20:00.000Z');
    addMember('g-village', 'u-chief', '2026-12-01T08:30:00.000Z');

    insertGroup({
      id: 'g-chen-family',
      name: '陳阿嬤的家',
      icon: '🏠',
      type: 'family',
      village: '幸福里',
      elder_owner_id: 'u-chen',
      created_by: 'u-chen',
      created_at: '2026-12-01T08:10:00.000Z'
    });
    addMember('g-chen-family', 'u-chen', '2026-12-01T08:10:00.000Z');
    addMember('g-chen-family', 'u-family', '2026-12-01T08:20:00.000Z');

    const messages = [
      {
        id: 'm-seed-1',
        group_id: 'g-family',
        sender_id: 'u-family',
        msg_type: 'text',
        content: '阿公早安！今天天氣涼，出門記得穿外套。',
        created_at: '2026-12-05T07:30:00.000Z'
      },
      {
        id: 'm-seed-2',
        group_id: 'g-family',
        sender_id: 'u-family',
        msg_type: 'reminder',
        content: '飯後配一杯溫開水，慢慢來。',
        payload: {
          reminder: { title: '吃降血壓藥', time: '14:00', doneBy: [], done: false }
        },
        created_at: '2026-12-05T07:32:00.000Z'
      },
      {
        id: 'm-seed-3',
        group_id: 'g-family',
        sender_id: 'u-chief',
        msg_type: 'activity',
        content: '歡迎大家一起來吃飯、聊聊天。',
        payload: {
          activity: {
            title: '社區共餐報名',
            time: '12/08（一）11:30',
            place: '幸福里活動中心',
            joinedBy: ['陳阿嬤']
          }
        },
        created_at: '2026-12-05T08:05:00.000Z'
      },
      {
        id: 'm-seed-4',
        group_id: 'g-family',
        sender_id: 'u-elder',
        msg_type: 'text',
        content: '收到了 👍',
        created_at: '2026-12-05T08:10:00.000Z'
      },
      {
        id: 'm-seed-5',
        group_id: 'g-village',
        sender_id: 'u-chief',
        msg_type: 'text',
        content: '幸福里鄉親早安！下午三點在福安宮前有免費量血壓，志工會在那裡等大家。',
        created_at: '2026-12-05T08:40:00.000Z'
      },
      {
        id: 'm-seed-6',
        group_id: 'g-village',
        sender_id: 'u-chief',
        msg_type: 'activity',
        content: '一起動一動，身體更勇健。',
        payload: {
          activity: {
            title: '長青運動班',
            time: '每週三 09:00',
            place: '活動中心二樓',
            joinedBy: []
          }
        },
        created_at: '2026-12-05T09:00:00.000Z'
      }
    ];
    messages.forEach(insertMessageRow);

    const today = todayKey();
    [
      { amount: 500, at: '2026-12-05T06:30:00.000Z' },
      { amount: 100, at: '2026-12-05T07:10:00.000Z' }
    ].forEach(function (entry) {
      db.prepare(
        'INSERT INTO water_logs (id, user_id, amount_cc, log_date, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(uid('w'), 'u-elder', entry.amount, today, entry.at);
    });

    setMeta('revision', opts.keepRevision ? revision() : 1);
    setMeta('updatedAt', now);
    setMeta('seededAt', now);
  });
}

/* ---------------- state projection ---------------- */

function groupMembers(groupId) {
  return db
    .prepare(
      `SELECT u.display_name FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ? ORDER BY gm.joined_at, u.display_name`
    )
    .all(groupId)
    .map(function (row) {
      return row.display_name;
    });
}

function isMember(groupId, userId) {
  return Boolean(
    db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, userId)
  );
}

function groupForUser(groupId, userId) {
  const row = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!row) return null;
  if (!isMember(groupId, userId)) return null;
  return row;
}

function familyGroupForElder(elderId) {
  return db
    .prepare(
      `SELECT g.* FROM groups g
       WHERE g.type = 'family' AND g.elder_owner_id = ?
       ORDER BY g.created_at LIMIT 1`
    )
    .get(elderId);
}

function messageForUser(messageId, userId) {
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
  if (!row) return null;
  if (!isMember(row.group_id, userId)) return null;
  return row;
}

function parsePayload(text) {
  try {
    const value = JSON.parse(text || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch (error) {
    return {};
  }
}

function toMessage(row) {
  const payload = parsePayload(row.payload_json);
  const sender = userById(row.sender_id);
  const message = Object.assign(
    {
      id: row.id,
      type: row.msg_type || 'text',
      sender: sender ? sender.role : 'system',
      senderName: sender ? sender.display_name : '系統',
      senderId: row.sender_id || null,
      text: row.content || '',
      at: row.created_at
    },
    payload
  );
  return Core.normalizeCards(message);
}

function buildStateForUser(user) {
  const groups = db
    .prepare(
      `SELECT g.*,
        (SELECT MAX(m.created_at) FROM messages m WHERE m.group_id = g.id) AS last_at
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = ?
       ORDER BY COALESCE(last_at, g.created_at) DESC`
    )
    .all(user.id)
    .map(function (group) {
      const messages = db
        .prepare(
          `SELECT id FROM messages WHERE group_id = ? ORDER BY created_at ASC`
        )
        .all(group.id)
        .slice(-240)
        .map(function (item) {
          return toMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(item.id));
        });
      return {
        id: group.id,
        name: group.name,
        icon: group.icon || '💬',
        type: group.type,
        village: group.village,
        elderOwnerId: group.elder_owner_id || null,
        members: groupMembers(group.id),
        createdAt: group.created_at,
        updatedAt: group.last_at || group.created_at,
        messages: messages
      };
    });

  const today = todayKey();
  const waterRows = db
    .prepare(
      'SELECT amount_cc FROM water_logs WHERE user_id = ? AND log_date = ? ORDER BY created_at ASC'
    )
    .all(user.id, today);
  const waterHistory = waterRows.map(function (row) {
    return row.amount_cc;
  });
  const waterCc = waterHistory.reduce(function (sum, amount) {
    return sum + amount;
  }, 0);
  const water = {
    date: today,
    cc: waterCc,
    target: user.water_target || 2000,
    cup: user.water_cup || 500,
    cupName: user.water_cup_name || '標準保溫杯',
    bonusClaimed: user.water_bonus_date === today,
    history: waterHistory
  };

  let elderIds = [];
  if (user.role === 'elder') {
    elderIds = [user.id];
  } else if (user.role === 'family') {
    elderIds = db
      .prepare('SELECT elder_id FROM elder_family_links WHERE family_id = ?')
      .all(user.id)
      .map(function (row) {
        return row.elder_id;
      });
  } else if (user.role === 'chief') {
    elderIds = db
      .prepare("SELECT id FROM users WHERE role = 'elder' AND village = ?")
      .all(user.village)
      .map(function (row) {
        return row.id;
      });
  }

  let sos = {
    active: false,
    location: '',
    at: null,
    by: '',
    resolvedAt: null,
    resolvedBy: ''
  };
  if (elderIds.length) {
    const marks = elderIds.map(function () {
      return '?';
    });
    const row = db
      .prepare(
        `SELECT s.*, u.display_name AS elder_name FROM sos_events s
         JOIN users u ON u.id = s.elder_id
         WHERE s.active = 1 AND s.elder_id IN (${marks.join(',')})
         ORDER BY s.created_at DESC LIMIT 1`
      )
      .get(...elderIds);
    if (row) {
      sos = {
        active: true,
        location: row.location || '',
        at: row.created_at,
        by: row.elder_name,
        resolvedAt: row.resolved_at || null,
        resolvedBy: row.resolved_by || ''
      };
    }
  }

  const state = {
    version: 1,
    revision: revision(),
    coins: user.coins || 0,
    water: water,
    sos: sos,
    groups: groups,
    updatedAt: getMeta('updatedAt', nowISO()),
    fontPref: user.font_pref || 'large',
    user: publicUser(user)
  };
  return Core.normalize(state);
}

/* =========================================================
   SSE
   ========================================================= */

const sseClients = new Map();

function writeSSE(res, event, payload) {
  try {
    res.write('event: ' + event + '\n');
    res.write('data: ' + JSON.stringify(payload) + '\n\n');
  } catch (error) {
    sseClients.delete(res);
  }
}

function broadcastAll() {
  sseClients.forEach(function (userId, res) {
    const user = userById(userId);
    if (!user) {
      sseClients.delete(res);
      return;
    }
    writeSSE(res, 'state', { ok: true, state: buildStateForUser(user) });
  });
}

/* =========================================================
   HTTP helpers
   ========================================================= */

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(body);
}

function sendError(res, statusCode, message, extra) {
  sendJson(
    res,
    statusCode,
    Object.assign({ ok: false, error: message }, extra || {})
  );
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('資料太大，請縮小照片後再傳送'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        reject(new Error('資料格式不正確'));
      }
    });
    req.on('error', reject);
  });
}

function tokenFromRequest(req, url) {
  const header = req.headers.authorization || '';
  if (header.indexOf('Bearer ') === 0) return header.slice(7).trim();
  return (url && url.searchParams.get('token')) || '';
}

function userFromRequest(req, url) {
  return userFromToken(tokenFromRequest(req, url));
}

/* =========================================================
   Mutations
   ========================================================= */

function messagePayloadFromInput(input) {
  const payload = {};
  ['photo', 'reminder', 'activity', 'sos', 'water', 'score', 'win'].forEach(function (key) {
    if (input[key] !== undefined) payload[key] = input[key];
  });
  if (input.voiceSeconds !== undefined) payload.voiceSeconds = input.voiceSeconds;
  if (input.waveform !== undefined) payload.waveform = input.waveform;
  if (input.medicine !== undefined) payload.medicine = input.medicine;
  return payload;
}

function appendMessage(user, groupId, input) {
  const group = groupForUser(groupId, user.id);
  if (!group) throw new Error('找不到這個群組，或您不是成員');
  const msgType = String(input.type || 'text');
  const base = {
    id: uid('m'),
    type: msgType,
    sender: user.role,
    senderName: user.display_name,
    senderId: user.id,
    text: String(input.text || '').slice(0, 2000),
    at: nowISO()
  };
  const payload = messagePayloadFromInput(input);
  const normalized = Core.normalizeCards(Object.assign({}, base, payload));
  insertMessageRow({
    id: normalized.id,
    group_id: groupId,
    sender_id: user.id,
    msg_type: normalized.type,
    content: normalized.text,
    payload: payload,
    created_at: normalized.at
  });
  return normalized;
}

function addCoins(userId, amount) {
  const user = userById(userId);
  if (!user) return;
  const next = Math.max(0, Math.round(Number(user.coins || 0) + Number(amount || 0)));
  db.prepare('UPDATE users SET coins = ? WHERE id = ?').run(next, userId);
}

function ensureFamilyGroup(elder) {
  let group = familyGroupForElder(elder.id);
  if (group) return group;
  group = {
    id: uid('g'),
    name: elder.display_name + '的家',
    icon: '🏠',
    type: 'family',
    village: elder.village,
    elder_owner_id: elder.id,
    created_by: elder.id,
    created_at: nowISO()
  };
  insertGroup(group);
  addMember(group.id, elder.id);
  db.prepare(
    'SELECT family_id FROM elder_family_links WHERE elder_id = ?'
  )
    .all(elder.id)
    .forEach(function (row) {
      addMember(group.id, row.family_id);
    });
  return db.prepare('SELECT * FROM groups WHERE id = ?').get(group.id);
}

function ensureVillageGroup(elder) {
  let group = db
    .prepare("SELECT * FROM groups WHERE type = 'village' AND village = ? ORDER BY created_at LIMIT 1")
    .get(elder.village);
  if (!group) {
    group = {
      id: uid('g'),
      name: elder.village + '村里廣播',
      icon: '📢',
      type: 'village',
      village: elder.village,
      elder_owner_id: null,
      created_by: null,
      created_at: nowISO()
    };
    insertGroup(group);
  }
  addMember(group.id, elder.id);
  return group;
}

function resolveSosForUser(user, specificMessageId) {
  let elderIds = [];
  if (user.role === 'elder') {
    elderIds = [user.id];
  } else if (user.role === 'family') {
    elderIds = db
      .prepare('SELECT elder_id FROM elder_family_links WHERE family_id = ?')
      .all(user.id)
      .map(function (row) {
        return row.elder_id;
      });
  } else if (user.role === 'chief') {
    elderIds = db
      .prepare("SELECT id FROM users WHERE role = 'elder' AND village = ?")
      .all(user.village)
      .map(function (row) {
        return row.id;
      });
  }
  if (!elderIds.length) return 0;
  const at = nowISO();
  const marks = elderIds.map(function () {
    return '?';
  });
  const updated = db
    .prepare(
      `UPDATE sos_events SET active = 0, resolved_at = ?, resolved_by = ?
       WHERE active = 1 AND elder_id IN (${marks.join(',')})`
    )
    .run(...[at, user.display_name].concat(elderIds));

  db.prepare("SELECT * FROM messages WHERE msg_type = 'sos'")
    .all()
    .forEach(function (row) {
      if (specificMessageId && row.id !== specificMessageId) return;
      if (elderIds.indexOf(row.sender_id) < 0) return;
      const payload = parsePayload(row.payload_json);
      if (payload.sos && payload.sos.resolved) return;
      payload.sos = Object.assign({}, payload.sos || {}, {
        resolved: true,
        resolvedBy: user.display_name
      });
      db.prepare('UPDATE messages SET payload_json = ? WHERE id = ?').run(
        JSON.stringify(payload),
        row.id
      );
    });
  return updated.changes || 0;
}

function createGroup(user, input) {
  const name = String(input.name || '').trim().slice(0, 40);
  if (!name) throw new Error('請輸入群組名稱');
  const exists = db
    .prepare('SELECT 1 FROM groups WHERE name = ? AND village = ?')
    .get(name, user.village);
  if (exists) throw new Error('這個村里已經有同名群組了');
  const group = {
    id: uid('g'),
    name: name,
    icon: String(input.icon || '💬').slice(0, 8),
    type: 'custom',
    village: user.village,
    elder_owner_id: null,
    created_by: user.id,
    created_at: nowISO()
  };
  insertGroup(group);
  addMember(group.id, user.id);
  const names =
    user.role === 'chief' ? [] : Array.isArray(input.members) ? input.members : [];
  names.forEach(function (nameValue) {
    const display = String(nameValue || '').trim();
    if (!display) return;
    const member = db
      .prepare('SELECT * FROM users WHERE display_name = ? AND village = ? LIMIT 1')
      .get(display, user.village);
    if (member) addMember(group.id, member.id);
  });
  appendMessage(user, group.id, {
    type: 'system',
    sender: 'system',
    senderName: '系統',
    text: user.display_name + ' 建立了「' + name + '」群組，大家可以開始聊天了。'
  });
  return group;
}

function setWaterSettings(user, body) {
  const target = Math.max(200, Math.min(6000, Math.round(Number(body.target) || user.water_target || 2000)));
  const cup = Math.max(100, Math.min(2000, Math.round(Number(body.cup) || user.water_cup || 500)));
  const cupName = String(body.cupName || user.water_cup_name || '標準保溫杯').slice(0, 30);
  db.prepare(
    'UPDATE users SET water_target = ?, water_cup = ?, water_cup_name = ? WHERE id = ?'
  ).run(target, cup, cupName, user.id);
}

function addWater(user, amount) {
  const value = Math.max(1, Math.min(3000, Math.round(Number(amount) || 0)));
  const today = todayKey();
  const at = nowISO();
  db.prepare(
    'INSERT INTO water_logs (id, user_id, amount_cc, log_date, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(uid('w'), user.id, value, today, at);

  const total = db
    .prepare('SELECT COALESCE(SUM(amount_cc), 0) AS total FROM water_logs WHERE user_id = ? AND log_date = ?')
    .get(user.id, today).total;
  const fresh = userById(user.id);
  if (total >= (fresh.water_target || 2000) && fresh.water_bonus_date !== today) {
    db.prepare('UPDATE users SET water_bonus_date = ? WHERE id = ?').run(today, user.id);
    addCoins(user.id, 15);
    const group = ensureFamilyGroup(fresh);
    if (group) {
      appendMessage(fresh, group.id, {
        type: 'water',
        text: '🎉 我今天喝水達標了，跟家人報平安！',
        water: { cc: total, target: fresh.water_target || 2000 }
      });
    }
  }
}

function undoWater(user) {
  const row = db
    .prepare(
      'SELECT * FROM water_logs WHERE user_id = ? AND log_date = ? ORDER BY created_at DESC LIMIT 1'
    )
    .get(user.id, todayKey());
  if (row) {
    db.prepare('DELETE FROM water_logs WHERE id = ?').run(row.id);
  }
}

function shareWater(user) {
  const today = todayKey();
  const total = db
    .prepare('SELECT COALESCE(SUM(amount_cc), 0) AS total FROM water_logs WHERE user_id = ? AND log_date = ?')
    .get(user.id, today).total;
  const group = ensureFamilyGroup(user);
  if (!group) throw new Error('尚未建立家庭群組');
  appendMessage(user, group.id, {
    type: 'water',
    text: '📤 分享我的喝水進度',
    water: { cc: total, target: user.water_target || 2000 }
  });
}

function sendSos(user, location) {
  if (user.role !== 'elder') throw new Error('只有長輩可以送出求助');
  const group = ensureFamilyGroup(user);
  const at = nowISO();
  const where = String(location || user.village + '福安宮前').slice(0, 80);
  db.prepare(
    `INSERT INTO sos_events (id, elder_id, group_id, location, active, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`
  ).run(uid('sos'), user.id, group ? group.id : null, where, at);
  if (group) {
    appendMessage(user, group.id, {
      type: 'sos',
      text: '🚨 緊急求助，請家人盡快聯絡我！',
      sos: { location: where, at: at, resolved: false, resolvedBy: '' }
    });
  }
}

function handleCardAction(user, messageId, action, kind) {
  const row = messageForUser(messageId, user.id);
  if (!row) throw new Error('找不到這張卡片');
  const payload = parsePayload(row.payload_json);
  let mutated = false;

  if (action === 'reminder-done') {
    if (!payload.reminder) throw new Error('這不是提醒卡');
    const doneBy = Array.isArray(payload.reminder.doneBy) ? payload.reminder.doneBy : [];
    if (doneBy.indexOf(user.display_name) < 0) doneBy.push(user.display_name);
    payload.reminder = Object.assign({}, payload.reminder, { doneBy: doneBy, done: true });
    if (user.role === 'elder' && !payload.reminder.coinAwarded) {
      addCoins(user.id, 5);
      payload.reminder.coinAwarded = true;
    }
    mutated = true;
  } else if (action === 'join') {
    if (!payload.activity) throw new Error('這不是活動卡');
    const joined = Array.isArray(payload.activity.joinedBy) ? payload.activity.joinedBy : [];
    if (joined.indexOf(user.display_name) < 0) joined.push(user.display_name);
    payload.activity = Object.assign({}, payload.activity, { joinedBy: joined });
    mutated = true;
  } else if (action === 'medicine-switch') {
    const preset = Core.MEDICINE_PRESETS[kind];
    if (!preset) throw new Error('找不到這筆藥品資料');
    if (!payload.medicine) throw new Error('這不是藥袋解讀卡');
    payload.medicine = Core.clone(preset);
    mutated = true;
  } else if (action === 'sos-resolve') {
    resolveSosForUser(user, messageId);
    mutated = false;
  } else {
    throw new Error('不支援的卡片動作');
  }

  if (mutated) {
    db.prepare('UPDATE messages SET payload_json = ? WHERE id = ?').run(
      JSON.stringify(payload),
      row.id
    );
  }
  db.prepare(
    'INSERT INTO card_actions (id, message_id, user_id, action_type, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(uid('ca'), row.id, user.id, String(action || ''), nowISO());
}

/* =========================================================
   API
   ========================================================= */

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      mode: 'server',
      database: 'sqlite',
      revision: revision()
    });
  }

  if (pathname === '/api/events' && req.method === 'GET') {
    const user = userFromRequest(req, url);
    if (!user) return sendError(res, 401, '請先登入', { authRequired: true });
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*'
    });
    res.write('retry: 2000\n\n');
    writeSSE(res, 'state', { ok: true, state: buildStateForUser(user) });
    sseClients.set(res, user.id);
    req.on('close', function () {
      sseClients.delete(res);
    });
    return;
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const user = userFromRequest(req, url);
    if (!user) return sendError(res, 401, '尚未登入', { authRequired: true });
    return sendJson(res, 200, { ok: true, user: publicUser(user) });
  }

  if (pathname === '/api/community/groups' && req.method === 'GET') {
    const user = userFromRequest(req, url);
    if (!user) return sendError(res, 401, '請先登入', { authRequired: true });
    const rows = db
      .prepare(
        `SELECT g.*, (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) AS member_count
         FROM groups g
         WHERE g.village = ?
           AND g.type IN ('village', 'custom')
           AND g.id NOT IN (SELECT group_id FROM group_members WHERE user_id = ?)
         ORDER BY g.created_at DESC`
      )
      .all(user.village, user.id);
    return sendJson(res, 200, {
      ok: true,
      groups: rows.map(function (row) {
        return {
          id: row.id,
          name: row.name,
          icon: row.icon,
          type: row.type,
          village: row.village,
          memberCount: row.member_count,
          createdAt: row.created_at
        };
      })
    });
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    const user = userFromRequest(req, url);
    if (!user) return sendError(res, 401, '請先登入', { authRequired: true });
    return sendJson(res, 200, { ok: true, state: buildStateForUser(user) });
  }

  if (req.method !== 'POST') {
    return sendError(res, 405, '不支援的請求方法');
  }

  let body;
  try {
    body = await readBody(req);
  } catch (error) {
    return sendError(res, 413, error.message);
  }

  /* ---------------- auth ---------------- */

  if (pathname === '/api/auth/register/elder') {
    const displayName = String(body.displayName || '').trim().slice(0, 30);
    if (!displayName) return sendError(res, 400, '請輸入稱呼');
    const village = String(body.village || DEFAULT_VILLAGE).trim().slice(0, 30) || DEFAULT_VILLAGE;
    let user;
    try {
      transaction(function () {
        const id = uid('u');
        const pin = uniquePin();
        insertUser({
          id: id,
          display_name: displayName,
          role: 'elder',
          village: village,
          avatar: String(body.avatar || 'elder').slice(0, 20),
          pairing_pin: pin,
          font_pref: 'large',
          coins: 0,
          created_at: nowISO()
        });
        user = userById(id);
        const family = ensureFamilyGroup(user);
        if (family) {
          appendMessage(user, family.id, {
            type: 'system',
            text: '歡迎 ' + displayName + ' 加入樂活在地通，這是您的家庭群組。'
          });
        }
        ensureVillageGroup(user);
      });
    } catch (error) {
      return sendError(res, 400, error.message);
    }
    bumpRevision();
    const token = createSession(user.id);
    broadcastAll();
    return sendJson(res, 200, {
      ok: true,
      token: token,
      user: publicUser(user),
      state: buildStateForUser(user)
    });
  }

  if (pathname === '/api/auth/register/family') {
    const username = String(body.username || '').trim().slice(0, 40);
    const password = String(body.password || '');
    const displayName = String(body.displayName || '').trim().slice(0, 30);
    const village = String(body.village || DEFAULT_VILLAGE).trim().slice(0, 30) || DEFAULT_VILLAGE;
    if (!/^[A-Za-z0-9_.-]{3,40}$/.test(username)) {
      return sendError(res, 400, '帳號請使用 3 到 40 個英數字');
    }
    if (password.length < 4) return sendError(res, 400, '密碼至少需要 4 個字元');
    if (!displayName) return sendError(res, 400, '請輸入稱呼');
    const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(username);
    if (exists) return sendError(res, 409, '這個帳號已經有人使用了');
    let user;
    try {
      const id = uid('u');
      insertUser({
        id: id,
        username: username,
        password_hash: hashPassword(password),
        display_name: displayName,
        role: 'family',
        village: village,
        avatar: String(body.avatar || 'family').slice(0, 20),
        created_at: nowISO()
      });
      user = userById(id);
    } catch (error) {
      return sendError(res, 400, error.message);
    }
    bumpRevision();
    const token = createSession(user.id);
    broadcastAll();
    return sendJson(res, 200, {
      ok: true,
      token: token,
      user: publicUser(user),
      state: buildStateForUser(user)
    });
  }

  if (pathname === '/api/auth/login') {
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return sendError(res, 401, '帳號或密碼不正確');
    }
    if (user.role === 'elder') return sendError(res, 400, '長輩端請直接使用裝置登入');
    const token = createSession(user.id);
    return sendJson(res, 200, {
      ok: true,
      token: token,
      user: publicUser(user),
      state: buildStateForUser(user)
    });
  }

  if (pathname === '/api/auth/demo') {
    const role = ['elder', 'family', 'chief'].indexOf(body.role) >= 0 ? body.role : 'elder';
    const user = db
      .prepare('SELECT * FROM users WHERE role = ? ORDER BY created_at LIMIT 1')
      .get(role);
    if (!user) return sendError(res, 404, '找不到示範帳號');
    const token = createSession(user.id);
    return sendJson(res, 200, {
      ok: true,
      token: token,
      user: publicUser(user),
      state: buildStateForUser(user)
    });
  }

  if (pathname === '/api/auth/logout') {
    const token = tokenFromRequest(req, url);
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/auth/font') {
    const user = userFromRequest(req, url);
    if (!user) return sendError(res, 401, '請先登入', { authRequired: true });
    const font = body.font === 'xlarge' ? 'xlarge' : 'large';
    db.prepare('UPDATE users SET font_pref = ? WHERE id = ?').run(font, user.id);
    bumpRevision();
    broadcastAll();
    return sendJson(res, 200, {
      ok: true,
      fontPref: font,
      user: publicUser(userById(user.id))
    });
  }

  if (pathname === '/api/auth/link') {
    const user = userFromRequest(req, url);
    if (!user) return sendError(res, 401, '請先登入', { authRequired: true });
    if (user.role !== 'family') return sendError(res, 403, '只有家人端可以輸入連結碼');
    const pin = String(body.pin || '').replace(/\D/g, '');
    if (pin.length !== 6) return sendError(res, 400, '請輸入 6 位數連結碼');
    const elder = db.prepare("SELECT * FROM users WHERE pairing_pin = ? AND role = 'elder'").get(pin);
    if (!elder) return sendError(res, 404, '找不到這個連結碼，請確認長輩的 6 位數字');
    insertLink(elder.id, user.id);
    const group = ensureFamilyGroup(elder);
    addMember(group.id, user.id);
    bumpRevision();
    broadcastAll();
    return sendJson(res, 200, {
      ok: true,
      elder: publicUser(elder),
      state: buildStateForUser(user)
    });
  }

  /* ---------------- public reset ---------------- */

  if (pathname === '/api/reset') {
    try {
      seedDatabase({ keepRevision: false });
    } catch (error) {
      console.error('重設資料庫失敗：', error);
      return sendError(res, 500, '重設資料庫失敗');
    }
    broadcastAll();
    return sendJson(res, 200, { ok: true, state: userFromRequest(req, url) ? buildStateForUser(userFromRequest(req, url)) : null });
  }

  /* ---------------- authenticated app APIs ---------------- */

  const authUser = userFromRequest(req, url);
  if (!authUser) return sendError(res, 401, '請先登入', { authRequired: true });

  try {
    if (pathname === '/api/messages') {
      const groupId = String(body.groupId || '');
      let message;
      transaction(function () {
        message = appendMessage(authUser, groupId, body.message || {});
      });
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        lastMessageId: message ? message.id : null,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    if (pathname === '/api/groups') {
      if (authUser.role === 'elder') return sendError(res, 403, '長輩端無法建立群組');
      let group;
      transaction(function () {
        group = createGroup(authUser, body);
      });
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        groupId: group.id,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    const cardMatch = pathname.match(/^\/api\/cards\/([^/]+)\/action$/);
    if (cardMatch) {
      transaction(function () {
        handleCardAction(
          authUser,
          decodeURIComponent(cardMatch[1]),
          body.action,
          body.kind
        );
      });
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    if (pathname === '/api/sos') {
      transaction(function () {
        sendSos(authUser, body.location);
      });
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    if (pathname === '/api/sos/resolve') {
      transaction(function () {
        resolveSosForUser(authUser);
      });
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    if (pathname === '/api/water/settings') {
      transaction(function () {
        setWaterSettings(authUser, body);
      });
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    if (pathname === '/api/water') {
      transaction(function () {
        if (body.op === 'settings') setWaterSettings(authUser, body);
        else if (body.op === 'undo') undoWater(authUser);
        else if (body.op === 'share') shareWater(authUser);
        else addWater(authUser, body.amount);
      });
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    if (pathname === '/api/coins') {
      addCoins(authUser.id, body.amount);
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    const communityMatch = pathname.match(/^\/api\/community\/groups\/([^/]+)\/join$/);
    if (communityMatch) {
      const groupId = decodeURIComponent(communityMatch[1]);
      const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
      if (!group) return sendError(res, 404, '找不到這個群組');
      if (group.village !== authUser.village) {
        return sendError(res, 403, '這個群組不屬於您的村里');
      }
      addMember(group.id, authUser.id);
      bumpRevision();
      broadcastAll();
      return sendJson(res, 200, {
        ok: true,
        state: buildStateForUser(userById(authUser.id))
      });
    }

    return sendError(res, 404, '找不到 API');
  } catch (error) {
    return sendError(res, 400, error.message);
  }
}

/* =========================================================
   Static files
   ========================================================= */

function resolveStaticPath(pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  // 只開放種子資料給前端離線備援使用，SQLite 與暫存檔一律不對外
  if (rel === '/data' || (rel.indexOf('/data/') === 0 && rel !== '/data/seed.json')) return null;
  rel = rel.replace(/^\/+/, '');
  const absolute = path.resolve(ROOT, rel);
  if (absolute !== ROOT && absolute.indexOf(ROOT + path.sep) !== 0) return null;
  return absolute;
}

function serveFile(res, filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Access-Control-Allow-Origin': '*'
  };
  if (NO_CACHE_EXTENSIONS.has(ext)) {
    headers['Cache-Control'] = 'no-store';
  } else {
    headers['Cache-Control'] = 'public, max-age=3600';
  }
  res.writeHead(200, headers);
  if (res.req && res.req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath)
    .on('error', function () {
      res.end();
    })
    .pipe(res);
}

function serveStatic(req, res, pathname) {
  const filePath = resolveStaticPath(pathname);
  if (!filePath) return sendError(res, 404, '找不到檔案');

  fs.stat(filePath, function (error, stat) {
    if (!error && stat.isFile()) return serveFile(res, filePath, stat);

    if (!error && stat.isDirectory()) {
      if (pathname.slice(-1) !== '/') {
        res.writeHead(301, { Location: pathname + '/' });
        return res.end();
      }
      const indexPath = path.join(filePath, 'index.html');
      return fs.stat(indexPath, function (indexError, indexStat) {
        if (!indexError && indexStat.isFile()) return serveFile(res, indexPath, indexStat);
        sendError(res, 404, '找不到檔案');
      });
    }

    return sendError(res, 404, '找不到檔案');
  });
}

/* =========================================================
   Server
   ========================================================= */

const server = http.createServer(async function (req, res) {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch (error) {
    return sendError(res, 400, '網址格式不正確');
  }

  if (url.pathname.indexOf('/api/') === 0) {
    try {
      return await handleApi(req, res, url);
    } catch (error) {
      console.error(error);
      return sendError(res, 500, '伺服器發生錯誤');
    }
  }

  serveStatic(req, res, url.pathname);
});

setInterval(function () {
  sseClients.forEach(function (userId, res) {
    try {
      res.write(': ping\n\n');
    } catch (error) {
      sseClients.delete(res);
    }
  });
}, 15000).unref();

if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
  seedDatabase();
  console.log('已建立 data/lohas.db 並寫入示範資料');
} else {
  // 清掉指向不存在使用者的舊 session
  db.exec('DELETE FROM sessions WHERE user_id NOT IN (SELECT id FROM users)');
}

server.listen(PORT, function () {
  console.log('');
  console.log('  樂活在地通伺服器已啟動（SQLite）');
  console.log('  官網：      http://localhost:' + PORT + '/');
  console.log('  展示台：    http://localhost:' + PORT + '/app/demo.html');
  console.log('  長輩端：    http://localhost:' + PORT + '/app/?demo=elder');
  console.log('  家人端：    http://localhost:' + PORT + '/app/?demo=family');
  console.log('  里長端：    http://localhost:' + PORT + '/app/?demo=chief');
  console.log('');
});

function shutdown() {
  try {
    db.close();
  } catch (error) {
    /* ignore */
  }
  server.close(function () {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
