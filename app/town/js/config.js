/**
 * config.js — 銀髮生活城市：唯一設定來源
 * ---------------------------------------------------------------------------
 * 本檔是「類別 / 閾值 / 冷卻時間 / 建築目錄 / 金幣 / 里程碑 / 朋友 / 藥品模板」
 * 的**唯一**來源。之後要調整玩法，只改這裡，不改任何邏輯程式碼。
 *
 * 【技術提醒】本檔使用原生 ES Module（export），瀏覽器需透過 HTTP(S) 載入。
 * 直接用 file:// 開啟會因 CORS 被瀏覽器阻擋，請用本機伺服器或部署後再開啟。
 * ========================================================================= */

/* ---------------------------------------------------------------------------
   App 基本資料
   ------------------------------------------------------------------------- */
export const APP = {
  name: '銀髮生活城市',
  shortName: '銀髮城市',
  version: '0.1.0',
  dbName: 'silver-city-db',
  schemaVersion: 1,
  exportFormat: 'silver-hair-city',
};

/* ---------------------------------------------------------------------------
   ★ 棋盤邊長（土地擴張）
   ---------------------------------------------------------------------------
   土地由 5×5（25 格）擴張為 **7×7（49 格）**。
   · 座標範圍：row / col 皆為 0..6。
   · ★ 既有資料（row/col 0..4）**直接合法讀取**，不需搬遷 → 不更動 DB_VERSION。
   · 全專案的格數檢查一律引用本常數，嚴禁再寫死 5 / 25。
   ------------------------------------------------------------------------- */
export const GRID_SIZE = 7;

/** 棋盤總格數（49 格） */
export const GRID_CAPACITY = GRID_SIZE * GRID_SIZE;

/* ---------------------------------------------------------------------------
   6 大類別
   ---------------------------------------------------------------------------
   · type          類別代號（鎖定：medicine / water / vault / garden / social / wellness）
   · name          類別名稱（用於建築名稱顯示，例如「水源(Lv.1)」）
   · actionLabel   大按鈕上的動詞（例如「喝水」）
   · target        當日達標閾值（藥局為動態計算，這裡是無方案時的預設值）
   · cooldownMinutes 防呆冷卻分鐘數（依類別分流：藥局 240、其餘 30）
   · quickNames    記錄視窗內的「一點即成」預設項目
   ------------------------------------------------------------------------- */
export const CATEGORIES = [
  {
    type: 'water',
    name: '水源',
    emoji: '💧',
    actionLabel: '喝水',
    target: 3,
    cooldownMinutes: 30,
    unit: '次',
    hint: '今天要喝幾次水呢？',
    quickNames: ['喝水', '300cc', '500cc'],
    inputPlaceholder: '例如：溫開水 300cc',
  },
  {
    type: 'medicine',
    name: '藥局',
    emoji: '💊',
    actionLabel: '吃藥',
    target: 2,
    cooldownMinutes: 240,
    unit: '次',
    hint: '今天要吃幾次藥呢？',
    quickNames: [],
    inputPlaceholder: '例如：降血壓藥',
    isMedicine: true,
  },
  {
    type: 'vault',
    name: '金庫',
    emoji: '💰',
    actionLabel: '記帳',
    target: 1,
    cooldownMinutes: 30,
    unit: '次',
    hint: '今天花了多少錢呢？',
    quickNames: ['買菜', '交通', '醫療費'],
    inputPlaceholder: '例如：買菜、早餐',
  },
  {
    type: 'garden',
    name: '植物園',
    emoji: '🌱',
    actionLabel: '運動',
    target: 1,
    cooldownMinutes: 30,
    unit: '次',
    hint: '今天有運動或做園藝嗎？',
    quickNames: ['散步', '運動', '澆花'],
    inputPlaceholder: '例如：公園散步 20 分鐘',
  },
  {
    type: 'social',
    name: '茶館',
    emoji: '🍵',
    actionLabel: '聊天',
    target: 1,
    cooldownMinutes: 30,
    unit: '次',
    hint: '今天有跟朋友聯絡嗎？',
    quickNames: ['泡茶聊天', '打電話', '拜訪朋友'],
    inputPlaceholder: '例如：跟朋友泡茶',
  },
  {
    type: 'wellness',
    name: '健康站',
    emoji: '🏥',
    actionLabel: '保健',
    target: 1,
    cooldownMinutes: 30,
    unit: '次',
    hint: '今天有好好照顧自己嗎？',
    quickNames: ['洗澡', '刷牙', '量血壓'],
    inputPlaceholder: '例如：量血壓、伸展操',
  },
];

/** 類別代號 → 類別設定 */
export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.type, c]));

/** 合法類別代號白名單（tools/verify.mjs V15 使用） */
export const ALLOWED_TYPES = ['medicine', 'water', 'vault', 'garden', 'social', 'wellness'];

/** 取類別設定；未知代號一律退回 water（不讓整個 App 爆掉） */
export function getCategory(type) {
  return CATEGORY_MAP[type] || CATEGORY_MAP.water;
}

/* ---------------------------------------------------------------------------
   建築目錄（6 類 × 4 級 = 24 棟）
   ---------------------------------------------------------------------------
   · emoji      Emoji Fallback 佔位（PNG 沒到位時顯示，永遠不會破圖）
   · imagePath  美術路徑：assets/buildings/{type}_lv{level}.png
   美術接入時**不需要改任何程式碼**，只要把 PNG 放進 assets/buildings/ 即可。
   ------------------------------------------------------------------------- */
const BUILDING_SEED = {
  water: {
    names: ['小水塔', '水井', '噴泉', '自來水塔'],
    emojis: ['💧', '🚰', '⛲', '🌊'],
  },
  medicine: {
    names: ['小藥房', '藥師館', '社區醫館', '生命藥典'],
    emojis: ['💊', '💉', '🏪', '⚕️'],
  },
  vault: {
    names: ['小錢包', '錢莊', '銀行', '國庫'],
    emojis: ['👛', '🏦', '💎', '👑'],
  },
  garden: {
    names: ['小苗圃', '花圃', '大植物園', '空中花園'],
    emojis: ['🌱', '🌷', '🌳', '🏵️'],
  },
  social: {
    names: ['小茶攤', '街角茶館', '茶藝館', '長者茶藝館'],
    emojis: ['🍵', '🫖', '🏮', '🎋'],
  },
  wellness: {
    names: ['保健室', '溫泉浴室', '社區診所', '長者照護中心'],
    emojis: ['🧼', '🚿', '🏥', '🫀'],
  },
};

/** 扁平化的 24 筆建築資料 */
export const BUILDINGS = Object.entries(BUILDING_SEED).flatMap(([type, seed]) =>
  seed.names.map((name, i) => {
    const level = i + 1;
    const category = getCategory(type);
    return {
      id: `${type}_lv${level}`,
      type,
      level,
      name,
      displayName: `${category.name}(Lv.${level})`,
      imagePath: `assets/buildings/${type}_lv${level}.png`,
      emoji: seed.emojis[i],
    };
  })
);

/** 建築查表：type + level → 建築資料 */
export const BUILDING_MAP = Object.fromEntries(BUILDINGS.map((b) => [`${b.type}_lv${b.level}`, b]));

/** 取建築資料；查不到就退回 Lv.1（不讓畫面開天窗） */
export function getBuilding(type, level) {
  return BUILDING_MAP[`${type}_lv${level}`] || BUILDING_MAP[`${type}_lv1`];
}

/* ---------------------------------------------------------------------------
   ★ 主題包（THEMES）註冊表 —— 外觀的唯一來源
   ---------------------------------------------------------------------------
   【架構修訂 2：外觀與資料徹底解耦】
   資料庫（grid / warehouse / collection）**只存 { type, level }**，
   嚴禁儲存圖片路徑或建築中文名稱。
   顯示時一律即時查表：
     getBuildingImagePath(activeTheme, type, level)
     getBuildingName(activeTheme, type, level)
   切換主題時，棋盤 / 倉庫 / 收藏圖鑑 / 放大詳情視窗會即時反映新主題，
   **不需要重整頁面**。

   每套主題的欄位：
     id             主題 id
     name           主題中文名
     description    一句話介紹
     assetDir       圖檔目錄（★ 相對路徑，嚴禁根路徑斜線）
     cost           解鎖價（金幣）；0 = 免費預設解鎖
     boardPalette   棋盤底色的 CSS 變數覆寫
     buildingNames  6 類 × 4 級 = 24 個在地化中文名稱
   ------------------------------------------------------------------------- */
export const THEMES = {
  kinmen: {
    id: 'kinmen',
    name: '金門風華',
    description: '紅磚古厝、砲台、風獅爺——金門限定的主題包，免費贈送。',
    assetDir: './assets/buildings/kinmen',
    cost: 0,
    boardPalette: {
      '--board-bg': '#e9f0f5',
      '--board-cell': '#f7fbfd',
      '--board-cell-alt': '#dde9f1',
      '--board-line': '#bfd4e1',
      '--board-shadow': 'rgba(30, 60, 80, 0.18)',
    },
    buildingNames: {
      medicine: ['紅磚醫藥亭', '閩南百草藥舖', '模範街拱廊藥局', '燕尾紅磚大醫館'],
      water: ['花崗岩古井', '海島石座水塔', '翟山水道抽水站', '風獅爺太湖水庫'],
      vault: ['紅磚豬公與酒甕', '金門老街名產攤', '模範街紅磚商行', '砲台洋樓金庫'],
      garden: ['風獅爺小花圃', '金黃高粱田園', '紅磚玻璃溫室', '高粱太武山公園'],
      social: ['榕樹下石桌茶座', '紅磚六角茶亭', '古厝埕頭茶館', '莒光樓大茶樓'],
      wellness: ['紅磚愛心資訊站', '村里花崗岩關懷屋', '水頭洋樓養生坊', '陳景蘭銀髮會館'],
    },
  },

  classic: {
    id: 'classic',
    name: '溫馨小鎮',
    description: '木屋、菜園與老街攤位——溫暖樸實的鄉鎮風情。',
    assetDir: './assets/buildings/classic',
    cost: 150,
    boardPalette: {
      '--board-bg': '#f2ece2',
      '--board-cell': '#fbf7ef',
      '--board-cell-alt': '#e8dfd0',
      '--board-line': '#d5c7b2',
      '--board-shadow': 'rgba(90, 70, 45, 0.18)',
    },
    buildingNames: {
      medicine: ['醫藥小站', '溫馨草本藥舖', '社區綠棚藥局', '典雅醫藥館'],
      water: ['鄉村石頭古井', '木架藍頂水塔', '藍瓦抽水小屋', '瀑布景觀水庫'],
      vault: ['小豬記帳桌', '條紋果菜攤', '巷口雜貨超市', '黃金圓柱金庫'],
      garden: ['長椅小花圃', '社區香草菜園', '拱頂玻璃溫室', '涼亭池塘植物園'],
      social: ['大樹下茶桌', '青瓦六角涼亭', '庭院木窗茶館', '雙層合院大茶樓'],
      wellness: ['愛心健康小架', '綠頂關懷木屋', '暖陽有機小舖', '現代銀髮健康館'],
    },
  },
};

/** 預設主題（免費） */
export const DEFAULT_THEME_ID = 'kinmen';

/** 主題清單（依註冊順序） */
export function getThemeList() {
  return Object.values(THEMES);
}

/** 取主題；未知 id 一律退回預設主題（不讓畫面開天窗） */
export function getTheme(themeId) {
  return THEMES[themeId] || THEMES[DEFAULT_THEME_ID];
}

/**
 * 取該主題下的建築中文名稱。
 * @param {string} themeId
 * @param {string} type
 * @param {number} level 1–4
 * @returns {string}
 */
export function getBuildingName(themeId, type, level) {
  const theme = getTheme(themeId);
  const names = theme.buildingNames?.[type];
  if (Array.isArray(names) && names[level - 1]) return names[level - 1];
  // 退回通用名稱
  return getBuilding(type, level)?.name || `${type} Lv.${level}`;
}

/**
 * 取該主題下的建築圖片路徑（★ 相對路徑，嚴禁根路徑斜線）。
 * @param {string} themeId
 * @param {string} type
 * @param {number} level 1–4
 * @returns {string}
 */
export function getBuildingImagePath(themeId, type, level) {
  const theme = getTheme(themeId);
  return `${theme.assetDir}/${type}_lv${level}.png`;
}

/* ---------------------------------------------------------------------------
   金幣規則（雙軌：coins 可花費 / totalCoins 累計）
   ------------------------------------------------------------------------- */
export const COIN_RULES = {
  logPlain: 3,          // 記錄一筆（未達標）
  logAchieved: 10,      // 記錄一筆（當日達標、發出建築）
  firstOfDay: 5,        // 每日首次完成任一大類
  merge: { 1: 20, 2: 60, 3: 150 },   // 合併 Lv.1→2 / Lv.2→3 / Lv.3→4
  retire: 500,          // 退休 Lv.4
  demolish: 0,          // 拆除（不退費）
};

/* ---------------------------------------------------------------------------
   金幣里程碑（★ 依「累計」金幣 totalCoins 判定，花錢不會讓成就倒退）
   ------------------------------------------------------------------------- */
export const MILESTONES = [
  { id: 'island_dawn', at: 200, kind: 'title', name: '銀髮城市市長（初試啼聲）', desc: '解鎖城市稱號' },
  { id: 'island_sunset', at: 600, kind: 'title', name: '金門生活達人', desc: '解鎖城市稱號' },
  { id: 'title_silver_hair', at: 1500, kind: 'title', name: '銀髮城市市長', desc: '解鎖城市稱號' },
];

/**
 * 依累計金幣算出目前擁有的稱號（取最高門檻的那一個）。
 * @param {number} totalCoins
 * @returns {object|null}
 */
export function getTitleFor(totalCoins) {
  let best = null;
  for (const m of MILESTONES) {
    if (totalCoins >= m.at) best = m;
  }
  return best;
}

/* ---------------------------------------------------------------------------
   朋友 NPC（累積茶館 social 紀錄解鎖）
   ------------------------------------------------------------------------- */
export const FRIENDS = [
  {
    id: 'friend_wang', name: '隔壁王阿姨', avatar: '👵', unlockAtSocialCount: 0,
    greetings: ['今天有喝水嗎？', '天氣涼了，多穿一件喔！', '有空來我家泡茶喔～'],
  },
  {
    id: 'friend_chen', name: '老陳伯伯', avatar: '👴', unlockAtSocialCount: 3,
    greetings: ['早安！今天精神好不好？', '我每天都去公園走三圈。'],
  },
  {
    id: 'friend_chenma', name: '陳媽媽', avatar: '👩', unlockAtSocialCount: 6,
    greetings: ['你今天吃藥了嗎？', '要記得量血壓喔！'],
  },
  {
    id: 'friend_li', name: '社區李伯', avatar: '🧓', unlockAtSocialCount: 10,
    greetings: ['要不要來下一盤象棋？', '保持好心情最重要。'],
  },
  {
    id: 'friend_helper', name: '志工小助手', avatar: '🤝', unlockAtSocialCount: 15,
    greetings: ['我會提醒您量血壓喔！', '有需要隨時找我。'],
  },
  {
    id: 'friend_secretary', name: '社區幹事', avatar: '🏛️', unlockAtSocialCount: 20,
    greetings: ['金門今天天氣真好。', '社區活動都在金門社區中心。'],
  },
];

/**
 * ★ 朋友可選的頭像符號（新增／編輯朋友時讓長者自己挑）。
 * 刻意只用「人 / 動物 / 建築」等長者一眼看得懂的符號，不用抽象圖示。
 */
export const FRIEND_AVATARS = [
  '👵', '👴', '👩', '🧓', '👨', '👧', '🧑', '🧕',
  '🤝', '🏛️', '🐱', '🐶', '🐦', '🌳', '☕', '🏠',
];

/**
 * ★ 朋友可選的色系（背景色，頭像圓圈）。
 * 皆為低飽和暖色／中性色，對 --c-ink 文字對比 ≥ 4.5:1。
 */
export const FRIEND_COLORS = [
  '#f6e7d8', '#e6f0e2', '#e3ecf6', '#f3e3ef',
  '#f6efe0', '#e6f2f1', '#f0e6f6', '#eae6f6',
];

/** FRIEND_COLORS 對應的中文色名（無障礙標籤用，順序必須一致） */
export const FRIEND_COLOR_NAMES = [
  '米色', '淺綠', '淺藍', '淺粉',
  '淺黃', '淺青', '淺紫', '淡藍',
];

/* ---------------------------------------------------------------------------
   藥品方案模板（需求修訂 2）
   ------------------------------------------------------------------------- */
export const MEDICATION_TEMPLATES = {
  short: {
    id: 'short',
    name: '短期處方',
    desc: '像感冒藥，吃幾天就好',
    defaultDailyCount: 3,      // 三餐
    defaultCourseDays: 3,
    maxDailyCount: 4,          // 開啟「含睡前」後變 4 次/日
    bedtimeAddsOne: true,
  },
  long: {
    id: 'long',
    name: '長期藥',
    desc: '像慢性病藥或保健品，天天都要吃',
    defaultDailyCount: 1,
    defaultCourseDays: null,   // null = 無期限
    maxDailyCount: 4,
    bedtimeAddsOne: false,
  },
};

export const MEDICATION_LIMITS = {
  dailyCount: { min: 1, max: 4 },
  courseDays: { min: 1, max: 14 },
};

/**
 * ★ 藥局的安全間隔（分鐘）。同一服藥時段內不可重複計算進度。
 * 需求明訂 240 分鐘（4 小時）。
 */
export const MEDICINE_SAFE_INTERVAL_MINUTES = 240;

/**
 * ★ 預設服藥時間（Phase 2.5）。
 * 依 `dailyCount` 自動帶入，**每段間隔皆 ≥ 4 小時**（醫療安全）。
 */
export const MEDICATION_REMINDER_PRESETS = {
  1: ['08:30'],
  2: ['08:30', '18:30'],
  3: ['08:30', '12:30', '18:30'],
  4: ['08:00', '12:00', '17:30', '21:30'],
};

/**
 * 依每日次數推導預設服藥時間。
 * @param {number} dailyCount 1–4
 * @returns {string[]} 'HH:MM' 陣列
 */
export function deriveReminderTimes(dailyCount) {
  const n = Math.min(4, Math.max(1, Number(dailyCount) || 1));
  return [...(MEDICATION_REMINDER_PRESETS[n] || MEDICATION_REMINDER_PRESETS[1])];
}

/**
 * 取得某筆藥品方案的服藥時間（**向下相容**：沒有就依 dailyCount 推導）。
 * @param {object} preset
 * @returns {string[]}
 */
export function getReminderTimes(preset) {
  if (Array.isArray(preset?.reminderTimes) && preset.reminderTimes?.length) {
    return [...preset.reminderTimes];
  }
  return deriveReminderTimes(preset?.dailyCount ?? 1);
}

/**
 * 切換每日次數時同步增減時段數量，**保留已手動調整的前幾格**。
 * @param {string[]} current 目前時段
 * @param {number} nextCount 新的每日次數
 * @returns {string[]}
 */
export function syncReminderTimes(current, nextCount) {
  const prev = Array.isArray(current) ? current : [];
  const target = deriveReminderTimes(nextCount);
  const out = [];
  for (let i = 0; i < target.length; i++) {
    // 已有且使用者手動調整過 → 保留；否則用預設
    out.push(prev[i] || target[i]);
  }
  return out;
}

/** 延後提醒的分鐘數 */
export const SNOOZE_MINUTES = 30;

/** 記帳快捷金額 */
export const VAULT_QUICK_AMOUNTS = [50, 100, 200, 500];

/**
 * ★ 喝水 Step 2「快速記錄」區塊的**內建** cc 快捷按鈕（永久提供）。
 * 點一下 → 直接送出（仍走 30 分鐘防呆 + 進度緩衝）。
 * amount 單位為 cc；name 沿用既有 water preset 命名（'300cc'…）。
 */
export const WATER_QUICK_CC = [
  { label: '💧 小杯 200cc', name: '200cc', amount: 200 },
  { label: '💧 一杯 300cc', name: '300cc', amount: 300 },
  { label: '💧 一瓶 500cc', name: '500cc', amount: 500 },
];

/** 關心朋友的互動方式快捷 */
export const SOCIAL_METHODS = ['打電話', '傳訊息', '見面'];

/* ---------------------------------------------------------------------------
   ★ 語音解析規則（Phase 3 上半）
   ---------------------------------------------------------------------------
   【純前端・確定性】只用 Keyword + Regex 判別 6 大類，
   **嚴禁**串接任何外部 API（語音辨識完全在本機瀏覽器完成）。

   · words      關鍵字。比對時取「最長命中」→ 同長度再依 priority 決定類別。
                （例如「量血壓」3 字 > 「血壓」2 字 → 命中保健；「血壓藥」>「血壓」→ 命中藥局）
   · patterns   正則規則（比關鍵字更明確 → 視為極長命中，優先採用）
   · priority   同長度命中時的 tiebreak（數字小的先贏；藥局優先）
   · needsNumber 必須抓到數字才算命中（目前只有「花費類」需要）
   ------------------------------------------------------------------------- */
export const VOICE_RULES = {
  medicine: {
    priority: 1,
    words: ['吃藥了', '吃藥', '服藥', '吞了藥', '吞藥', '藥丸', '藥水', '感冒藥', '感冒', '血壓藥', '血壓', '藥'],
    patterns: [],
  },
  water: {
    priority: 2,
    words: ['喝水', '喝杯水', '飲水', '喝了水', '水'],
    patterns: [],
  },
  vault: {
    priority: 4,
    words: ['買菜', '便當', '買了', '買', '花費', '花錢', '花了', '付錢', '付款', '記帳', '購物', '菜'],
    // ★ 「花了 50 元」「50 塊」→ 金庫（並抓出金額）
    //   ⚠️ 金額單位必填，避免「花 30 分鐘運動」被誤判成花費。
    patterns: [
      { re: /花(?:了|費)?\s*(\d+(?:\.\d+)?)\s*(?:元|圓|塊|塊錢|台幣|新台幣|\$)/, name: '花費', group: 1 },
      { re: /(\d+(?:\.\d+)?)\s*(?:元|圓|塊|塊錢|台幣|新台幣|\$)/, name: '花費', group: 1 },
    ],
  },
  garden: {
    priority: 3,
    words: ['散步', '運動', '走路', '健走', '慢跑', '做操', '澆花', '園藝', '公園', '花圃'],
    patterns: [],
  },
  social: {
    priority: 5,
    words: ['打電話', '聊天', '泡茶', '喝茶', '關心', '聚會', '拜訪', '朋友'],
    patterns: [],
  },
  wellness: {
    priority: 6,
    words: ['量了血壓', '量血壓', '洗完澡', '洗了澡', '洗澡', '打掃', '掃地', '伸展', '拉筋', '刷完牙', '刷牙', '保健', '按摩', '健康'],
    patterns: [],
  },
};

/** 語音關鍵字 → 建議帶入的「項目名稱」 */
export const VOICE_NAME_MAP = {
  吃藥了: '吃藥', 吃藥: '吃藥', 服藥: '吃藥', 吞了藥: '吃藥', 吞藥: '吃藥', 藥丸: '吃藥', 藥水: '吃藥',
  感冒藥: '感冒藥', 感冒: '感冒藥', 血壓藥: '血壓藥', 血壓: '量血壓', 藥: '吃藥',
  喝水: '喝水', 喝杯水: '喝水', 飲水: '喝水', 喝了水: '喝水', 水: '喝水',
  買菜: '買菜', 便當: '便當', 買了: '買東西', 買: '買東西', 花費: '花費', 花錢: '花費',
  付錢: '花費', 付款: '花費', 記帳: '記帳', 購物: '購物', 菜: '買菜', 花了: '花費',
  散步: '散步', 運動: '運動', 走路: '散步', 健走: '健走', 慢跑: '慢跑', 做操: '做操',
  澆花: '澆花', 園藝: '園藝', 公園: '去公園', 花圃: '花圃',
  打電話: '打電話', 聊天: '聊天', 泡茶: '泡茶', 喝茶: '泡茶', 關心: '關心朋友',
  聚會: '聚會', 拜訪: '拜訪朋友', 朋友: '見朋友',
  量了血壓: '量血壓', 量血壓: '量血壓', 洗完澡: '洗澡', 洗了澡: '洗澡', 洗澡: '洗澡',
  打掃: '打掃', 掃地: '打掃', 伸展: '伸展', 拉筋: '伸展', 刷完牙: '刷牙', 刷牙: '刷牙',
  保健: '保健', 按摩: '按摩', 健康: '保健',
};

/** 使用者切換類別時，預填的項目名稱 */
export const VOICE_DEFAULT_NAMES = {
  medicine: '吃藥',
  water: '喝水',
  vault: '花費',
  garden: '散步',
  social: '聊天',
  wellness: '保健',
};

/** 語音關鍵字對應（Phase 1 舊格式，保留相容） */
export const VOICE_KEYWORDS = Object.entries(VOICE_RULES).map(([type, rule]) => ({
  type,
  words: rule.words,
}));

/* ---------------------------------------------------------------------------
   鼓勵話語（依進度／里程碑使用）
   ------------------------------------------------------------------------- */
export const CHEERS = {
  record: ['記下來了，讚讚！', '很好很好，繼續保持！', '又完成一件好事！'],
  achieved: ['哇！城市又長大一點！', '真棒，今天也有好好照顧自己！'],
  milestone: ['解鎖新東西了，真厲害！'],
  postcard: ['今天也好好照顧自己喔！', '平凡的一天，也很珍貴。'],
};
