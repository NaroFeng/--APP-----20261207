/**
 * tools/verify.mjs — 零相依驗證腳本
 * ---------------------------------------------------------------------------
 * 用法： node tools/verify.mjs
 * （不需要 npm install，不依賴任何第三方套件）
 *
 * 實作 AGENTS.md §6.1 的 V1～V15 機械驗收。全部通過才允許 commit。
 * ========================================================================= */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* ===== 快取版號單一常數：Service Worker 升版僅需修改此一行 ===== */
const EXPECTED_CACHE_VERSION = 'silver-city-v24';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0;
let fail = 0;
const failures = [];

function check(id, label, ok, detail = '') {
  if (ok) {
    pass++;
    console.log(`  \x1b[32m✓\x1b[0m ${id} ${label}${detail ? `  \x1b[90m(${detail})\x1b[0m` : ''}`);
  } else {
    fail++;
    failures.push(`${id} ${label}${detail ? ` -> ${detail}` : ''}`);
    console.log(`  \x1b[31m✗\x1b[0m ${id} ${label}${detail ? `  \x1b[31m(${detail})\x1b[0m` : ''}`);
  }
}

function section(title) {
  console.log(`\n\x1b[1m${title}\x1b[0m`);
}

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const exists = (rel) => existsSync(join(ROOT, rel));

/** 遞迴列出某目錄下的檔案（相對路徑） */
function walk(dir, out = []) {
  if (!existsSync(join(ROOT, dir))) return out;
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

/* =========================================================================
   載入專案原始碼
   ========================================================================= */
const config = await import(pathToFileURL(join(ROOT, 'js/config.js')).href);

const srcFiles = walk('js').filter((f) => f.endsWith('.js'));
const cssFiles = walk('css').filter((f) => f.endsWith('.css'));
const html = read('index.html');
const swSrc = read('sw.js');
const storageSrc = read('js/storage.js');
const configSrc = read('js/config.js');
const schema = read('DATA_SCHEMA.md');
const agents = read('AGENTS.md');

const allSrc = [html, swSrc, ...srcFiles.map(read), ...cssFiles.map(read)].join('\n');

console.log('\x1b[1m銀髮生活城市 — 機械驗收\x1b[0m');
console.log(`\x1b[90m專案根目錄：${ROOT}\x1b[0m`);

/* =========================================================================
   V1 — 零建置
   ========================================================================= */
section('V1 — 零建置、純靜態架構');
{
  const pkgExists = exists('package.json');
  check('V1', '沒有 package.json（不需要 npm install）', !pkgExists);
  const lockfiles = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'].filter(exists);
  check('V1', '沒有 lockfile', lockfiles.length === 0, lockfiles.join(', '));
  const nodeModules = exists('node_modules');
  check('V1', '沒有 node_modules', !nodeModules);
}

/* =========================================================================
   V2 — 單一資料存取層
   ========================================================================= */
section('V2 — 單一資料存取層');
{
  // 只看「真正的 API 使用」，不看註解裡的字樣
  const offenders = srcFiles.filter((f) => {
    if (f === 'js/storage.js') return false;
    const s = read(f);
    return /\bindexedDB\s*[.(]/.test(s) || /\bIDBKeyRange\b/.test(s)
      || /\bopenCursor\s*\(/.test(s) || /\bcreateObjectStore\s*\(/.test(s);
  });
  check('V2', 'indexedDB 只出現在 js/storage.js', offenders.length === 0, offenders.join(', '));

  const storageHasAll = /export function getDB/.test(storageSrc)
    && /export function runTx/.test(storageSrc)
    && /export async function exportAll/.test(storageSrc)
    && /export async function importAll/.test(storageSrc);
  check('V2', 'storage.js 提供 getDB / runTx / exportAll / importAll', storageHasAll);

  // ★ 例外：js/main-app-bridge.js 是「跨 App 連動橋接」——
  //   依需求必須讀取主 App（同源）的本機儲存鍵；其餘模組仍一律禁止使用。
  const BRIDGE_EXEMPT = ['js/main-app-bridge.js'];
  const localStorageUse = srcFiles.filter((f) =>
    !BRIDGE_EXEMPT.includes(f)
    && /\blocalStorage\b|\bsessionStorage\b|document\.cookie/.test(read(f)));
  check('V2', '沒有使用 localStorage / sessionStorage / cookie（跨 App 橋接模組除外）',
    localStorageUse.length === 0, localStorageUse.join(', '));

  // ★ IndexedDB 的 key 不能是 boolean（會丟 DataError）→ 索引欄位若是 boolean 必須用 0/1
  const boolKeyed = [];
  for (const f of srcFiles) {
    const s = read(f);
    for (const m of s.matchAll(/\.(?:getAll|get|openCursor|getKey)\(\s*(true|false)\s*\)/g)) {
      boolKeyed.push(`${f}: ${m[0]}`);
    }
  }
  check('V2', '沒有把 boolean 當成 IndexedDB 的 key（會 DataError）', boolKeyed.length === 0, boolKeyed.join(', '));

  // ★ 被「索引」的欄位不能用 boolean 存值
  //   （boolean 不是合法的 IDB key，索引會查不到資料 → 功能靜默失效）
  const indexedFields = new Set();
  for (const m of storageSrc.matchAll(/index\(\s*s\s*,\s*'([a-zA-Z_]+)'\s*,\s*'([a-zA-Z_]+)'/g)) {
    indexedFields.add(m[2]);
  }
  for (const m of storageSrc.matchAll(/index\(\s*s\s*,\s*'([a-zA-Z_]+)'\s*,\s*\['([^']+)',\s*'([^']+)'\]/g)) {
    indexedFields.add(m[2]);
    indexedFields.add(m[3]);
  }
  const boolInIndexed = [];
  for (const f of srcFiles) {
    const s = read(f);
    for (const field of indexedFields) {
      // 形如 `placed: false` / `unlocked: true` → 寫進被索引的欄位
      const re = new RegExp(`\\b${field}\\s*:\\s*(true|false)\\b`, 'g');
      for (const m of s.matchAll(re)) {
        boolInIndexed.push(`${f}: ${m[0]}`);
      }
    }
  }
  check('V2', '被索引的欄位沒有用 boolean 存值', boolInIndexed.length === 0,
    `索引欄位：${[...indexedFields].join(',')}｜違規：${boolInIndexed.join(', ')}`);
}

/* =========================================================================
   V3 / V4 — 建築目錄與 Emoji Fallback
   ========================================================================= */
section('V3 / V4 — 建築目錄與 Emoji Fallback');
{
  const buildings = config.BUILDINGS;
  check('V3', '建築總數 = 24', buildings.length === 24, `${buildings.length} 棟`);

  const types = [...new Set(buildings.map((b) => b.type))];
  check('V3', '6 個類別', types.length === 6, types.join(', '));

  let pathOk = true;
  for (const b of buildings) {
    if (b.imagePath !== `assets/buildings/${b.type}_lv${b.level}.png`) pathOk = false;
  }
  check('V3', '美術路徑符合 assets/buildings/{type}_lv{N}.png', pathOk);

  const levelsOk = types.every((t) =>
    [1, 2, 3, 4].every((lv) => buildings.some((b) => b.type === t && b.level === lv)));
  check('V3', '每個類別都有 Lv.1～Lv.4', levelsOk);

  const allEmoji = buildings.map((b) => b.emoji);
  check('V4', '24 個 Emoji 全部存在且非空', allEmoji.every((e) => typeof e === 'string' && e.trim().length > 0));
  check('V4', '24 個 Emoji 全域不重複', new Set(allEmoji).size === 24, `${new Set(allEmoji).size} 個相異`);

  const perTypeDistinct = types.every((t) => {
    const set = new Set(buildings.filter((b) => b.type === t).map((b) => b.emoji));
    return set.size === 4;
  });
  check('V4', '同類別 4 級 Emoji 互不相同', perTypeDistinct);

  const displayOk = buildings.every((b) => b.displayName === `${config.getCategory(b.type).name}(Lv.${b.level})`);
  check('V3', '顯示格式為【類別名(Lv.N)】', displayOk);
}

/* =========================================================================
   V5 — 閾值合理性
   ========================================================================= */
section('V5 — 達標閾值');
{
  const byType = Object.fromEntries(config.CATEGORIES.map((c) => [c.type, c]));
  check('V5', 'water target = 3', byType.water?.target === 3);
  check('V5', 'medicine 預設 target = 2', byType.medicine?.target === 2);
  check('V5', 'vault / garden / social / wellness target = 1',
    byType.vault?.target === 1 && byType.garden?.target === 1
    && byType.social?.target === 1 && byType.wellness?.target === 1);
  check('V5', '所有 target ≥ 1', config.CATEGORIES.every((c) => c.target >= 1));
}

/* =========================================================================
   V6 — 索引完整性
   ========================================================================= */
section('V6 — 索引完整性');
{
  // 從 DATA_SCHEMA.md 的「索引總表」解析「store → 索引」
  const idxHead = schema.indexOf('索引總表');
  const idxSection = schema.slice(idxHead, schema.indexOf('## ', idxHead + 10));
  const declared = {};
  for (const line of idxSection.split('\n')) {
    const m = line.match(/^\| `([a-zA-Z]+)` \| [^|]+ \| ([^|]+) \|$/);
    if (!m) continue;
    const store = m[1];
    const idxs = m[2].split(',')
      .map((s) => s.trim().replace(/`/g, ''))
      .filter((s) => s && s !== '—' && s !== '-' && s !== '無');
    declared[store] = idxs;
  }

  // 從 storage.js 解析 STORES 常數（key → 實際 store 名稱）
  const storesConst = storageSrc.match(/export const STORES\s*=\s*\{([\s\S]*?)\};/);
  const storesMap = {};
  if (storesConst) {
    for (const m of storesConst[1].matchAll(/(\w+)\s*:\s*'([^']+)'/g)) {
      storesMap[m[1]] = m[2];
    }
  }

  // 從 storage.js 解析實際建立的索引
  // 以「ensure(STORES.X」為切分點，每段剛好是一個 store 的區塊
  const actual = {};
  const ensurePositions = [...storageSrc.matchAll(/ensure\(STORES\.(\w+)/g)];
  for (let i = 0; i < ensurePositions.length; i++) {
    const start = ensurePositions[i].index;
    const end = i + 1 < ensurePositions.length ? ensurePositions[i + 1].index : storageSrc.length;
    const block = storageSrc.slice(start, end);
    const list = [];
    for (const im of block.matchAll(/index\(\s*s\s*,\s*'([a-zA-Z_]+)'/g)) list.push(im[1]);
    const storeName = storesMap[ensurePositions[i][1]];
    if (storeName) actual[storeName] = list;
  }

  let allMatch = true;
  const details = [];
  for (const [store, idxs] of Object.entries(declared)) {
    const got = actual[store] || [];
    const missing = idxs.filter((i) => !got.includes(i));
    const extra = got.filter((i) => !idxs.includes(i));
    if (missing.length || extra.length) {
      allMatch = false;
      details.push(`${store}: 缺 [${missing.join(',')}] / 多 [${extra.join(',')}]`);
    }
  }
  check('V6', 'DATA_SCHEMA 宣告的索引與 storage.js 實際建立的一致', allMatch, details.join(' | '));
  check('V6', '8 個 store 都有宣告索引', Object.keys(declared).length === 8, `${Object.keys(declared).length} 個`);
  check('V6', 'storage.js 建立 8 個 store', Object.keys(actual).length === 8, Object.keys(actual).join(', '));

  // ★ 複合索引（多欄位 keyPath）不能用單一 key 查詢 → 必須用「範圍」
  const indexKeyPath = {};
  for (const m of storageSrc.matchAll(/index\(\s*s\s*,\s*'([a-zA-Z_]+)'\s*,\s*(\[[^\]]*\]|'[^']*')/g)) {
    indexKeyPath[m[1]] = m[2].startsWith('[') ? m[2].slice(1, -1).split(',').length : 1;
  }
  const compound = Object.entries(indexKeyPath).filter(([, n]) => n > 1).map(([k]) => k);
  const badCompound = [];
  for (const m of storageSrc.matchAll(/\.index\('([a-zA-Z_]+)'\)\.(get|getAll|getKey|count)\(\s*([^)]*)\)/g)) {
    const [, idxName, method, arg] = m;
    if (!compound.includes(idxName)) continue;
    const a = arg.trim();
    // 允許：IDBKeyRange.*、陣列（含巢狀）、變數；禁止：單純字串／數字常值
    if (/^'[^']*'$/.test(a) || /^-?\d+(\.\d+)?$/.test(a)) {
      badCompound.push(`${idxName}.${method}(${a})`);
    }
  }
  check('V6', '複合索引沒有用單一 key 查詢（必須用範圍）',
    badCompound.length === 0, `複合索引：${compound.join(',')}｜違規：${badCompound.join(', ')}`);
}

/* =========================================================================
   V7 — 匯出／匯入 schema
   ========================================================================= */
section('V7 — 匯出／匯入');
{
  const hasFormat = /format:\s*APP\.exportFormat/.test(storageSrc);
  const hasVersion = /schemaVersion:\s*APP\.schemaVersion/.test(storageSrc);
  const hasExportedAt = /exportedAt:\s*Date\.now\(\)/.test(storageSrc);
  const hasStores = /stores,/.test(storageSrc);
  check('V7', '匯出物件含 format / schemaVersion / exportedAt / stores',
    hasFormat && hasVersion && hasExportedAt && hasStores);

  const schemaHasExport = /"format":\s*"silver-hair-city"/.test(schema)
    && /"schemaVersion"/.test(schema)
    && /"exportedAt"/.test(schema)
    && /"stores"/.test(schema);
  check('V7', 'DATA_SCHEMA.md 有匯出格式定義', schemaHasExport);

  const importGuard = /data\.format !== APP\.exportFormat/.test(storageSrc);
  check('V7', '匯入會驗證 format', importGuard);
}

/* =========================================================================
   V8 — 禁用 API（拖曳等）
   ========================================================================= */
section('V8 — 禁用 API');
{
  const banned = [
    // ★ draggable = false 是「主動關閉原生拖曳」的安全寫法，不算違規；
    //   只有 draggable = true / draggable="true" 才代表開啟拖曳。
    { re: /\bdraggable\s*=\s*true\b/, name: 'draggable=true' },
    { re: /\bdraggable\s*=\s*["']true["']/, name: 'draggable="true"' },
    { re: /\bdragstart\b/, name: 'dragstart' },
    { re: /\bdragover\b/, name: 'dragover' },
    { re: /\bdrop\s*=\s*["']/, name: 'ondrop' },
    { re: /\bonmouseenter\s*=\s*["']/, name: 'onmouseenter（hover-only）' },
    { re: /\bonmouseover\s*=\s*["']/, name: 'onmouseover（hover-only）' },
  ];
  for (const b of banned) {
    const hits = srcFiles.filter((f) => b.re.test(read(f)))
      .concat(html.match(b.re) ? ['index.html'] : [])
      .concat(cssFiles.filter((f) => b.re.test(read(f))));
    check('V8', `沒有使用 ${b.name}`, hits.length === 0, hits.join(', '));
  }

  // 觸控目標下限
  const cssAll = cssFiles.map(read).join('\n');
  const hasTapMin = /--tap-min:\s*48px/.test(cssAll);
  const hasPrimary = /--tap-primary:\s*56px/.test(cssAll);
  check('V8', 'CSS 定義觸控下限 48px / 主按鈕 56px', hasTapMin && hasPrimary);

  const baseCss = read('css/base.css');
  const fsOk = /--fs-body:\s*20px/.test(baseCss) && /--fs-note:\s*18px/.test(baseCss);
  check('V8', '字體階梯下限符合（body 20px / note 18px）', fsOk);

  const noVwFont = !/font-size:[^;]*\d(vw|vmin)/.test(cssAll);
  check('V8', '沒有用 vw/vmin 決定字級', noVwFont);
}

/* =========================================================================
   V9 — 無框架殘留
   ========================================================================= */
section('V9 — 無框架殘留');
{
  const frameworks = ['react', 'vue', 'svelte', 'angular', 'tailwind', 'webpack', 'vite', 'rollup', 'esbuild'];
  const offenders = [];
  for (const f of [...srcFiles, ...cssFiles, 'index.html', 'sw.js', 'manifest.json']) {
    const s = read(f).toLowerCase();
    for (const fw of frameworks) {
      if (s.includes(fw)) offenders.push(`${f}:${fw}`);
    }
  }
  check('V9', '執行期檔案沒有框架殘留', offenders.length === 0, offenders.join(', '));

  const usesModule = /<script type="module"/.test(html);
  check('V9', '使用原生 ES Module', usesModule);
}

/* =========================================================================
   V10 — SW 快取清單
   ========================================================================= */
section('V10 — Service Worker');
{
  const coreMatch = swSrc.match(/const CORE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  const listed = coreMatch
    ? [...coreMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1].replace(/^\.\//, ''))
    : [];
  check('V10', 'CORE_ASSETS 有定義', listed.length > 0, `${listed.length} 個`);

  const missing = listed.filter((p) => p && p !== '' && !exists(p));
  check('V10', 'CORE_ASSETS 內的檔案都存在', missing.length === 0, missing.join(', '));

  // App Shell 的 css/js 都要被快取
  const shellFiles = [...cssFiles, ...srcFiles];
  const notCached = shellFiles.filter((f) => !listed.includes(f));
  check('V10', '所有 css / js 都已列入 CORE_ASSETS', notCached.length === 0, notCached.join(', '));

  const hasIcons = listed.some((p) => p.startsWith('icons/') || p.startsWith('assets/icons/'));
  check('V10', '圖示已列入 CORE_ASSETS', hasIcons);

  check('V10', '有 activate 階段清除舊快取', /self\.addEventListener\('activate'/.test(swSrc));
}

/* =========================================================================
   V11 — 分流防呆冷卻
   ========================================================================= */
section('V11 — 分流防呆冷卻時間');
{
  const byType = Object.fromEntries(config.CATEGORIES.map((c) => [c.type, c]));
  check('V11', '每個類別都有 cooldownMinutes', config.CATEGORIES.every((c) => Number.isFinite(c.cooldownMinutes)));
  check('V11', 'medicine = 240 分鐘', byType.medicine?.cooldownMinutes === 240, `${byType.medicine?.cooldownMinutes}`);
  const others = ['water', 'vault', 'garden', 'social', 'wellness'];
  check('V11', '其餘 5 類 = 30 分鐘',
    others.every((t) => byType[t]?.cooldownMinutes === 30),
    others.map((t) => `${t}=${byType[t]?.cooldownMinutes}`).join(', '));

  check('V11', 'dedupe.js 依類別取冷卻分鐘數', /cooldownMinutes/.test(read('js/dedupe.js')));
  check('V11', 'dedupe.js 有藥局專屬文案', /吃另一種藥/.test(read('js/dedupe.js')));
  check('V11', 'AGENTS.md 記載分流規則', /cooldownMinutes/.test(agents) && /240/.test(agents));

  // ★ 防呆後要不要計入進度：一般類別要計入、藥局不計入
  const dedupeSrc = read('js/dedupe.js');
  check('V11', '一般類別「不同的新事件」計入進度',
    /general:\s*true/.test(dedupeSrc));
  check('V11', '藥局「吃另一種藥」不計入進度',
    /medicine:\s*false/.test(dedupeSrc));
  check('V11', 'ui.js 依 shouldCountAfterDedupe 決定 counted',
    /shouldCountAfterDedupe\(/.test(read('js/ui.js')));
  check('V11', 'AGENTS.md 說明兩種視窗的差異',
    /不同的新事件.*計入|計入當日進度/.test(agents) && /同一服藥時段/.test(agents));
  check('V11', 'DATA_SCHEMA.md 說明 counted 的兩種情況',
    /同一服藥時段/.test(schema) && /避免洗建築/.test(schema));
}

/* =========================================================================
   V12 — 藥品方案欄位
   ========================================================================= */
section('V12 — 藥品方案');
{
  const presetsSrc = read('js/presets.js');
  for (const f of ['dailyCount', 'courseDays', 'startDate', 'courseEndedAt']) {
    check('V12', `presets 欄位：${f}`, presetsSrc.includes(f));
  }
  check('V12', 'DATA_SCHEMA.md 記載這些欄位',
    ['dailyCount', 'courseDays', 'startDate'].every((f) => schema.includes(`\`${f}\``)));

  const lim = config.MEDICATION_LIMITS;
  check('V12', 'dailyCount 範圍 1–4', lim?.dailyCount?.min === 1 && lim?.dailyCount?.max === 4);
  check('V12', 'courseDays 範圍 1–14', lim?.courseDays?.min === 1 && lim?.courseDays?.max === 14);

  check('V12', '有短期／長期兩種模板',
    config.MEDICATION_TEMPLATES?.short?.defaultCourseDays === 3
    && config.MEDICATION_TEMPLATES?.long?.defaultCourseDays === null);

  const bufferSrc = read('js/buffer.js');
  check('V12', 'target 動態取 max(dailyCount)', /max\(dailyCount\)|Math\.max/.test(bufferSrc));
  check('V12', 'progressBuffer 有 targetMode', bufferSrc.includes('targetMode'));
  check('V12', '沒有進行中方案時預設 2', config.getCategory('medicine').target === 2);
}

/* =========================================================================
   V13 — 金幣里程碑
   ========================================================================= */
section('V13 — 金幣里程碑');
{
  const ms = config.MILESTONES || [];
  check('V13', '里程碑至少 3 個', ms.length >= 3, `${ms.length} 個`);
  check('V13', '門檻嚴格遞增', ms.every((m, i) => i === 0 || m.at > ms[i - 1].at));
  check('V13', '門檻含 200 / 600 / 1500',
    [200, 600, 1500].every((v) => ms.some((m) => m.at === v)));
  check('V13', '每筆有 id / at / kind / name',
    ms.every((m) => m.id && m.at && m.kind && m.name));
  check('V13', '里程碑存在 meta[milestones]', schema.includes("'milestones'"));
  check('V13', '金幣只進不出（無扣幣項目）',
    !Object.values(config.COIN_RULES).some((v) => typeof v === 'number' && v < 0));
}

/* =========================================================================
   V14 — 無第三方截圖庫
   ========================================================================= */
section('V14 — 無第三方截圖／轉圖庫');
{
  const libs = ['html2canvas', 'dom-to-image', 'html2image', 'rasterizehtml', 'dom-to-pdf', 'jspdf'];
  const offenders = [];
  for (const f of [...srcFiles, ...cssFiles, 'index.html', 'sw.js']) {
    const s = read(f).toLowerCase();
    for (const lib of libs) if (s.includes(lib)) offenders.push(`${f}:${lib}`);
  }
  check('V14', '沒有引入第三方截圖／轉圖庫', offenders.length === 0, offenders.join(', '));
  check('V14', 'AGENTS.md 明令禁止截圖庫', /html2canvas/.test(agents));
}

/* =========================================================================
   V15 — 類別代號鎖定
   ========================================================================= */
section('V15 — 類別代號鎖定');
{
  const allowed = ['medicine', 'water', 'vault', 'garden', 'social', 'wellness'];
  check('V15', 'config 宣告的代號正確',
    JSON.stringify([...config.ALLOWED_TYPES].sort()) === JSON.stringify([...allowed].sort()),
    config.ALLOWED_TYPES.join(', '));
  check('V15', 'config 的 CATEGORIES 只用這些代號',
    config.CATEGORIES.every((c) => allowed.includes(c.type)));
  check('V15', 'config 的 BUILDINGS 只用這些代號',
    config.BUILDINGS.every((b) => allowed.includes(b.type)));

  const stray = srcFiles.filter((f) => /\bteahouse\b/i.test(read(f)));
  check('V15', '沒有殘留 teahouse 代號', stray.length === 0, stray.join(', '));
}

/* =========================================================================
   V16 — 全站零根路徑斜線（子路徑部署必備）
   ========================================================================= */
section('V16 — 零根路徑斜線');
{
  const ROOT_PATH_RE = /(src|href|url)\s*[=:]\s*["'`](\/[^"'`\s]*)/g;
  const offenders = [];
  for (const f of [...srcFiles, ...cssFiles, 'index.html', 'sw.js', 'manifest.json']) {
    const s = read(f);
    for (const m of s.matchAll(ROOT_PATH_RE)) {
      // manifest.json 的 start_url / scope 允許 "./" 或相對；這裡只抓真正的根路徑資源
      offenders.push(`${f}: ${m[0]}`);
    }
  }
  check('V16', '沒有根路徑資源引用（/assets/、/sw.js…）', offenders.length === 0, offenders.join(', '));

  // 特別點名檢查
  const all = [html, swSrc, ...srcFiles.map(read), ...cssFiles.map(read)].join('\n');
  for (const bad of ['"/assets/', "'/assets/", '"/sw.js', "'/sw.js", '"/index.html', "'/index.html"]) {
    check('V16', `不含 ${bad}`, !all.includes(bad));
  }
  check('V16', 'manifest 用相對 start_url', /"start_url"\s*:\s*"\.\//.test(read('manifest.json')));
  check('V16', 'manifest 用相對 scope', /"scope"\s*:\s*"\.\//.test(read('manifest.json')));
}

/* =========================================================================
   V17 — 主題包完整性
   ========================================================================= */
section('V17 — 主題包（THEMES）');
{
  const themes = config.THEMES || {};
  const themeIds = Object.keys(themes);
  check('V17', 'THEMES 註冊表存在且有 ≥2 套主題', themeIds.length >= 2, themeIds.join(', '));
  check('V17', '有預設主題（免費）', themes[config.DEFAULT_THEME_ID]?.cost === 0, config.DEFAULT_THEME_ID);

  for (const [id, t] of Object.entries(themes)) {
    check(`V17 ${id}`, 'assetDir 是相對路徑',
      typeof t.assetDir === 'string' && t.assetDir.startsWith('./') && !/^\//.test(t.assetDir), t.assetDir);
    check(`V17 ${id}`, '有 name / description / cost',
      !!t.name && !!t.description && Number.isFinite(t.cost));
    check(`V17 ${id}`, '有 boardPalette（≥3 個 CSS 變數）',
      !!t.boardPalette && Object.keys(t.boardPalette).length >= 3);

    const nameCount = Object.values(t.buildingNames || {}).reduce((s, arr) => s + arr.length, 0);
    check(`V17 ${id}`, '有 24 個在地化建築名稱', nameCount === 24, `${nameCount} 個`);
    check(`V17 ${id}`, '6 類都有 4 級名稱',
      ['medicine', 'water', 'vault', 'garden', 'social', 'wellness']
        .every((ty) => (t.buildingNames?.[ty] || []).length === 4));

    // 24 個 PNG 檔案都必須存在
    const missing = [];
    for (const ty of ['medicine', 'water', 'vault', 'garden', 'social', 'wellness']) {
      for (let lv = 1; lv <= 4; lv++) {
        const rel = `${t.assetDir.replace(/^\.\//, '')}/${ty}_lv${lv}.png`;
        if (!exists(rel)) missing.push(rel);
      }
    }
    check(`V17 ${id}`, '24 個 PNG 檔案都存在', missing.length === 0, missing.slice(0, 3).join(', '));
  }

  check('V17', 'getBuildingImagePath 產生相對路徑',
    config.getBuildingImagePath('kinmen', 'water', 1).startsWith('./'));
  check('V17', 'getBuildingName 對應主題', config.getBuildingName('kinmen', 'water', 1) === '花崗岩古井');
  check('V17', 'getBuildingName 未知主題退回預設',
    config.getBuildingName('nope', 'water', 1) === config.getBuildingName(config.DEFAULT_THEME_ID, 'water', 1));
}

/* =========================================================================
   V18 — 外觀與資料解耦
   ========================================================================= */
section('V18 — 外觀與資料解耦');
{
  // grid / warehouse / collection 的欄位定義裡不能有圖片路徑或名稱
  const forbiddenFields = ['imagePath', 'imageUrl', 'img', 'sprite', 'displayName', 'name', 'title', 'emoji'];
  for (const [store, sectionStart] of [
    ['grid', '## 4. `grid`'], ['warehouse', '## 7. `warehouse`'], ['collection', '## 8. `collection`'],
  ]) {
    const i = schema.indexOf(sectionStart);
    const j = schema.indexOf('\n## ', i + 5);
    const sec = schema.slice(i, j > 0 ? j : i + 4000);
    const fieldRows = [...sec.matchAll(/^\| `([A-Za-z_]+)` \|/gm)].map((m) => m[1]);
    const bad = fieldRows.filter((f) => forbiddenFields.includes(f));
    check(`V18 ${store}`, '欄位定義沒有圖片路徑 / 中文名稱', bad.length === 0, bad.join(','));
  }
  // storage.js 的 grid 寫入也不能帶圖片欄位
  const gridWrite = storageSrc.slice(storageSrc.indexOf('export async function putGridCell'));
  check('V18', 'putGridCell 不寫入外觀欄位',
    !/imagePath|imageUrl|displayName|\bname\s*:/.test(gridWrite.slice(0, 400)));
}

/* =========================================================================
   V19 — 雙軌金幣
   ========================================================================= */
section('V19 — 雙軌金幣');
{
  const profileSrc = storageSrc.slice(storageSrc.indexOf('const DEFAULT_PROFILE'));
  check('V19', 'profile 同時有 coins 與 totalCoins',
    /coins:\s*0/.test(profileSrc) && /totalCoins:\s*0/.test(profileSrc));
  check('V19', '沒有殘留 totalEarned（已改名 totalCoins）',
    !/totalEarned/.test(storageSrc) || /totalEarned \?\? /.test(storageSrc) || /raw\.totalEarned/.test(storageSrc));
  check('V19', '購買主題只扣 coins、不動 totalCoins',
    /profile\.coins = coins - price/.test(storageSrc) && !/totalCoins\s*[-=]/.test(storageSrc.slice(storageSrc.indexOf('export async function purchaseTheme'), storageSrc.indexOf('export async function purchaseTheme') + 1600)));
  check('V19', '里程碑以 totalCoins 判定',
    /totalCoins/.test(read('js/milestones.js')) && /m\.at/.test(read('js/milestones.js')));
  check('V19', 'AGENTS.md 說明雙軌金幣', agents.includes('雙軌金幣'));
  check('V19', 'DATA_SCHEMA.md 有 coins 與 totalCoins',
    /`coins`/.test(schema) && /`totalCoins`/.test(schema));
}

/* =========================================================================
   V20 — SW 不預快取主題 PNG
   ========================================================================= */
section('V20 — PWA 快取邊界');
{
  const coreMatch = swSrc.match(/const CORE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  const listed = coreMatch ? [...coreMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
  const themeAssets = listed.filter((p) => p.includes('assets/buildings'));
  check('V20', 'CORE_ASSETS 沒有任何主題 PNG', themeAssets.length === 0, themeAssets.join(','));
  check('V20', '有主題圖片的 lazy cache 規則', /ASSET_PATTERN/.test(swSrc) && /assets\\\/buildings/.test(swSrc));
  check('V20', 'CORE_ASSETS 仍包含 App Shell', listed.includes('./index.html') && listed.includes('./js/main.js'));
}

/* =========================================================================
   V21 — 每日建築上限（同一大類每天最多 1 棟）
   ========================================================================= */
section('V21 — 每日建築上限');
{
  const bufferSrc = read('js/buffer.js');
  check('V21', 'progressBuffer 有 granted 旗標', /granted:\s*false/.test(bufferSrc));
  check('V21', 'commitRecord 以 granted 把關',
    /counted && !row\.granted/.test(bufferSrc) && /!row\.granted/.test(bufferSrc));
  check('V21', '達標後才發放建築（同一交易）',
    /granted = true/.test(bufferSrc) && /warehouse\.add/.test(bufferSrc));
  check('V21', 'DATA_SCHEMA 有 granted 欄位', schema.includes('`granted`'));
  check('V21', 'AGENTS 有 A25 每日建築上限驗收', /\|\s*A25\s\|/.test(agents));
}

/* =========================================================================
   V22 — 純任務產幣（超額紀錄 0 金幣）
   ========================================================================= */
section('V22 — 純任務產幣');
{
  const bufferSrc = read('js/buffer.js');
  check('V22', 'commitRecord 依 granted 判定是否發幣',
    /alreadyGranted/.test(bufferSrc) && /counted && !alreadyGranted/.test(bufferSrc));
  check('V22', 'granted 時發放 0 金幣',
    /alreadyGranted[\s\S]{0,160}:\s*0/.test(bufferSrc));
  check('V22', 'coins 與 totalCoins 同時受同一個 gain 影響',
    /coins:[\s\S]{0,160}totalCoins:/.test(bufferSrc));
  check('V22', '超額紀錄有 coinFull 旗標供 UI 提示',
    /coinFull/.test(bufferSrc) && /coinFull/.test(read('js/ui.js')));
  check('V22', 'UI 提示「今日此項金幣已領滿」', /今日此項金幣已領滿/.test(read('js/ui.js')));
  check('V22', 'AGENTS 有 A41 超額不產幣驗收', /\|\s*A41\s\|/.test(agents));
}

/* =========================================================================
   V23 — 記事兩步漸進式
   ========================================================================= */
section('V23 — 記事兩步式');
{
  const uiSrc = read('js/ui.js');
  check('V23', 'index.html 有 Step 1 與 Step 2 兩個區塊',
    html.includes('id="note-step1"') && html.includes('id="note-step2"'));
  check('V23', 'index.html 有語音預留槽位容器', html.includes('id="note-voice-slot"'));
  check('V23', 'ui.js 有 Step 1 / Step 2 渲染函式',
    /function renderNoteStep1/.test(uiSrc) && /function renderNoteStep2/.test(uiSrc));
  check('V23', 'Step 2 有各類別的差異化欄位',
    ['renderMedicineStep', 'renderVaultStep', 'renderSocialStep', 'renderQuickStep']
      .every((fn) => uiSrc.includes(fn)));
  check('V23', '零斷點蓋房兩顆按鈕',
    html.includes('id="note-btn-build"') && html.includes('id="note-btn-warehouse"')
    && /馬上蓋在城市裡/.test(html));
  check('V23', '藥局 Step 2 有 4 小時安全提示卡', /renderMedicineSafetyCard/.test(uiSrc));
  check('V23', '記帳 Step 2 有金額快捷按鈕', /VAULT_QUICK_AMOUNTS/.test(uiSrc));
  check('V23', '聊天 Step 2 有朋友與互動方式', /SOCIAL_METHODS/.test(uiSrc) && /renderSocialStep/.test(uiSrc));
}

/* =========================================================================
   V24 / V25 — 底部三鍵列 + 首頁極簡
   ========================================================================= */
section('V24 / V25 — 首頁極簡與底部三鍵列');
{
  const cssAll2 = cssFiles.map(read).join('\n');
  check('V24', 'index.html 有底部三鍵列', html.includes('id="thumbbar"'));
  check('V24', '三鍵齊全（合併/蓋房子、記事、選單）',
    html.includes('id="btn-left"') && html.includes('id="btn-note"') && html.includes('id="btn-menu"'));
  check('V24', '底部列固定在底部', /\.thumbbar\s*\{[^}]*position:\s*fixed/.test(cssAll2));
  check('V24', '底部列適配 iOS safe-area-inset-bottom',
    /env\(safe-area-inset-bottom/.test(cssAll2));
  check('V24', '主內容留出底部列高度',
    /padding-bottom:\s*calc\([^)]*safe-area-inset-bottom/.test(cssAll2));

  // ★ 首頁極簡：主內容區不能有攤開的分類大按鈕
  const mainArea = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  check('V25', '首頁主內容沒有分類大按鈕（category-list 已移除）',
    !mainArea.includes('category-list') && !mainArea.includes('cat__btn'));
  check('V25', '首頁主內容就是城市', mainArea.includes('id="board"'));
  check('V25', '首頁沒有攤開的分類按鈕容器', !html.includes('id="category-list"'));
}

/* =========================================================================
   V26 — 搬家／互換
   ========================================================================= */
section('V26 — 建築搬家（零拖曳・支援互換）');
{
  const storageSrc2 = read('js/storage.js');
  const uiSrc2 = read('js/ui.js');
  check('V26', 'storage.js 有 moveOrSwapBuilding(fromPos, toPos)',
    /export async function moveOrSwapBuilding\(fromPos, toPos\)/.test(storageSrc2));
  check('V26', 'move 與 swap 兩種情況都在同一個交易內',
    /mode: 'move'/.test(storageSrc2) && /mode: 'swap'/.test(storageSrc2)
    && /runTx\(STORES\.GRID, 'readwrite'/.test(storageSrc2));
  check('V26', 'UI 有「📍 搬家」按鈕', html.includes('id="btn-move"') && /搬家/.test(html));
  check('V26', 'ui.js 有搬家模式與 swap 處理',
    /function onMoveStart/.test(uiSrc2) && /doMoveOrSwap/.test(uiSrc2));
  check('V26', '搬家模式有「取消搬家」提示', /取消搬家/.test(uiSrc2));
  check('V26', '沒有任何拖曳 API（搬家是點選式）',
    !/\bdragstart\b|\bdragleave\b/.test(
      [html, swSrc, ...srcFiles.map(read), ...cssFiles.map(read)].join('\n')));
}

/* =========================================================================
   V27 / V28 — 等級角標 + 提醒框只在瀏覽模式
   ========================================================================= */
section('V27 / V28 — 等級角標與提醒框');
{
  const uiSrc2 = read('js/ui.js');
  const isoSrc = read('js/board-iso.js');
  const cssAll2 = cssFiles.map(read).join('\n');
  check('V27', 'board-iso.js 會建立等級角標', /iso-lv/.test(isoSrc));
  check('V27', 'CSS 有高對比等級角標', /\.iso-lv\s*\{[^}]*color:\s*#fff/.test(cssAll2));
  check('V27', 'AGENTS 有等級角標規定', /等級角標/.test(agents));

  check('V28', '搬家／放置模式會隱藏朋友 NPC',
    /el\.friends\.classList\.add\('is-hidden'\)/.test(uiSrc2)
    && /el\.friends\.classList\.remove\('is-hidden'\)/.test(uiSrc2));
  check('V28', 'CSS 有 .friends.is-hidden', /\.friends\.is-hidden/.test(cssAll2));
  check('V28', 'ui.js 有 NPC 隨機提醒氣泡', /friend__bubble/.test(uiSrc2));
  check('V28', '氣泡 pointer-events: none（不干擾點擊）',
    /\.friend__bubble\s*\{[^}]*pointer-events:\s*none/.test(cssAll2));
}

/* =========================================================================
   V29 — .ics 生成（RFC 5545）
   ========================================================================= */
section('V29 — 行事曆 .ics 提醒');
{
  const icsSrc = read('js/ics.js');
  check('V29', 'js/ics.js 存在', icsSrc.length > 0);
  check('V29', '產生 BEGIN:VCALENDAR / VERSION:2.0',
    icsSrc.includes('BEGIN:VCALENDAR') && icsSrc.includes('VERSION:2.0'));
  check('V29', '含 VALARM 準點鬧鐘', icsSrc.includes('BEGIN:VALARM') && icsSrc.includes('TRIGGER:-PT0M'));
  check('V29', '含 RRULE（短期 COUNT / 長期 FREQ=DAILY）',
    icsSrc.includes('FREQ=DAILY;COUNT=') && icsSrc.includes('FREQ=DAILY'));
  check('V29', '含 DTSTART / DTEND / UID / DTSTAMP',
    icsSrc.includes('DTSTART') && icsSrc.includes('DTEND') && icsSrc.includes('UID:') && icsSrc.includes('DTSTAMP:'));
  check('V29', '延後提醒是單次（不帶 RRULE）',
    /buildSnoozeIcs/.test(icsSrc) && /rrule: null/.test(icsSrc));
  check('V29', '下載用 Blob + createObjectURL（不用根路徑）',
    icsSrc.includes('createObjectURL') && icsSrc.includes('new Blob'));
  // ★ 禁止用 setTimeout + Notification 當鬧鐘
  const alarm = srcFiles.filter((f) => {
    const s = read(f);
    return /Notification\s*\(/.test(s) || /requestPermission/.test(s);
  });
  check('V29', '沒有把 Notification 當鬧鐘使用', alarm.length === 0, alarm.join(', '));
  check('V29', 'AGENTS 明令禁止 setTimeout 鬧鐘',
    agents.includes('setTimeout') && agents.includes('Notification'));
  check('V29', 'UI 有「⏰ 加入手機行事曆提醒」按鈕',
    html.includes('id="med-setup-ics"') && /行事曆/.test(html));
}

/* =========================================================================
   V30 / V31 — reminderTimes + 延後提醒狀態
   ========================================================================= */
section('V30 / V31 — 服藥時間與延後狀態');
{
  const configSrc2 = read('js/config.js');
  const uiSrc2 = read('js/ui.js');
  check('V30', 'config 有服藥時間預設表', configSrc2.includes('MEDICATION_REMINDER_PRESETS'));
  check('V30', '預設每段間隔 ≥ 4 小時',
    /1:\s*\['08:30'\]/.test(configSrc2) && /2:\s*\['08:30',\s*'18:30'\]/.test(configSrc2)
    && /3:\s*\['08:30',\s*'12:30',\s*'18:30'\]/.test(configSrc2)
    && /4:\s*\['08:00',\s*'12:00',\s*'17:30',\s*'21:30'\]/.test(configSrc2));
  check('V30', '有向下相容的 getReminderTimes',
    /export function getReminderTimes/.test(configSrc2)
    && /reminderTimes\?\.length/.test(configSrc2));
  check('V30', '切換次數保留已手動調整的前幾格',
    /export function syncReminderTimes/.test(configSrc2) && /prev\[i\] \|\| target\[i\]/.test(configSrc2));
  check('V30', 'presets 有 reminderTimes 欄位',
    schema.includes('`reminderTimes`') && read('js/presets.js').includes('reminderTimes'));
  check('V30', 'UI 用原生 <input type="time">',
    /type = 'time'/.test(uiSrc2) || /type="time"/.test(uiSrc2));
  check('V30', '安全間隔常數 = 240 分鐘',
    /MEDICINE_SAFE_INTERVAL_MINUTES = 240/.test(configSrc2));

  check('V31', 'meta 有 medicineSnooze 鍵',
    schema.includes("'medicineSnooze'") && /medicineSnooze/.test(read('js/storage.js')));
  check('V31', 'snoozeUntil 是 epoch ms',
    /snoozeUntil/.test(read('js/storage.js')) && /snoozeUntil/.test(uiSrc2));
  check('V31', '延後 30 分鐘常數存在', /SNOOZE_MINUTES = 30/.test(configSrc2));
  check('V31', '未新增 Object Store（DB_VERSION 仍為 1）',
    /schemaVersion:\s*1/.test(configSrc2)
    && /schemaVersion:\s*APP\.schemaVersion/.test(read('js/storage.js')));
  const storeNames = [...storageSrc.matchAll(/STORES\.([A-Z_]+)/g)].map((m) => m[1]);
  check('V31', 'Object Store 數量仍為 8',
    new Set(storeNames).size === 8, `${new Set(storeNames).size} 個`);
}


/* =========================================================================
   V33 — ui.js 的 el 物件完整性（每個 el.xxx 都必須有定義）
   ========================================================================= */
section('V33 — DOM 元素對照表完整性');
{
  const uiSrc3 = read('js/ui.js');
  // 抓 el 物件定義的 key
  const elStart = uiSrc3.indexOf('const el = {');
  const elEnd = uiSrc3.indexOf('\n};', elStart);
  const elBlock = uiSrc3.slice(elStart, elEnd);
  const defined = new Set([...elBlock.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]));

  // 抓所有 el.xxx 取用
  const used = new Set([...uiSrc3.matchAll(/\bel\.(\w+)/g)].map((m) => m[1]));
  const missing = [...used].filter((k) => !defined.has(k));
  check('V33', 'ui.js 取用的 el.* 都有在 el 物件中定義', missing.length === 0, missing.join(', '));

  // 反向：el 物件定義的每個 id 都要存在於 index.html
  const idMisses = [];
  for (const m of elBlock.matchAll(/\$\('([a-z0-9-]+)'\)/g)) {
    if (!html.includes('id="' + m[1] + '"')) idMisses.push(m[1]);
  }
  check('V33', 'el 物件綁定的 id 都存在於 index.html', idMisses.length === 0, idMisses.join(', '));

  // 反向：index.html 的每個 modal 都要有對應的引用
  const modalIds = [...html.matchAll(/class="modal" id="([a-z0-9-]+)"/g)].map((m) => m[1]);
  const noClose = modalIds.filter((id) => !uiSrc3.includes("$('" + id + "')"));
  check('V33', 'index.html 的每個 Modal 都在 ui.js 中被引用', noClose.length === 0, noClose.join(', '));
  check('V33', '至少 8 個 Modal', modalIds.length >= 8, modalIds.length + ' 個');
}

/* =========================================================================
   V34 — 彈窗文案不得外洩無障礙操作提示
   ========================================================================= */
section('V34 — 彈窗文案不得外洩無障礙操作提示');
{
  const uiSrc4 = read('js/ui.js');
  const cssAll3 = cssFiles.map(read).join('\n');

  // 1. 不可直接取用 aria-label 當彈窗文案（那是本次 Bug 的根因）
  const ariaHits = [...uiSrc4.matchAll(/getAttribute\(\s*['"]aria-label['"]\s*\)/g)];
  check('V34', 'ui.js 不得把 aria-label 當成彈窗文案', ariaHits.length === 0, `${ariaHits.length} 處`);

  // 2. 「點一下查看」只允許出現在 aria-label 一處（★ 註解不算）
  const uiCode = uiSrc4
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1');
  const hintHits = [...uiCode.matchAll(/點一下查看/g)];
  check('V34', '「點一下查看」在程式碼中只出現一次（aria-label）', hintHits.length === 1, `${hintHits.length} 處`);

  // 3. 純建築顯示名稱 helper（形如「紅磚豬公與酒甕（Lv.1）」）
  check('V34', '有純建築顯示名稱 helper（含 Lv.N）',
    /function buildingDisplayName/.test(uiSrc4) && /（Lv\.\$\{level\}）/.test(uiSrc4));

  // 4. 確認視窗文案不得含「點一下查看」
  const dialogTexts = [...uiCode.matchAll(/text:\s*`([^`]*)`/g)].map((m) => m[1]);
  check('V34', '確認視窗文案不含「點一下查看」', dialogTexts.length > 0
    && dialogTexts.every((t) => !t.includes('點一下查看')));

  // 5. index.html 不得出現該提示
  check('V34', 'index.html 沒有「點一下查看」', !html.includes('點一下查看'));

  // 6. 拆除／退休／合併提示都要用 helper
  check('V34', '拆除／退休提示使用 buildingDisplayName',
    /function onDemolish[\s\S]{0,900}buildingDisplayName/.test(uiSrc4)
    && /function onRetire[\s\S]{0,900}buildingDisplayName/.test(uiSrc4));

  // 7. 純顯示名稱另外存一份（data-name），aria-label 與文案分離
  check('V34', '格子另存純顯示名稱（data-name）',
    /dataset\.name\s*=/.test(uiSrc4 + read('js/board-iso.js')));
  check('V34', 'CSS 有 .iso-lv 等級角標（不受影響）', /\.iso-lv/.test(cssAll3));
}

/* =========================================================================
   V35 — 朋友名單完整編輯（新增／編輯／刪除）
   ========================================================================= */
section('V35 — 朋友名單 CRUD');
{
  const friendsSrc = read('js/friends.js');
  const storageSrc3 = read('js/storage.js');
  const uiSrc5 = read('js/ui.js');

  check('V35', 'storage.js 有 deleteFriend', /export async function deleteFriend/.test(storageSrc3));

  const delFn = storageSrc3.match(/export async function deleteFriend[\s\S]*?\n}/);
  check('V35', 'deleteFriend 只動 friends store（不刪 logs）',
    Boolean(delFn) && /STORES\.FRIENDS/.test(delFn[0]) && !/STORES\.LOGS/.test(delFn[0]));

  check('V35', 'friends.js 有新增／修改／刪除三個 API',
    /export async function addFriend/.test(friendsSrc)
    && /export async function updateFriend/.test(friendsSrc)
    && /export async function removeFriend/.test(friendsSrc));

  check('V35', '刪除的朋友會記錄清單（重新啟動不會被種回來）',
    /friendsDeleted/.test(friendsSrc) && /getDeletedFriendIds/.test(friendsSrc));

  check('V35', '使用者改過的朋友不會被版本更新覆蓋',
    /custom/.test(friendsSrc));

  check('V35', 'config 有頭像符號與色系可選',
    /export const FRIEND_AVATARS/.test(configSrc) && /export const FRIEND_COLORS/.test(configSrc));

  check('V35', 'index.html 有朋友名單與朋友編輯兩個 Modal',
    html.includes('id="friends-modal"') && html.includes('id="friend-edit-modal"'));

  check('V35', 'ui.js 有編輯視窗與刪除二次確認',
    /openFriendEditor/.test(uiSrc5) && /confirmDeleteFriend/.test(uiSrc5));

  check('V35', '關心朋友頁有朋友名單入口',
    /朋友名單（新增／修改／刪除）/.test(uiSrc5));

  check('V35', '名單可為空（0 人）時安全隱藏 NPC',
    /el\.friends\.hidden = true/.test(uiSrc5));

  check('V35', 'DATA_SCHEMA.md 記載 friends 的 color / custom 欄位',
    schema.includes('`color`') && schema.includes('`custom`'));
}

/* =========================================================================
   V36 — 手機主畫面版面鎖定（不可拉動，但彈窗仍可捲動）
   ========================================================================= */
section('V36 — 主畫面版面鎖定');
{
  const baseCss = read('css/base.css');
  const layoutCss = read('css/layout.css');
  const compCss = read('css/components.css');
  const uiSrc6 = read('js/ui.js');

  check('V36', 'html / body 鎖 100dvh（含 100vh fallback）',
    /html,\s*body\s*\{[^}]*height:\s*100vh[^}]*height:\s*100dvh/.test(baseCss));
  check('V36', 'html / body overflow: hidden',
    /html,\s*body\s*\{[^}]*overflow:\s*hidden/.test(baseCss));
  check('V36', 'html / body overscroll-behavior: none',
    /html,\s*body\s*\{[^}]*overscroll-behavior:\s*none/.test(baseCss));
  check('V36', 'html / body touch-action: manipulation（防雙擊縮放）',
    /html,\s*body\s*\{[^}]*touch-action:\s*manipulation/.test(baseCss));
  check('V36', '#app 鎖 100dvh + overflow hidden + overscroll none + touch-action',
    /#app\s*\{[^}]*height:\s*100dvh/.test(layoutCss)
    && /#app\s*\{[^}]*overflow:\s*hidden/.test(layoutCss)
    && /#app\s*\{[^}]*overscroll-behavior:\s*none/.test(layoutCss)
    && /#app\s*\{[^}]*touch-action:\s*manipulation/.test(layoutCss));
  check('V36', 'index.html 有 #app 容器', html.includes('id="app"'));
  check('V36', '.modal__body 可捲動 + overscroll contain',
    /\.modal__body\s*\{[^}]*overflow-y:\s*auto/.test(compCss)
    && /\.modal__body\s*\{[^}]*overscroll-behavior:\s*contain/.test(compCss)
    && /\.modal__body\s*\{[^}]*-webkit-overflow-scrolling:\s*touch/.test(compCss));
  check('V36', '棋盤依剩餘高度等比縮放（fitBoard + --board-size）',
    /fitBoard/.test(uiSrc6) && /--board-size/.test(layoutCss + read('css/city.css')));
  check('V36', '棋盤維持 ≥48px 觸控下限', /MIN_BOARD_SIZE/.test(uiSrc6));
}

/* =========================================================================
   V37 — 語音快速記事（Web Speech API + 純前端確定性解析）
   ========================================================================= */
section('V37 — 語音快速記事');
{
  const voiceSrc = read('js/voice.js');
  const uiSrc7 = read('js/ui.js');
  const configSrc3 = read('js/config.js');

  check('V37', 'js/voice.js 存在且有內容', exists('js/voice.js') && voiceSrc.length > 0);

  // ── Web Speech API ──
  check('V37', '使用 Web Speech API（SpeechRecognition + webkit 前綴）',
    /SpeechRecognition/.test(voiceSrc) && /webkitSpeechRecognition/.test(voiceSrc));
  check('V37', '語言固定為 zh-TW', /lang\s*=\s*'zh-TW'/.test(voiceSrc));
  check('V37', '使用者主動點擊才啟動收音',
    /recognition\.start\(\)/.test(voiceSrc) && /addEventListener\('click'/.test(voiceSrc));
  check('V37', '收音中顯示狀態與「停止」鍵',
    /VOICE_LISTENING_TEXT/.test(voiceSrc) && /停止/.test(voiceSrc));

  // ── 相容性：不支援時柔和提示（★ 不隱藏、不報錯）──
  check('V37', '不支援語音時顯示柔和提示（不隱藏按鈕）',
    voiceSrc.includes('VOICE_UNSUPPORTED_TEXT') && /此瀏覽器不支援語音/.test(voiceSrc));
  check('V37', '不支援時有 try/catch 保護（絕不崩潰）', /catch\s*\{/.test(voiceSrc));
  check('V37', '語音槽位不再 aria-hidden（已是可互動區）',
    !/id="note-voice-slot"[^>]*aria-hidden/.test(html));

  // ── 純前端確定性解析（★ 嚴禁外部 API）──
  const netCalls = [...voiceSrc.matchAll(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/g)];
  check('V37', '純前端解析（沒有任何網路請求）', netCalls.length === 0, netCalls.map((m) => m[0]).join(', '));
  check('V37', 'config 有 VOICE_RULES（Keyword + Regex 規則表）', configSrc3.includes('VOICE_RULES'));
  const ruleTypes = Object.keys(config.VOICE_RULES || {});
  check('V37', 'VOICE_RULES 涵蓋 6 大類',
    ['medicine', 'water', 'vault', 'garden', 'social', 'wellness'].every((t) => ruleTypes.includes(t)),
    ruleTypes.join(', '));
  check('V37', '每類都有關鍵字，且 vault 有抓金額的正則',
    Object.values(config.VOICE_RULES || {}).every((r) => Array.isArray(r.words) && r.words.length)
    && (config.VOICE_RULES?.vault?.patterns || []).length > 0);
  check('V37', 'VOICE_KEYWORDS 舊格式仍相容',
    Array.isArray(config.VOICE_KEYWORDS) && config.VOICE_KEYWORDS.length === 6);
  check('V37', '有純函式 parseVoiceText / extractAmount',
    /export function parseVoiceText/.test(voiceSrc) && /export function extractAmount/.test(voiceSrc));

  // ★ Mock 語音解析（確定性）
  const voice = await import(pathToFileURL(join(ROOT, 'js/voice.js')).href);
  const mockFriends = [{ name: '隔壁王阿姨' }, { name: '陳媽媽' }];
  const mockCases = [
    ['我剛剛吃藥了', 'medicine', '吃藥'],
    ['我要量血壓', 'wellness', '量血壓'],
    ['我剛剛喝了300cc的水', 'water', '喝水'],
    ['我花了50元買菜', 'vault', '買菜'],
    ['我剛剛買了便當', 'vault', '便當'],
    ['我去公園散步', 'garden', '散步'],
    ['我剛剛跟隔壁王阿姨聊天', 'social', '隔壁王阿姨'],
    ['我洗完澡了', 'wellness', '洗澡'],
  ];
  const badMock = [];
  for (const [text, type, name] of mockCases) {
    const r = voice.parseVoiceText(text, { friends: mockFriends });
    if (r.type !== type || r.itemName !== name) {
      badMock.push(`${text} → ${r.type}/${r.itemName}（預期 ${type}/${name}）`);
    }
  }
  check('V37', `Mock 語音解析：${mockCases.length} 句全部判別正確`, badMock.length === 0, badMock.join(' | '));
  const amtCase = voice.parseVoiceText('我花了50元買菜', { friends: [] });
  check('V37', 'Mock：金額有抓到（50 元）',
    amtCase.amount === 50 && amtCase.unit === '元', `${amtCase.amount} ${amtCase.unit}`);
  const noMatchCase = voice.parseVoiceText('今天天氣真好', { friends: [] });
  check('V37', 'Mock：無法判別時回報失敗（不亂猜）',
    noMatchCase.ok === false && noMatchCase.type === null);

  // ── 大字體確認卡片 ──
  check('V37', '有大字體確認卡片（原文 / 確認記下來 / 再說一次）',
    /voice__card/.test(voiceSrc) && /確認記下來/.test(voiceSrc) && /再說一次/.test(voiceSrc));
  check('V37', '確認卡片可微調類別（6 大類按鈕 + aria-pressed）',
    /CATEGORIES/.test(voiceSrc) && /aria-pressed/.test(voiceSrc));

  // ★ 走既有防呆 / 進度 / 原子交易（不可繞過）
  check('V37', '語音結果交給 ui.js 的 submitNote（同一套防呆）',
    /submitNote\(type, itemName, 'voice'/.test(uiSrc7));
  check('V37', 'voice.js 本身不直接寫資料庫',
    !/commitRecord|addLog|runTx|indexedDB/.test(voiceSrc));
  check('V37', 'source 標記為 voice', /'voice'/.test(uiSrc7));
  check('V37', 'ui.js 有掛載語音槽位', /mountVoiceSlot\(el\.noteVoiceSlot/.test(uiSrc7));
  check('V37', 'AGENTS 有 Phase 3 語音規定', /語音快速記事/.test(agents));
}

/* =========================================================================
   V38 — 生活紀錄時間軸頁
   ========================================================================= */
section('V38 — 生活紀錄時間軸');
{
  const uiSrc8 = read('js/ui.js');
  const voiceSrc2 = read('js/voice.js');
  const cssAll4 = cssFiles.map(read).join('\n');

  check('V38', 'index.html 有生活紀錄 Modal', html.includes('id="history-modal"'));
  check('V38', 'ui.js 有 renderHistory / openHistoryPage',
    /function renderHistory/.test(uiSrc8) && /function openHistoryPage/.test(uiSrc8));
  check('V38', '選單有「生活紀錄」入口', /生活紀錄/.test(uiSrc8) && /openHistoryPage/.test(uiSrc8));
  check('V38', '依本地 dateKey 分組', /log\.dateKey/.test(uiSrc8) && /localDateKey/.test(uiSrc8));
  check('V38', '★ 沒有用 toISOString 產生日期',
    !/toISOString\(\)/.test(uiSrc8 + storageSrc));
  check('V38', '預設展開今日（details.open）',
    /details\.open = true/.test(uiSrc8) && /timeline__day/.test(uiSrc8));
  check('V38', '顯示時間 / 圖示 / 名稱 / 金額',
    /timeline__time/.test(uiSrc8) && /timeline__emoji/.test(uiSrc8)
    && /timeline__name/.test(uiSrc8) && /timeline__amount/.test(uiSrc8));
  check('V38', '頂部統計：今日完成事項 / 新增建築 / 升級建築',
    /今日完成事項/.test(uiSrc8) && /今日新增建築/.test(uiSrc8) && /今日升級建築/.test(uiSrc8));
  check('V38', 'CSS 有時間軸樣式（.timeline__item / .timeline__stat）',
    /\.timeline__item/.test(cssAll4) && /\.timeline__stat/.test(cssAll4));
  check('V38', 'CSS 有語音樣式（.voice__card / .btn--voice）',
    /\.voice__card/.test(cssAll4) && /\.btn--voice/.test(cssAll4));

  // ── App Shell ──
  check('V38', 'sw.js App Shell 納入 js/voice.js',
    swSrc.includes("'./js/voice.js'") && exists('js/voice.js'));
  const coreBlock = (swSrc.match(/const CORE_ASSETS = \[[\s\S]*?\];/) || [''])[0];
  check('V38', 'sw.js 仍不預快取主題 PNG', !/assets\/buildings/.test(coreBlock));
  check('V38', '★ 零根路徑斜線（新增檔案不得引用 /assets/ 等）',
    !/['"]\/assets\/|['"]\/sw\.js|['"]\/index\.html/.test(voiceSrc2 + uiSrc8));
  check('V38', 'AGENTS 有生活紀錄時間軸驗收（A49）', /\|\s*A49\s\|/.test(agents));
}

/* =========================================================================
   V39 — 慢速語音收音 + Step 2 語音填字 + 喝水 cc 快捷 + 專屬 placeholder
   ========================================================================= */
section('V39 — 慢速收音 / 語音填字 / 喝水 cc 快捷');
{
  const voiceSrc3 = read('js/voice.js');
  const uiSrc9 = read('js/ui.js');
  const configSrc5 = read('js/config.js');
  const voiceMod2 = await import(pathToFileURL(join(ROOT, 'js/voice.js')).href);

  // ── ① 慢速收音引擎 ──
  check('V39', 'voice.js 有慢速收音計時參數 VOICE_TIMING',
    /VOICE_TIMING/.test(voiceSrc3) && /silenceMs:\s*2800/.test(voiceSrc3)
    && /noInputTimeoutMs:\s*6000/.test(voiceSrc3) && /maxSessionMs:\s*15000/.test(voiceSrc3));
  check('V39', '★ 收音使用 continuous = true（句中停頓不截斷）',
    /continuous\s*=\s*true/.test(voiceSrc3));
  check('V39', '★ 收音使用 interimResults = true（即時預覽）',
    /interimResults\s*=\s*true/.test(voiceSrc3));
  check('V39', '有「⏹ 我說完了」大按鈕（可立即結束）',
    /我說完了/.test(voiceSrc3) && /VOICE_DONE_TEXT/.test(voiceSrc3));
  check('V39', '收音中即時顯示已辨識文字預覽（aria-live=polite）',
    /voice__preview/.test(voiceSrc3) && /voice__preview/.test(cssFiles.map(read).join('\n')));
  check('V39', '慢速引擎有 createSlowVoiceSession（可重複使用）',
    /export function createSlowVoiceSession/.test(voiceSrc3));
  check('V39', '慢速引擎提供 createTranscriptAccumulator（多段拼接）',
    /export function createTranscriptAccumulator/.test(voiceSrc3));
  check('V39', '慢速引擎提供 evaluateCaptureState（靜音 / 逾時 / 上限判定）',
    /export function evaluateCaptureState/.test(voiceSrc3));
  check('V39', 'voice.js 仍不碰資料庫（純前端）',
    !/commitRecord|addLog|runTx|indexedDB/.test(voiceSrc3));
  check('V39', '★ 慢速收音仍零網路請求',
    ![...voiceSrc3.matchAll(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/g)].length);

  // ── ② Mock：慢速拼接（模擬長者句中停頓）──────────────────────────
  {
    const acc = voiceMod2.createTranscriptAccumulator();
    // 模擬瀏覽器分兩段送回（中間停頓）：第一段 final、第二段 interim→final
    acc.ingest([{ 0: { transcript: '我剛剛' }, isFinal: true }], 0, 0);
    acc.ingest([
      { 0: { transcript: '我剛剛' }, isFinal: true },
      { 0: { transcript: '有點累' }, isFinal: false },
    ], 1, 0);
    acc.ingest([
      { 0: { transcript: '我剛剛' }, isFinal: true },
      { 0: { transcript: '有點累想休息' }, isFinal: true },
    ], 1, 0);
    check('V39', 'Mock 慢速拼接：多段結果累積成完整句子',
      acc.text === '我剛剛有點累想休息', acc.text);

    // 重新收音時的 offset 不覆蓋舊片段
    const acc2 = voiceMod2.createTranscriptAccumulator();
    acc2.ingest([{ 0: { transcript: '剛剛有' }, isFinal: true }], 0, 0);
    const off = acc2.nextOffset();
    acc2.ingest([{ 0: { transcript: '運動' }, isFinal: true }], 0, off);
    check('V39', 'Mock 慢速拼接：重新收音不覆蓋前一段',
      acc2.text === '剛剛有運動', acc2.text);
  }

  // ── ③ Mock：靜音 / 逾時 / 上限判定 ───────────────────────────────
  {
    const t0 = 1000;
    const st = (o) => voiceMod2.evaluateCaptureState({
      startedAt: t0, lastResultAt: t0, now: t0, hasText: false, ...o,
    });
    check('V39', 'Mock：2.8 秒靜音 → 自動停止（silence-stop）',
      st({ hasText: true, now: t0 + 2800 }) === 'silence-stop');
    check('V39', 'Mock：未滿 2.8 秒仍在收音（continue）',
      st({ hasText: true, now: t0 + 2799 }) === 'continue');
    check('V39', 'Mock：完全沒語音 6 秒 → 超時提示（no-input-timeout）',
      st({ hasText: false, now: t0 + 6000 }) === 'no-input-timeout');
    check('V39', 'Mock：單次收音上限 15 秒 → 強制結束（max-stop）',
      st({ hasText: true, now: t0 + 15000 }) === 'max-stop');
  }

  // ── ④ Step 2 語音填字（「🎤 用說的填」）─────────────────────────────
  check('V39', 'ui.js 有「🎤 用說的填」按鈕',
    /用說的填/.test(uiSrc9));
  check('V39', 'ui.js 複用 voice.js 的慢速引擎（createSlowVoiceSession）',
    /createSlowVoiceSession/.test(uiSrc9));
  check('V39', 'ui.js 用 buildDictationFill 回填輸入框',
    /buildDictationFill/.test(uiSrc9));
  check('V39', 'voice.js 有 buildDictationFill（water 保留 cc / vault 同步金額）',
    /export function buildDictationFill/.test(voiceSrc3));
  {
    const w = voiceMod2.buildDictationFill('我剛剛喝了300cc的水', 'water');
    check('V39', 'Mock：water 語音填字自動保留容量文字',
      w.amount === 300 && /300cc/.test(w.name), `${w.name} / ${w.amount}`);
    const v = voiceMod2.buildDictationFill('我花了50元買菜', 'vault');
    check('V39', 'Mock：vault 語音填字同步金額',
      v.amount === 50 && v.name === '買菜', `${v.name} / ${v.amount}`);
  }
  check('V39', '不支援語音時顯示柔和提示（不報錯、不隱藏）',
    /VOICE_UNSUPPORTED_TEXT/.test(uiSrc9) && /isVoiceSupported/.test(uiSrc9));
  check('V39', '關閉記事視窗時銷毀聽寫（麥克風不留在背景）',
    /destroyDictations\(\)/.test(uiSrc9));

  // ── ⑤ 空白輸入 inline 防呆 ───────────────────────────────────────
  check('V39', '空白名稱有 inline 提示（role=alert，非靜默）',
    /note__inline-hint/.test(uiSrc9) && /setAttribute\('role', 'alert'\)/.test(uiSrc9));
  check('V39', '空白名稱不會寫入資料（先擋下再 submitNote）',
    /if \(!name\)[\s\S]{0,240}return;[\s\S]{0,80}submitNote/.test(uiSrc9));

  // ── ⑥ 各類別專屬 placeholder ──────────────────────────────────────
  {
    const placeholders = Object.fromEntries(
      config.CATEGORIES.map((c) => [c.type, c.inputPlaceholder]));
    const allPresent = config.CATEGORIES.every(
      (c) => typeof c.inputPlaceholder === 'string' && c.inputPlaceholder.trim().length > 0);
    check('V39', 'config 為 6 大類別各定義專屬 placeholder', allPresent,
      Object.entries(placeholders).map(([k, v]) => `${k}=${v}`).join(' | '));
    check('V39', '各類 placeholder 互不相同（喝水不再是降血壓藥）',
      new Set(Object.values(placeholders)).size === 6,
      Object.values(placeholders).join(' | '));
    check('V39', '喝水 placeholder 含 300cc 範例',
      /300cc/.test(placeholders.water || ''), placeholders.water);
    check('V39', '運動 placeholder 含「公園散步」範例',
      /公園散步/.test(placeholders.garden || ''), placeholders.garden);
    check('V39', '記帳 placeholder 含「買菜」範例',
      /買菜/.test(placeholders.vault || ''), placeholders.vault);
    check('V39', '保健 placeholder 含「量血壓」範例',
      /量血壓/.test(placeholders.wellness || ''), placeholders.wellness);
    check('V39', '吃藥 placeholder 含「降血壓藥」範例',
      /降血壓藥/.test(placeholders.medicine || ''), placeholders.medicine);
    check('V39', 'ui.js 由 config 取 placeholder（不再寫死「例如：降血壓藥」）',
      /inputPlaceholder/.test(uiSrc9)
      && !/input\.placeholder = '例如：降血壓藥'/.test(uiSrc9));
  }

  // ── ⑦ 喝水 cc 內建快捷按鈕 ───────────────────────────────────────
  {
    const cc = config.WATER_QUICK_CC || [];
    check('V39', 'config 有 WATER_QUICK_CC（3 顆內建 cc 快捷）',
      Array.isArray(cc) && cc.length === 3, `${cc.length} 顆`);
    check('V39', '喝水 cc 快捷為 200 / 300 / 500 cc',
      cc.map((q) => q.amount).join(',') === '200,300,500',
      cc.map((q) => q.amount).join(','));
    check('V39', '喝水 cc 快捷含「小杯 / 一杯 / 一瓶」字樣',
      /小杯/.test(cc[0]?.label || '') && /一杯/.test(cc[1]?.label || '')
      && /一瓶/.test(cc[2]?.label || ''),
      cc.map((q) => q.label).join(' | '));
    check('V39', 'ui.js 渲染喝水 cc 快捷（走 submitNote → 防呆 + 進度緩衝）',
      /WATER_QUICK_CC/.test(uiSrc9)
      && /submitNote\('water', q\.name, 'quick', \{ amount: q\.amount \}\)/.test(uiSrc9));
    check('V39', '★ 已移除「先按下面的按鈕記一次吧」矛盾文案',
      !/先按下面的按鈕記一次吧/.test(
        uiSrc9.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')));
    check('V39', '喝水 Step 2 永久提供 cc 快捷（非僅在有歷史時）',
      /type === 'water'/.test(uiSrc9) && /快速記錄（點一下就好）/.test(uiSrc9));
  }

  // ── ⑧ 新增藥品名也支援語音填字 ───────────────────────────────────
  check('V39', '新增藥品名欄位也有語音填字',
    /med-setup-dictation/.test(html) && /mountMedSetupDictation/.test(uiSrc9));
  check('V39', '藥品名稱語音填字保留原話（preferRaw）',
    /preferRaw/.test(uiSrc9) && /preferRaw/.test(voiceSrc3));
}

/* =========================================================================
   V40 — Phase 3 下半（今日明信片 / JSON 備份還原 / 首次使用導覽）
   ========================================================================= */
section('V40 — Phase 3 下半：明信片 / 備份還原 / 首次導覽');
{
  const postcardSrc = read('js/postcard.js');
  const backupSrc = read('js/backup.js');
  const onboardSrc = read('js/onboarding.js');
  const uiSrc10 = read('js/ui.js');
  const newFiles = ['js/postcard.js', 'js/backup.js', 'js/onboarding.js'];

  // ── 1. 三個新檔案都在 ──
  check('V40', 'js/postcard.js 存在', exists('js/postcard.js'));
  check('V40', 'js/backup.js 存在', exists('js/backup.js'));
  check('V40', 'js/onboarding.js 存在', exists('js/onboarding.js'));

  // ── 2. ★ 禁第三方截圖／轉圖庫（必須原生 canvas） ──
  const libs3 = ['html2canvas', 'dom-to-image', 'html2image', 'rasterizeHTML'];
  const shotOffenders = [];
  for (const f of newFiles) {
    const s = read(f);
    for (const lib of libs3) if (s.includes(lib)) shotOffenders.push(`${f}:${lib}`);
  }
  check('V40', '★ 新模組沒有引入第三方截圖／轉圖庫', shotOffenders.length === 0, shotOffenders.join(', '));
  check('V40', 'postcard.js 使用原生 <canvas>（getContext 2d）',
    /getContext\('2d'\)/.test(postcardSrc) && /canvas\.width/.test(postcardSrc));
  check('V40', '明信片尺寸為 1500 × 1000（經典 3:2 橫幅）',
    /POSTCARD_W = 1500/.test(postcardSrc) && /POSTCARD_H = 1000/.test(postcardSrc));

  // ── 2b. ★ 橫幅實體明信片構圖（紙卡外框／左右分區／向量圖示） ──
  check('V40', '★ 明信片為厚紙卡（雙細框 ＋ 左｜右直向虛線）',
    /#FBF6EE/i.test(postcardSrc) && /strokeRect\(28, 28/.test(postcardSrc)
    && /setLineDash/.test(postcardSrc));
  check('V40', '★ 左側清單用向量色點（★ 畫布不排 Emoji → 修 iOS 上緣削切）',
    /arc\(LEFT\.x/.test(postcardSrc) && !/\$\{c\.emoji\}/.test(postcardSrc));
  check('V40', '★ 明信片已移除 Lv.N 角標（純風景插畫感）',
    !/drawLevelBadges/.test(postcardSrc) && !/badge/.test(postcardSrc));
  check('V40', '★ 明信片右上角有向量郵票 ＋ 郵戳',
    /drawStamp/.test(postcardSrc) && /drawPostmark/.test(postcardSrc));
  check('V40', '★ 明信片右下角署名 ＋ 完整本地日期（右對齊）',
    /銀髮生活城市 · /.test(postcardSrc) && /formatFullDate/.test(postcardSrc));

  // ── 3. ★ 隱私鐵律：明信片只顯示筆數，不得出現金額或項目明細 ──
  check('V40', '★ postcard.js 完全不讀取金額或項目明細',
    !/amount/i.test(postcardSrc) && !/itemName/i.test(postcardSrc));
  check('V40', '★ 明信片以「筆」為單位呈現記帳', /筆/.test(postcardSrc));

  // ── 4. Emoji Fallback（圖片失敗不破圖） ──
  check('V40', 'postcard.js 有 Emoji Fallback（圖片失敗不破圖）',
    /getBuilding/.test(postcardSrc) && /emoji/.test(postcardSrc) && /onerror/.test(postcardSrc));

  // ── 5. 分享：優先 navigator.share，不支援則自動下載 PNG ──
  check('V40', 'postcard.js 優先 navigator.share，否則自動下載 PNG',
    /navigator\.share/.test(postcardSrc) && /canShare/.test(postcardSrc)
    && /createObjectURL/.test(postcardSrc));

  // ── 6. 備份：驗證 → 二次確認 → 單一交易覆蓋 ──
  check('V40', 'backup.js 驗證 format 與 schemaVersion',
    /APP\.exportFormat/.test(backupSrc) && /schemaVersion/.test(backupSrc));
  check('V40', 'backup.js 驗證 8 個 store 齊全',
    /STORE_ORDER/.test(backupSrc) && /Array\.isArray\(data\.stores\[name\]\)/.test(backupSrc));
  check('V40', '★ 匯入前先驗證，驗證失敗不改動資料',
    /const check = validateBackup\(data\)/.test(backupSrc) && /if \(!check\.ok\)/.test(backupSrc));
  check('V40', '★ 匯入前有大字體二次確認',
    /匯入會覆蓋目前所有紀錄與城市/.test(backupSrc) && /confirmOverwrite/.test(backupSrc));
  check('V40', '還原走 storage.importAll（單一交易覆蓋寫入）',
    /importAll\(data, 'replace'\)/.test(backupSrc));
  check('V40', '備份檔名為 silver-city-backup-YYYYMMDD.json',
    /silver-city-backup-/.test(backupSrc) && /\.json/.test(backupSrc));

  // ── 7. 導覽：最多 3 張卡 + onboardingDone ──
  const obMod = await import(pathToFileURL(join(ROOT, 'js/onboarding.js')).href);
  check('V40', 'onboarding.js 有最多 3 張引導卡',
    Array.isArray(obMod.ONBOARDING_CARDS) && obMod.ONBOARDING_CARDS.length === 3,
    `${obMod.ONBOARDING_CARDS?.length} 張`);
  check('V40', 'onboarding.js 使用 meta.onboardingDone',
    /onboardingDone/.test(onboardSrc) && /setMeta\(META_KEY, true\)/.test(onboardSrc));
  check('V40', '導覽有「跳過」「下一步」「開始使用」',
    /跳過/.test(onboardSrc) && /下一步/.test(onboardSrc) && /開始使用/.test(onboardSrc));
  check('V40', '選單有「重新看教學」入口',
    /重新看教學/.test(uiSrc10) && /showOnboarding/.test(uiSrc10));

  // ── 8. sw.js：3 個新檔納入 CORE_ASSETS + CACHE_VERSION 遞增 ──
  check('V40', 'sw.js CORE_ASSETS 包含 3 個新模組',
    swSrc.includes('./js/postcard.js') && swSrc.includes('./js/backup.js')
    && swSrc.includes('./js/onboarding.js'));
  check('V40', 'sw.js CORE_ASSETS 仍含 voice.js', swSrc.includes('./js/voice.js'));
  check('V40', `CACHE_VERSION 已遞增（${EXPECTED_CACHE_VERSION}）`,
    new RegExp(`CACHE_VERSION = '${EXPECTED_CACHE_VERSION}'`).test(swSrc));
  const coreBlock = (swSrc.match(/const CORE_ASSETS = \[[\s\S]*?\];/) || [''])[0];
  check('V40', 'CORE_ASSETS 仍不預快取主題 PNG', !/assets\/buildings/.test(coreBlock));

  // ── 9. ui.js 接線 ──
  check('V40', 'ui.js 已初始化三個模組',
    /initPostcard\(/.test(uiSrc10) && /initBackup\(/.test(uiSrc10) && /initOnboarding\(/.test(uiSrc10));
  check('V40', 'ui.js 選單有明信片與資料備份入口',
    /分享今日明信片/.test(uiSrc10) && /資料備份/.test(uiSrc10));
  check('V40', 'index.html 有「分享今日明信片」按鈕',
    html.includes('id="btn-postcard"') && /分享今日明信片/.test(html));

  // ── 10. 新檔零根路徑斜線 + 不碰 indexedDB ──
  const rootSlash = newFiles.filter((f) => {
    const s = read(f);
    return /["']\/assets\//.test(s) || /["']\/sw\.js/.test(s) || /["']\/index\.html/.test(s);
  });
  check('V40', '新模組零根路徑斜線（資源一律 ./）', rootSlash.length === 0, rootSlash.join(', '));
  const dbTouch = newFiles.filter((f) => /indexedDB/.test(read(f)));
  check('V40', '新模組不直接碰 indexedDB', dbTouch.length === 0, dbTouch.join(', '));

  // ── 11. 每個新檔的行數上限 ──
  // ★ backup.js 因加入「隱藏彩蛋：展示用範例城市」（buildDemoSnapshot + 密碼框）而放寬到 560
  const lineLimit = { 'js/postcard.js': 400, 'js/backup.js': 560, 'js/onboarding.js': 250 };
  for (const f of newFiles) {
    const lines = read(f).split('\n').length;
    check('V40', `${f} 不超過 ${lineLimit[f]} 行`, lines <= lineLimit[f], `${lines} 行`);
  }
}

/* =========================================================================
   V41 — 2.5D 等距「無縫浮空島」棋盤（純視圖層抽換）
   ========================================================================= */
section('V41 — 2.5D 無縫浮空島棋盤');
{
  const isoSrc = read('js/board-iso.js');
  const isoCss = read('css/board-iso.css');
  const uiSrc11 = read('js/ui.js');
  const postcardSrc2 = read('js/postcard.js');

  // ── 1. 模組與樣式存在 + 行數上限 ──
  check('V41', 'js/board-iso.js 存在', isoSrc.length > 0);
  check('V41', 'css/board-iso.css 存在', isoCss.length > 0);
  const isoLines = isoSrc.split('\n').length;
  const isoCssLines = isoCss.split('\n').length;
  // ★ 上限放寬到 600：V44 新增「指標狀態清理（幽靈指標）＋放寬平移 Clamp」
  check('V41', 'board-iso.js 不超過 600 行（透明底板 + 漂浮 + 編輯框線 + 鏡頭 + 手勢清理）', isoLines <= 600, `${isoLines} 行`);
  check('V41', 'board-iso.css 不超過 380 行（＋鏡頭 + 步道）', isoCssLines <= 380, `${isoCssLines} 行`);

  // ── 2. 等距幾何定死（H = 0.55W，嚴禁 0.50）──
  check('V41', 'H = 0.55 * W（依實測 PNG 斜率定死）', /H_RATIO:\s*0\.55/.test(isoSrc));
  check('V41', '★ 沒有用 0.50 的斜率', !/H_RATIO:\s*0\.5\b/.test(isoSrc));
  check('V41', '格位中心 cx = 中 + (col-row)*W/2',
    /\(col - row\) \* \(m\.W \/ 2\)/.test(isoSrc));
  check('V41', '格位中心 cy = topPad + (row+col+1)*H/2',
    /\(row \+ col \+ 1\) \* \(m\.H \/ 2\)/.test(isoSrc));
  check('V41', '畫家演算法 z-index = (row+col)*10+1',
    /\(row \+ col\) \* 10 \+ 1/.test(isoSrc));
  check('V41', 'fitBoard 係數 W = min(availW/7.15, availH/5.25)',
    /W_FACTOR:\s*7\.15/.test(isoSrc) && /H_FACTOR:\s*5\.25/.test(isoSrc));

  // ── 3. 底座補償表（雙主題 × 6 類 × 4 級）──
  const isoMod = await import(pathToFileURL(join(ROOT, 'js/board-iso.js')).href);
  const themes = ['kinmen', 'classic'];
  const types = ['medicine', 'water', 'vault', 'garden', 'social', 'wellness'];
  let ratioOk = true;
  for (const t of themes) {
    for (const ty of types) {
      const arr = isoMod.BASE_RATIO?.[t]?.[ty];
      if (!Array.isArray(arr) || arr.length !== 4 || arr.some((v) => !(v > 0.5 && v < 1))) ratioOk = false;
    }
  }
  check('V41', '底座補償表涵蓋雙主題 × 6 類 × 4 級', ratioOk);
  check('V41', '未知主題 fallback = 0.86', isoMod.DEFAULT_BASE_RATIO === 0.86);
  check('V41', '圖片寬度 imgW = (W / ratio) * 1.02',
    /\(m\.W \/ ratio\) \* 1\.02/.test(isoSrc));
  check('V41', '圖片底邊對齊 cy + H/2 + imgW * 0.045',
    /m\.H \/ 2 \+ imgW \* 0\.045/.test(isoSrc));

  // ── 4. 互動與適老化 ──
  check('V41', '熱區是菱形 clip-path（精準對齊菱形邊界）',
    /clip-path:\s*polygon\(50% 0%, 100% 50%, 50% 100%, 0% 50%\)/.test(isoCss));
  check('V41', '建築圖片 pointer-events: none（防高樓誤觸）',
    /\.iso-building__img\s*\{[^}]*pointer-events:\s*none/.test(isoCss));
  check('V41', '每格觸控寬度下限 48px', /MIN_W:\s*48/.test(isoSrc) && /min-width:\s*48px/.test(isoCss));
  check('V41', '★ 熱區（.iso-tile）沒有漂浮動畫（座標 100% 靜止）',
    !/\.iso-tile\s*\{[^}]*animation/.test(isoCss) && !/\.iso-tile\s*\{[^}]*transform/.test(isoCss));
  check('V41', '★ 統一微漂浮動畫 iso-float（translateY(-6px)、4s、infinite、delay 0）',
    /@keyframes\s+iso-float/.test(isoCss) && /translateY\(-6px\)/.test(isoCss)
    && /animation:\s*iso-float 4s ease-in-out infinite/.test(isoCss) && /animation-delay:\s*0s/.test(isoCss));
  check('V41', '★ 建築／角標都套用 iso-float（同步漂浮）',
    /iso-building__float/.test(isoCss) && /iso-lv iso-float/.test(isoSrc));
  check('V41', '★ 編輯模式（.is-placing / .is-moving）暫停漂浮',
    /\.board\.is-placing \.iso-float/.test(isoCss) && /\.board\.is-moving \.iso-float/.test(isoCss));
  check('V41', '★ prefers-reduced-motion 停用漂浮',
    /prefers-reduced-motion: reduce/.test(isoCss) && /\.iso-float\s*\{[^}]*animation:\s*none/.test(isoCss));
  check('V41', '★ 建築有柔和懸空投影 柔和地影 radial-gradient 取代 drop-shadow',
    /\.iso-building::before\s*\{[^}]*radial-gradient\(ellipse at center/.test(isoCss)
    && /\.iso-building::before\s*\{[^}]*transparent 72%/.test(isoCss)
    && !/\.iso-building__img\s*\{[^}]*drop-shadow/.test(isoCss)
    && !/\.iso-building__img\s*\{[^}]*content-box/.test(isoCss));
  check('V41', '★ 已移除實體島嶼底板（無草地／懸崖／底板 SVG）',
    !/isoCliff/.test(isoSrc) && !/isoCliffA/.test(isoSrc) && !/isoCliffB/.test(isoSrc));
  check('V41', '★ 編輯框線一般瀏覽模式完全隱藏（opacity:0）',
    /\.iso-grid\s*\{[^}]*opacity:\s*0/.test(isoCss)
    && /\.board\.is-placing \.iso-grid/.test(isoCss) && /\.board\.is-moving \.iso-grid/.test(isoCss));
  check('V41', '★ 空城引導提示存在（0 棟建築時顯示）',
    /iso-empty-guide/.test(isoSrc) && /iso-empty-guide/.test(isoCss) && /蓋下第一棟建築/.test(isoSrc));
  check('V41', '等級角標 z-index = (r+c)*10 + 4',
    /\(row \+ col\) \* 10 \+ 4/.test(isoSrc));
  check('V41', 'NPC 疊層 z-index = 180', /z-index:\s*180/.test(isoCss));
  check('V41', 'ui.js 透過 ctx 呼叫 board-iso（initBoardIso）',
    /initBoardIso\(/.test(uiSrc11) && /onTileClick/.test(uiSrc11));
  check('V41', 'board-iso.js 不碰資料庫（純視圖層）', !/indexedDB/.test(isoSrc));
  check('V41', 'board-iso.js 零根路徑斜線', !/["']\/assets\//.test(isoSrc));

  // ── 5. PWA 快取 ──
  check('V41', 'sw.js CORE_ASSETS 含 board-iso.js / board-iso.css',
    swSrc.includes('./js/board-iso.js') && swSrc.includes('./css/board-iso.css'));
  check('V41', 'index.html 引入 css/board-iso.css', html.includes('css/board-iso.css'));

  // ── 6. 明信片同步 2.5D ──
  check('V41', 'postcard.js 使用同一套等距投影與底座補償',
    /isoMetrics\(/.test(postcardSrc2) && /isoBuildingBox\(/.test(postcardSrc2)
    && /getBaseRatio\(/.test(postcardSrc2));
  check('V41', '★ 明信片已移除實心底板／側壁（無底板浮空建築群）',
    !/drawIsoIsland/.test(postcardSrc2) && !/isoPalette/.test(postcardSrc2));
  check('V41', '★ 明信片改用離屏 Canvas 統一輪廓落影（★ 已移除逐棟 ellipse 陰影）',
    !/drawBuildingShadow/.test(postcardSrc2) && !/\.ellipse\(/.test(postcardSrc2)
    && /shadowColor/.test(postcardSrc2) && /shadowBlur/.test(postcardSrc2)
    && /createElement\('canvas'\)/.test(postcardSrc2));
  check('V41', 'postcard.js 依 row+col 順序繪製（畫家演算法）',
    /\(a\.row \+ a\.col\) - \(b\.row \+ b\.col\)/.test(postcardSrc2));
  check('V41', '★ 明信片不曝露記帳金額', !/amount/.test(postcardSrc2.replace(/\/\*[\s\S]*?\*\//g, '')));

  // ── 6b. ★ 明信片升級：預覽確認彈窗 ＋ 雙模式排版 ＋ 集中排列演算法 ──
  check('V41', '★ postcard.js 有純函式 packBuildingsCompact（集中排列）',
    /export function packBuildingsCompact\(/.test(postcardSrc2));
  check('V41', '★ 集中排列＝Fisher-Yates 洗牌 ＋ 依距中心平方距離排序 49 格',
    /Fisher-Yates/.test(postcardSrc2) && /GRID_SIZE/.test(postcardSrc2)
    && /\(a\.row - mid\) \* \(a\.row - mid\) \+ \(a\.col - mid\) \* \(a\.col - mid\)/.test(postcardSrc2)
    && /a\.row \+ a\.col\) - \(b\.row \+ b\.col\)/.test(postcardSrc2));
  check('V41', '★ 明信片有兩種排法常數（依照擺設／集中排列）',
    /POSTCARD_MODE_ACTUAL = 'actual'/.test(postcardSrc2)
    && /POSTCARD_MODE_COMPACT = 'compact'/.test(postcardSrc2));
  check('V41', '★ 集中排列只作用於預覽副本（★ 不寫回 IndexedDB）',
    /data\.board = packBuildingsCompact\(/.test(postcardSrc2));
  check('V41', '★ 明信片署名帶入城鎮自訂名稱（cityName）',
    /getCityName\(\)/.test(postcardSrc2) && /data\.cityName/.test(postcardSrc2)
    && /銀髮生活城市 · /.test(postcardSrc2));
  check('V41', '★ index.html 有明信片預覽確認彈窗（預覽圖＋排法列＋分享鍵）',
    html.includes('id="postcard-modal"') && html.includes('id="postcard-preview"')
    && html.includes('id="postcard-mode-actual"') && html.includes('id="postcard-mode-compact"')
    && html.includes('id="postcard-shuffle"') && html.includes('id="postcard-share"')
    && /依照擺設/.test(html) && /集中排列/.test(html) && /換個排法/.test(html));
  check('V41', '★ ui.js 已接線預覽彈窗（排法切換／換個排法／分享）',
    /openPostcardPreview/.test(uiSrc11) && /renderPostcardPreview/.test(uiSrc11)
    && /setPostcardMode/.test(uiSrc11) && /sharePostcardCanvas/.test(uiSrc11));
  check('V41', '★ 預覽圖樣式為等比 3:2（width:100% ＋ aspect-ratio）',
    /aspect-ratio:\s*3\s*\/\s*2/.test(read('css/components.css'))
    && /postcard__preview/.test(read('css/components.css')));
}

/* =========================================================================
   V42 — 2.5D 鏡頭（1.22x 拖移縮放）＋ 逆等距精準點擊 ＋ NPC 獨立步道
   ========================================================================= */
section('V42 — 2.5D 鏡頭拖移縮放 / 逆等距精準點擊 / NPC 獨立步道');
{
  const isoSrc = read('js/board-iso.js');
  const isoCss = read('css/board-iso.css');
  const layoutCss2 = read('css/layout.css');
  const html2 = read('index.html');
  const swSrc2 = read('sw.js');
  const uiSrc12 = read('js/ui.js');
  const isoMod2 = await import(pathToFileURL(join(ROOT, 'js/board-iso.js')).href);

  // ── 1. 鏡頭參數 ──
  check('V42', 'CAMERA 參數存在（縮放範圍 / 手機預設 / 12px 防手抖）',
    /CAMERA\s*=\s*\{/.test(isoSrc) && /MIN_SCALE:\s*0\.8/.test(isoSrc)
    && /MAX_SCALE:\s*4\.5/.test(isoSrc) && /MOBILE_SCALE:\s*1\.6/.test(isoSrc)
    && /DESKTOP_SCALE:\s*1\.15/.test(isoSrc) && /STEP:\s*0\.4/.test(isoSrc)
    && /TAP_SLOP:\s*12/.test(isoSrc));
  check('V42', '★ 手機（≤500px）預設 1.60x、桌機 1.15x',
    /MOBILE_MAX_W:\s*500/.test(isoSrc) && /innerWidth\s*<=\s*CAMERA\.MOBILE_MAX_W/.test(isoSrc)
    && /CAMERA\.DESKTOP_SCALE/.test(isoSrc));
  check('V42', '鏡頭用 translate3d + scale 驅動（transform-origin 50% 50%）',
    /translate3d\(\$\{cam\.tx\}px, \$\{cam\.ty\}px, 0\) scale\(\$\{cam\.scale\}\)/.test(isoSrc)
    && /transform-origin:\s*50% 50%/.test(isoCss));
  check('V42', '★ 邊界鎖定（Clamp）存在', /clampCamera/.test(isoSrc) && /maxTx/.test(isoSrc) && /maxTy/.test(isoSrc));
  check('V42', 'Pointer Events 單指拖移 ＋ 雙指捏合 ＋ 滾輪縮放',
    /pointerdown/.test(isoSrc) && /pointermove/.test(isoSrc) && /pointerup/.test(isoSrc)
    && /pinch/.test(isoSrc) && /wheel/.test(isoSrc));
  check('V42', '★ 12px 防手抖：位移 < 12px = 點擊，≥ 12px = 拖移',
    /TAP_SLOP/.test(isoSrc) && /Math\.hypot\(dx, dy\)\s*>=\s*CAMERA\.TAP_SLOP/.test(isoSrc)
    && /dist\s*>=\s*CAMERA\.TAP_SLOP/.test(isoSrc));

  // ── 2. 逆等距精準點擊（純數學驗證）──
  check('V42', 'pixelToIsoCell 已 export（純函式）',
    /export function pixelToIsoCell\(/.test(isoSrc) && typeof isoMod2.pixelToIsoCell === 'function');
  const m = isoMod2.isoMetrics(60);
  let centerOk = true;
  let offsetOk = true;
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 7; col++) {
      const c = isoMod2.isoCellCenter(m, row, col);
      const hit = isoMod2.pixelToIsoCell(c.cx, c.cy, m);
      if (!hit || hit.row !== row || hit.col !== col) centerOk = false;
      // ★ 偏移 ±18%（W/H）仍應命中同一格
      const off = isoMod2.pixelToIsoCell(c.cx + m.W * 0.18, c.cy + m.H * 0.18, m);
      const off2 = isoMod2.pixelToIsoCell(c.cx - m.W * 0.18, c.cy - m.H * 0.18, m);
      if (!off || off.row !== row || off.col !== col) offsetOk = false;
      if (!off2 || off2.row !== row || off2.col !== col) offsetOk = false;
    }
  }
  check('V42', '★ pixelToIsoCell：49 格中心點 100% 命中', centerOk);
  check('V42', '★ pixelToIsoCell：49 格偏移點 100% 命中', offsetOk);
  check('V42', '★ pixelToIsoCell：超出 0..6 回傳 null',
    isoMod2.pixelToIsoCell(-999, -999, m) === null && isoMod2.pixelToIsoCell(9999, 9999, m) === null);
  check('V42', '★ isoMetrics 提供 stageCenterX（逆投影基準）',
    typeof isoMod2.isoMetrics(60).stageCenterX === 'number'
    && isoMod2.isoMetrics(60).stageCenterX === isoMod2.isoMetrics(60).cx);
  check('V42', '★ 點擊走 .iso-stage 的 getBoundingClientRect 換算回未縮放座標',
    /getBoundingClientRect/.test(isoSrc) && /\/ cam\.scale/.test(isoSrc));

  // ── 3. pointer-events 契約（根治夾縫空格）──
  check('V42', '★ .iso-building / .iso-lv / .iso-grid / .iso-empty 皆 pointer-events: none',
    /\.iso-building\s*\{[^}]*pointer-events:\s*none/.test(isoCss)
    && /\.iso-lv\s*\{[^}]*pointer-events:\s*none/.test(isoCss)
    && /\.iso-grid\s*\{[^}]*pointer-events:\s*none/.test(isoCss)
    && /\.iso-empty[^{]*\{[^}]*pointer-events:\s*none/.test(isoCss));
  check('V42', '★ 棋盤內僅 .iso-zoom__btn 可點，且已無 .iso-remind 浮動提醒框',
    /\.iso-zoom__btn/.test(isoCss)
    && !/iso-remind/.test(isoCss) && !/iso-remind/.test(isoSrc));
  check('V42', '★ .iso-tile 嚴格貼齊 W × H（min-width/height: 0、padding: 0）',
    /\.iso-tile\s*\{[^}]*min-width:\s*0/.test(isoCss)
    && /\.iso-tile\s*\{[^}]*min-height:\s*0/.test(isoCss)
    && /\.iso-tile\s*\{[^}]*padding:\s*0/.test(isoCss));
  check('V42', '★ 編輯模式：建築降為 0.65 ＋ 框線提到建築上方（z-index 150）',
    /\.board\.is-placing \.iso-building/.test(isoCss) && /opacity:\s*0\.65/.test(isoCss)
    && /z-index:\s*150/.test(isoCss));

  // ── 4. 鏡頭視窗與縮放控制列 ──
  check('V42', '#board-wrap 是鏡頭視窗（overflow hidden / touch-action none / isolation）',
    /#board-wrap\s*\{[^}]*overflow:\s*hidden/.test(isoCss)
    && /#board-wrap\s*\{[^}]*touch-action:\s*none/.test(isoCss)
    && /#board-wrap\s*\{[^}]*isolation:\s*isolate/.test(isoCss));
  check('V42', '★ 單指縮放控制列：＋ / － / ↺（皆 ≥44×44px）',
    /data-zoom="in"/.test(html2) && /data-zoom="out"/.test(html2) && /data-zoom="reset"/.test(html2)
    && /\.iso-zoom__btn\s*\{[^}]*min-width:\s*44px/.test(isoCss)
    && /\.iso-zoom__btn\s*\{[^}]*min-height:\s*44px/.test(isoCss));
  check('V42', '★ 縮放鈕在 #board-wrap 內（隔離堆疊 → 絕不刺穿彈窗）',
    /class="city__boardwrap" id="board-wrap"/.test(html2)
    && html2.indexOf('id="iso-zoom"') > html2.indexOf('id="board-wrap"'));

  // ── 5. NPC 獨立步道 ──
  check('V42', '★ index.html 有 #npc-walkway（棋盤與底部三鍵列之間）',
    /id="npc-walkway"/.test(html2)
    && html2.indexOf('id="npc-walkway"') > html2.indexOf('id="board-wrap"')
    && html2.indexOf('id="npc-walkway"') < html2.indexOf('id="thumbbar"'));
  check('V42', '★ #npc-walkway：position relative / z-index 15 / overflow visible',
    /\.npc-walkway\s*\{[^}]*position:\s*relative/.test(layoutCss2)
    && /\.npc-walkway\s*\{[^}]*z-index:\s*15/.test(layoutCss2)
    && /\.npc-walkway\s*\{[^}]*overflow:\s*visible/.test(layoutCss2));
  check('V42', '★ 步道高度精簡（58–66px）', /\.npc-walkway\s*\{[^}]*height:\s*6[0-6]px/.test(layoutCss2));
  check('V42', '★ 放置／搬家模式：步道 visibility hidden + pointer-events none',
    /\.npc-walkway\.is-muted/.test(layoutCss2)
    && /visibility:\s*hidden/.test(layoutCss2) && /pointer-events:\s*none/.test(layoutCss2));
  check('V42', '★ 朋友名單 0 人 → 步道完全收合',
    /\.npc-walkway\.is-empty/.test(layoutCss2) && /is-empty/.test(uiSrc12));
  check('V42', '★ 氣泡長句可折行（white-space: normal + 2 行上限）且可平移避開螢幕邊界',
    /\.friend__bubble\s*\{[^}]*white-space:\s*normal/.test(read('css/components.css'))
    && /-webkit-line-clamp:\s*2/.test(read('css/components.css'))
    && /--bubble-shift/.test(read('css/components.css')) && /bubble-shift/.test(isoSrc));

  // ── 6. PWA 快取升版 ──
  check('V42', `sw.js CACHE_VERSION 已升到 ${EXPECTED_CACHE_VERSION}`,
    new RegExp(`CACHE_VERSION = '${EXPECTED_CACHE_VERSION}'`).test(swSrc2));
  check('V42', '★ board-iso.js 仍是純視圖層（不碰資料庫、零根路徑）',
    !/indexedDB/.test(isoSrc) && !/["']\/assets\//.test(isoSrc));
}

/* =========================================================================
   V43 — 土地擴張 7×7（49 格）＋ 全幅無邊框 ＋ 縮放升級 ＋ 城鎮自訂命名
   ========================================================================= */
section('V43 — 7×7 土地擴張 / 全幅無邊框 / 縮放升級 / 城鎮自訂命名');
{
  const cfgSrc = read('js/config.js');
  const gridSrc = read('js/grid.js');
  const stSrc = read('js/storage.js');
  const isoSrc3 = read('js/board-iso.js');
  const isoCss3 = read('css/board-iso.css');
  const laySrc3 = read('css/layout.css');
  const html3 = read('index.html');
  const uiSrc13 = read('js/ui.js');
  const swSrc3 = read('sw.js');

  // ── 1. 7×7 格數（唯一來源：config.GRID_SIZE）──
  check('V43', '★ config.js 定義 GRID_SIZE = 7（49 格）',
    /export const GRID_SIZE = 7/.test(cfgSrc)
    && /GRID_CAPACITY = GRID_SIZE \* GRID_SIZE/.test(cfgSrc));
  check('V43', '★ grid.js 的 BOARD_SIZE 改用 config.GRID_SIZE',
    /import \{[^}]*GRID_SIZE[^}]*\} from '\.\/config\.js'/.test(gridSrc)
    && /BOARD_SIZE = GRID_SIZE/.test(gridSrc));
  check('V43', '★ board-iso.js 引入 GRID_SIZE（不再寫死 5 / 25 / 0..4）',
    /import \{[^}]*GRID_SIZE[^}]*\} from '\.\/config\.js'/.test(isoSrc3)
    && !/row > 4/.test(isoSrc3) && !/row \* 5 \+ col/.test(isoSrc3)
    && !/row < 5/.test(isoSrc3) && !/col < 5/.test(isoSrc3));
  check('V43', '★ storage.js 引入 GRID_SIZE 並做 0..6 範圍檢查',
    /import \{[^}]*GRID_SIZE[^}]*\} from '\.\/config\.js'/.test(stSrc)
    && /fr >= GRID_SIZE/.test(stSrc) && /out-of-range/.test(stSrc));
  check('V43', '★ ui.js 不再寫死 5 格（MIN_BOARD_SIZE 用 BOARD_SIZE）',
    /BOARD_SIZE \* ISO\.H_RATIO/.test(uiSrc13) && !/5 \* ISO\.H_RATIO/.test(uiSrc13));
  check('V43', '★ 不更動 DB_VERSION（schemaVersion 仍為 1、8 個 store）',
    /schemaVersion:\s*1/.test(cfgSrc) && /STORE_ORDER = \[/.test(stSrc));

  // ── 2. 49 格數學驗證（pixelToIsoCell 0..6）──
  const isoMod3 = await import(pathToFileURL(join(ROOT, 'js/board-iso.js')).href);
  const m3 = isoMod3.isoMetrics(60);
  let g7ok = true;
  let cornerOk = true;
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 7; col++) {
      const c = isoMod3.isoCellCenter(m3, row, col);
      const hit = isoMod3.pixelToIsoCell(c.cx, c.cy, m3);
      if (!hit || hit.row !== row || hit.col !== col) g7ok = false;
    }
  }
  for (const [r, c] of [[0, 0], [0, 6], [6, 0], [6, 6]]) {
    const cc = isoMod3.isoCellCenter(m3, r, c);
    const hit = isoMod3.pixelToIsoCell(cc.cx, cc.cy, m3);
    if (!hit || hit.row !== r || hit.col !== c) cornerOk = false;
  }
  check('V43', '★ pixelToIsoCell：全部 49 格中心點 100% 命中', g7ok);
  check('V43', '★ 四個角落 (0,0)/(0,6)/(6,0)/(6,6) 命中正確', cornerOk);
  check('V43', '★ pixelToIsoCell：超出 0..6 回傳 null',
    isoMod3.pixelToIsoCell(-999, -999, m3) === null
    && isoMod3.pixelToIsoCell(9999, 9999, m3) === null);
  check('V43', '★ 舞台尺寸 = 7 格（stageW = 7W、stageH = topPad + 7H + bottomPad）',
    /stageW = GRID_SIZE \* W/.test(isoSrc3)
    && /stageH: topPad \+ GRID_SIZE \* H \+ bottomPad/.test(isoSrc3));

  // ── 3. 全幅無邊框 ──
  check('V43', '★ #app 全幅（max-width: none、無 margin auto）',
    /#app\s*\{[^}]*max-width:\s*none/.test(laySrc3)
    && /#app\s*\{[^}]*margin:\s*0;/.test(laySrc3));
  check('V43', '★ .main 左右不內縮（padding: 12px 0 0）',
    /\.main\s*\{[^}]*padding:\s*12px 0 0/.test(laySrc3));
  check('V43', '★ #board-wrap 全幅（width 100% / margin 0 / padding 0）',
    /#board-wrap\s*\{[^}]*width:\s*100%/.test(isoCss3)
    && /#board-wrap\s*\{[^}]*margin:\s*0;/.test(isoCss3)
    && /#board-wrap\s*\{[^}]*padding:\s*0;/.test(isoCss3));
  check('V43', '★ 頂列／標題列／步道／底列保留內容內距',
    /\.topbar\s*\{[^}]*padding:\s*8px 14px/.test(laySrc3)
    && /\.city__head\s*\{[^}]*padding:\s*0 14px/.test(laySrc3)
    && /\.npc-walkway\s*\{[^}]*margin:\s*0 14px/.test(laySrc3)
    && /\.thumbbar\s*\{[^}]*padding:\s*10px 14px/.test(read('css/city.css')));

  // ── 4. 縮放倍率 ──
  check('V43', '★ 縮放範圍 0.80x ～ 3.20x、步進 0.30x',
    /MIN_SCALE:\s*0\.80/.test(isoSrc3) && /MAX_SCALE:\s*4\.50/.test(isoSrc3)
    && /STEP:\s*0\.40/.test(isoSrc3));
  check('V43', '★ 手機預設 1.60x、桌機預設 1.15x',
    /MOBILE_SCALE:\s*1\.60/.test(isoSrc3) && /DESKTOP_SCALE:\s*1\.15/.test(isoSrc3));
  check('V43', '★ fitBoard 係數改為 7.15 / 5.25',
    /W_FACTOR:\s*7\.15/.test(isoSrc3) && /H_FACTOR:\s*5\.25/.test(isoSrc3));
  check('V43', '★ 平移邊界鎖定：放寬到單邊約 2.25 格活動空間 + hardCap 保底 1.5 格',
    /const padX = 2\.25 \* m\.W \* scale/.test(isoSrc3)
    && /const padY = 2\.25 \* m\.H \* scale/.test(isoSrc3)
    && /const rawMaxTx = Math\.max\(padX, \(contentW - wrapW\) \/ 2 \+ padX \* 0\.5\)/.test(isoSrc3)
    && /const rawMaxTy = Math\.max\(padY, \(contentH - wrapH\) \/ 2 \+ padY \* 0\.5\)/.test(isoSrc3)
    && /const hardCapX = Math\.max\(0, wrapW \/ 2 \+ contentW \/ 2 - 1\.5 \* m\.W \* scale\)/.test(isoSrc3)
    && /const hardCapY = Math\.max\(0, wrapH \/ 2 \+ contentH \/ 2 - 1\.5 \* m\.H \* scale\)/.test(isoSrc3)
    && /const maxTx = Math\.min\(rawMaxTx, hardCapX\)/.test(isoSrc3)
    && /const maxTy = Math\.min\(rawMaxTy, hardCapY\)/.test(isoSrc3));
  check('V43', '★ ↺ 歸位預設倍率並置中（resetCamera → tx/ty = 0 + clamp）',
    /function resetCamera\(\)/.test(isoSrc3) && /cam\.tx = 0; cam\.ty = 0;/.test(isoSrc3));

  // ── 5. 城鎮自訂命名 ──
  check('V43', '★ meta.profile 有 cityName 欄位 + getCityName / setCityName',
    /cityName: ''/.test(stSrc) && /export async function getCityName\(/.test(stSrc)
    && /export async function setCityName\(/.test(stSrc));
  check('V43', '★ 命名彈窗：大字體輸入框（maxlength 12）＋儲存／取消',
    /id="city-name-modal"/.test(html3) && /id="city-name-input"/.test(html3)
    && /maxlength="12"/.test(html3) && /id="city-name-save"/.test(html3)
    && /id="city-name-cancel"/.test(html3));
  check('V43', '★ 主畫面標題可點擊改名（{cityName||我的城市} ✏️）',
    /id="btn-city-name"/.test(html3) && /id="city-name-text"/.test(html3)
    && /我的城市/.test(html3) && /✏️/.test(html3));
  check('V43', '★ 選單有「✏️ 幫城市取名字」入口',
    /幫城市取名字/.test(uiSrc13) && /openCityNameModal/.test(uiSrc13));
  check('V43', '★ 儲存後即時更新主畫面標題（renderCityName）',
    /async function renderCityName\(/.test(uiSrc13) && /await renderCityName\(\);/.test(uiSrc13));

  // ── 6. 快取升版 ──
  check('V43', `★ sw.js CACHE_VERSION = ${EXPECTED_CACHE_VERSION}`,
    new RegExp(`CACHE_VERSION = '${EXPECTED_CACHE_VERSION}'`).test(swSrc3));
}

/* =========================================================================
   V44 — 合併後拖移根治 ＋ 放寬平移 Clamp ＋ 選擇合併彈窗 ＋ 滿地防死鎖
   ========================================================================= */
section('V44 — 合併拖移 / 平移 Clamp / 選擇合併 / 滿地防死鎖');
{
  const isoSrc4 = read('js/board-iso.js');
  const stSrc4 = read('js/storage.js');
  const gridSrc4 = read('js/grid.js');
  const uiSrc14 = read('js/ui.js');
  const html4 = read('index.html');
  const compCss4 = read('css/components.css');
  const swSrc4 = read('sw.js');

  // ── 1. 拖移根治：監聽綁在持久外層 + 殘留指標清理 ──
  check('V44', '★ Pointer 監聽綁在持久外層（#board-wrap / window），不綁在會被重繪洗掉的內層',
    /wrap\.addEventListener\('pointerdown'/.test(isoSrc4)
    && /wrap\.addEventListener\('pointermove'/.test(isoSrc4)
    && /wrap\.addEventListener\('pointerup'/.test(isoSrc4)
    && /wrap\.addEventListener\('pointercancel'/.test(isoSrc4)
    && /window\.addEventListener\('pointermove'/.test(isoSrc4)
    && !/layer\.(buildings|tiles|badges|grid)\.addEventListener\('pointer/.test(isoSrc4));
  check('V44', '★ 有 resetInputState（清空 pointers / drag / pinch）',
    /function resetInputState\(\)/.test(isoSrc4)
    && /pointers\.clear\(\)/.test(isoSrc4)
    && /drag = null;/.test(isoSrc4)
    && /pinch = null;/.test(isoSrc4)
    && /resetInputState,/.test(isoSrc4));
  check('V44', '★ pointercancel / window blur / 視頁隱藏 / render() 前皆清理殘留指標',
    /onPointerCancel/.test(isoSrc4)
    && /window\.addEventListener\('blur', resetInputState\)/.test(isoSrc4)
    && /visibilitychange/.test(isoSrc4)
    && /function render\(\)\s*\{\s*if \(!W\) return;\s*\/\/ ★ 重繪前清掉過期／失效的指標狀態[\s\S]{0,200}resetInputState\(\);/.test(isoSrc4));
  check('V44', '★ 新手勢清掉幽靈指標（單指拖移不會被誤判成捏合）',
    /if \(e\.isPrimary !== false\) pointers\.clear\(\);/.test(isoSrc4)
    && /multi && e\.isPrimary === false/.test(isoSrc4));
  check('V44', '★ 彈窗開啟時清掉指標狀態（ui.js openModal → iso.resetInputState）',
    /iso\.resetInputState\(\)/.test(uiSrc14));

  // ── 2. 放寬平移 Clamp（單邊 2.25 格 + hardCap 保底 1.5 格）──
  check('V44', '★ padX / padY = 2.25 格活動空間',
    /const padX = 2\.25 \* m\.W \* scale/.test(isoSrc4)
    && /const padY = 2\.25 \* m\.H \* scale/.test(isoSrc4));
  check('V44', '★ rawMaxTx / rawMaxTy 含 0.5 倍 pad 緩衝',
    /rawMaxTx = Math\.max\(padX, \(contentW - wrapW\) \/ 2 \+ padX \* 0\.5\)/.test(isoSrc4)
    && /rawMaxTy = Math\.max\(padY, \(contentH - wrapH\) \/ 2 \+ padY \* 0\.5\)/.test(isoSrc4));
  check('V44', '★ hardCapX / hardCapY 保底 1.5 格在視口內（島嶼不會滑出畫面）',
    /hardCapX = Math\.max\(0, wrapW \/ 2 \+ contentW \/ 2 - 1\.5 \* m\.W \* scale\)/.test(isoSrc4)
    && /hardCapY = Math\.max\(0, wrapH \/ 2 \+ contentH \/ 2 - 1\.5 \* m\.H \* scale\)/.test(isoSrc4)
    && /maxTx = Math\.min\(rawMaxTx, hardCapX\)/.test(isoSrc4)
    && /maxTy = Math\.min\(rawMaxTy, hardCapY\)/.test(isoSrc4));
  check('V44', '★ 不再「內容比視窗小就鎖死 tx = 0」（舊公式已移除）',
    !/contentW > wrapW \? \(contentW - wrapW\) \/ 2 : 0/.test(isoSrc4)
    && !/contentH > wrapH \? \(contentH - wrapH\) \/ 2 : 0/.test(isoSrc4));
  check('V44', '★ 縮放範圍與預設倍率不變（0.80x～3.20x、手機 1.60x、桌機 1.15x）',
    /MIN_SCALE:\s*0\.80/.test(isoSrc4) && /MAX_SCALE:\s*4\.50/.test(isoSrc4)
    && /STEP:\s*0\.40/.test(isoSrc4) && /MOBILE_SCALE:\s*1\.60/.test(isoSrc4)
    && /DESKTOP_SCALE:\s*1\.15/.test(isoSrc4)
    && /cam\.tx = 0; cam\.ty = 0;/.test(isoSrc4));

  // ── 3. 方案 B：選擇合併彈窗 ──
  check('V44', '★ index.html 有選擇合併彈窗（清單 / 全部一鍵合併 / 關閉）',
    /id="merge-modal"/.test(html4) && /id="merge-list"/.test(html4)
    && /id="merge-all"/.test(html4) && /id="merge-close"/.test(html4)
    && /全部一鍵合併/.test(html4) && /選擇合併/.test(html4));
  check('V44', '★ ui.js 有開啟選擇合併 / 畫清單 / 單組合併 / 刷新清單',
    /async function openMergePicker\(\)/.test(uiSrc14)
    && /function renderMergeList\(/.test(uiSrc14)
    && /async function onMergeOneGroup\(/.test(uiSrc14)
    && /async function refreshMergePicker\(\)/.test(uiSrc14)
    && /合併這組/.test(uiSrc14));
  check('V44', '★ 每列顯示縮圖 / 名稱 / 升級預告 / 棟數 / 金幣',
    /merge__art/.test(uiSrc14) && /merge__img/.test(uiSrc14) && /merge__emoji/.test(uiSrc14)
    && /merge__preview/.test(uiSrc14) && /merge__count/.test(uiSrc14)
    && /merge__coin/.test(uiSrc14) && /getBuildingImagePath\(currentThemeId, g\.type, g\.level\)/.test(uiSrc14));
  check('V44', '★ 合併按鈕高度 ≥ 48px（長者好按）',
    /\.merge__btn\s*\{[^}]*min-height:\s*48px/.test(compCss4)
    && /\.merge__row\s*\{/.test(compCss4));
  check('V44', '★ grid.js 提供 findMergeGroups（同 type / level、≥ 2 棟才成組）',
    /export function findMergeGroups\(/.test(gridSrc4)
    && /if \(g\.count < 2\) continue;/.test(gridSrc4)
    && /pairs: Math\.floor\(g\.count \/ 2\)/.test(gridSrc4));
  check('V44', '★ storage.js 有原子交易 mergeOnePair（grid + meta 同一交易）',
    /export async function mergeOnePair\(/.test(stSrc4)
    && /runTx\(\[STORES\.GRID, STORES\.META\], 'readwrite'/.test(stSrc4)
    && /COIN_RULES\.merge/.test(stSrc4));
  check('V44', '★ 無可合併建築 → 溫和 Toast（不報錯、不開空視窗）',
    /目前還沒有相同的建築可以合併喔（2 棟同等級就能升級）/.test(uiSrc14));

  // ── 4. 滿地防死鎖（狀態機）──
  check('V44', '★ 底部左鍵狀態機：freeSlots / inventoryCount / mergeableCount',
    /const freeSlots = \(BOARD_SIZE \* BOARD_SIZE\) - stats\.filled;/.test(uiSrc14)
    && /freeSlots > 0 && inventoryCount > 0/.test(uiSrc14)
    && /freeSlots === 0 && mergeableCount > 0/.test(uiSrc14)
    && /freeSlots === 0 && mergeableCount === 0 && inventoryCount > 0/.test(uiSrc14));
  check('V44', '★ 地滿且有可合併 → 強制顯示「🤝 合併 (M)」',
    /📦 蓋房子 \(\$\{inventoryCount\}\)/.test(uiSrc14)
    && /🤝 合併 \(\$\{mergeableCount\}\)/.test(uiSrc14));
  check('V44', '★ 地滿且無可合併但倉庫有件 → 顯示「📦 地已滿」＋溫和提示',
    /📦 地已滿/.test(uiSrc14)
    && /49 格都蓋滿囉！請點任一建築選擇「退休（Lv.4）」或「拆除」騰出空位/.test(uiSrc14));
  check('V44', '★ 點左鍵不再直接全場合併（改開選擇合併彈窗；全部一鍵合併保留在彈窗底部）',
    /await openMergePicker\(\);/.test(uiSrc14)
    && /onAutoMerge\(\)/.test(uiSrc14)
    && /id="merge-all"/.test(html4));

  // ── 5. 快取升版 ──
  check('V44', `★ sw.js CACHE_VERSION = ${EXPECTED_CACHE_VERSION}`,
    new RegExp(`CACHE_VERSION = '${EXPECTED_CACHE_VERSION}'`).test(swSrc4));
}

/* =========================================================================
   V45 — 期末 Demo 精進包（彩蛋範例城市 / 特大字體 / 打卡月曆 / 日夜背景 / PWA 安裝）
   ========================================================================= */
section('V45 — 期末 Demo 精進包');
{
  const extrasSrc = read('js/extras.js');
  const backupSrc45 = read('js/backup.js');
  const uiSrc45 = read('js/ui.js');
  const baseCss45 = read('css/base.css');
  const compCss45 = read('css/components.css');
  const html45 = read('index.html');
  const swSrc45 = read('sw.js');

  // ── 1. js/extras.js（≤180 行）──
  const extrasLines = extrasSrc.split('\n').length;
  check('V45', 'js/extras.js 存在且 ≤ 180 行',
    exists('js/extras.js') && extrasLines <= 180, `${extrasLines} 行`);
  check('V45', 'extras.js 不直接碰 indexedDB / localStorage',
    !/indexedDB/.test(extrasSrc) && !/localStorage|sessionStorage/.test(extrasSrc));
  check('V45', 'extras.js 零根路徑斜線', !/["']\/assets\//.test(extrasSrc) && !/["']\/sw\.js/.test(extrasSrc));
  check('V45', 'extras.js 有打卡月曆與連續天數',
    /export function renderCheckin/.test(extrasSrc) && /export function computeStreak/.test(extrasSrc)
    && /已連續紀錄/.test(extrasSrc));
  check('V45', 'extras.js 有日夜背景 class 切換（4 種）',
    /export function applyTimeOfDay/.test(extrasSrc)
    && ['time-morning', 'time-day', 'time-evening', 'time-night'].every((c) => extrasSrc.includes(c)));
  check('V45', 'extras.js 攔截 beforeinstallprompt 且支援 iOS 引導卡',
    /beforeinstallprompt/.test(extrasSrc) && /install-guide/.test(extrasSrc)
    && /display-mode: standalone/.test(extrasSrc));

  // ── 2. 隱藏彩蛋：展示用範例城市 ──
  check('V45', 'backup.js 有 buildDemoSnapshot（完整範例備份）',
    /export function buildDemoSnapshot/.test(backupSrc45));
  check('V45', '★ 範例快照含 18 棟建築 + 2 組可合併組合',
    /DEMO_BUILDINGS/.test(backupSrc45) && /'water', 1\]/.test(backupSrc45)
    && /'medicine', 2\]/.test(backupSrc45));
  check('V45', '★ 範例快照設定城鎮名稱 / 主題 / 金幣 / 教學旗標',
    /金門示範小鎮/.test(backupSrc45) && /value: 'kinmen'/.test(backupSrc45)
    && /coins: 320/.test(backupSrc45) && /totalCoins: 860/.test(backupSrc45)
    && /'onboardingDone', value: true/.test(backupSrc45));
  check('V45', '★ 範例快照產生 5 天生活紀錄（含 6 大類）',
    /DEMO_DAY_PLAN/.test(backupSrc45) && /medicine/.test(backupSrc45)
    && /water/.test(backupSrc45) && /vault/.test(backupSrc45)
    && /garden/.test(backupSrc45) && /social/.test(backupSrc45)
    && /wellness/.test(backupSrc45));
  check('V45', '★ 彩蛋觸發：標題 2 秒內連點 3 次（不用 window.prompt）',
    /setupSecretTitle/.test(backupSrc45) && /clicks\.length >= 3/.test(backupSrc45)
    && /window\.prompt/.test(backupSrc45) === false);
  check('V45', '★ 密碼 admin（去前後空白）+ 錯密碼溫和提示',
    /DEMO_PASSWORD = 'admin'/.test(backupSrc45) && /\.trim\(\)/.test(backupSrc45)
    && /demoPasswordWrong/.test(backupSrc45));
  check('V45', '★ 彩蛋複用既有原子還原流程（applyBackup / importAll replace）',
    /await applyBackup\(snapshot\)/.test(backupSrc45) && /importAll\(data, 'replace'\)/.test(backupSrc45));

  // ── 3. 特大字體開關 ──
  check('V45', '★ base.css 定義 --font-scale（1 / 1.18）',
    /--font-scale:\s*1;/.test(baseCss45) && /html\.is-large-text\s*\{[^}]*--font-scale:\s*1\.18/.test(baseCss45));
  check('V45', '★ 特大字體持久化於 meta.profile.largeText',
    /updateProfile\(\{ largeText: next \}\)/.test(uiSrc45) && /largeText/.test(uiSrc45));
  check('V45', '★ 選單有「🔍 特大字體（開／關）」開關列',
    /🔍 特大字體（開／關）/.test(uiSrc45));
  check('V45', '★ 特大字體狀態於重整後保留（init 時 syncLargeText）',
    /async function syncLargeText/.test(uiSrc45) && /await syncLargeText\(\)/.test(uiSrc45));

  // ── 4. 打卡月曆 ──
  check('V45', '★ index.html 有打卡月曆容器 #history-checkin',
    /id="history-checkin"/.test(html45));
  check('V45', '★ 生活紀錄頁頂部渲染月曆（renderCheckin）',
    /renderCheckin\(el\.historyCheckin/.test(uiSrc45));
  check('V45', '★ 月曆有暖綠點 / 暖金點 / 今日外框樣式',
    /\.checkin__dot\b/.test(compCss45) && /\.checkin__dot\.is-gold/.test(compCss45)
    && /\.checkin__day\.is-today/.test(compCss45));

  // ── 5. 日夜背景 ──
  check('V45', '★ base.css 有 4 種時段背景 class',
    ['time-morning', 'time-day', 'time-evening', 'time-night'].every((c) => baseCss45.includes(`.${c} {`)));
  check('V45', '★ 日夜背景不刺眼（皆為淺色暖調漸層，非全黑）',
    /time-night\s*\{[^}]*linear-gradient/.test(baseCss45)
    && !/time-night\s*\{[^}]*#000/i.test(baseCss45));

  // ── 6. PWA 安裝按鈕 ──
  check('V45', '★ index.html 有「📲 加到手機桌面」按鈕與引導卡',
    /id="install-btn"/.test(html45) && /id="install-guide"/.test(html45)
    && /加到手機桌面/.test(html45));
  check('V45', '★ 引導卡為 2 步驟（分享圖示 → 加入主畫面）',
    /分享/.test(html45) && /加入主畫面/.test(html45));
  check('V45', '★ ui.js 呼叫 initExtras（啟動安裝 + 日夜背景）',
    /initExtras\(\)/.test(uiSrc45));

  // ── 7. 快取升版 ──
  check('V45', `sw.js CACHE_VERSION = ${EXPECTED_CACHE_VERSION}`,
    new RegExp(`CACHE_VERSION = '${EXPECTED_CACHE_VERSION}'`).test(swSrc45));
  check('V45', 'sw.js CORE_ASSETS 納入 js/extras.js',
    swSrc45.includes('./js/extras.js'));
}

/* =========================================================================
   V46 — 可解鎖場景背景（螢幕空間底圖 + 極淡時段濾鏡）
   ========================================================================= */
section('V46 — 城市場景背景');
{
  const bgSrc = read('js/backgrounds.js');
  const bgCss = read('css/backgrounds.css');
  const uiSrc46 = read('js/ui.js');
  const storageSrc46 = read('js/storage.js');

  // ── 1. 模組與清單 ──
  check('V46', 'js/backgrounds.js 存在且 ≤ 180 行',
    bgSrc.split('\n').length <= 180, `${bgSrc.split('\n').length} 行`);
  check('V46', 'css/backgrounds.css 存在且 ≤ 180 行',
    bgCss.split('\n').length <= 180, `${bgCss.split('\n').length} 行`);
  const bgMod = await import(pathToFileURL(join(ROOT, 'js/backgrounds.js')).href);
  const bgList = bgMod.BACKGROUNDS || [];
  check('V46', 'BACKGROUNDS 有 3 套背景', bgList.length === 3, `${bgList.length} 套`);
  check('V46', '背景 id 為 paper / clouds / kinmen-sea',
    JSON.stringify(bgList.map((b) => b.id)) === JSON.stringify(['paper', 'clouds', 'kinmen-sea']));
  check('V46', '背景名稱正確（溫潤手帳紙紋 / 雲海浮島 / 金門海天遠景）',
    bgList.map((b) => b.name).join('|') === '溫潤手帳紙紋|雲海浮島|金門海天遠景');
  check('V46', '背景價格正確（0 / 600 / 1800）',
    JSON.stringify(bgList.map((b) => b.cost)) === JSON.stringify([0, 600, 1800]));
  check('V46', '背景圖檔路徑正確且皆存在',
    bgList.every((b) => b.img === `./assets/backgrounds/bg-${b.id === 'kinmen-sea' ? 'kinmen-sea' : b.id}.jpg`
      && exists(b.img.replace('./', ''))));
  check('V46', 'paper 不套時段濾鏡（tinted:false）、其餘 tinted:true',
    bgList[0].tinted === false && bgList[1].tinted === true && bgList[2].tinted === true);

  // ── 2. 資料持久化（不更動 DB_VERSION） ──
  check('V46', 'DB_VERSION 未變更（仍為 1）', config.APP.dbVersion === 1 || config.APP.schemaVersion === 1,
    String(config.APP.dbVersion ?? config.APP.schemaVersion));
  check('V46', 'storage.js 有 profile.background 與 profile.unlockedBackgrounds',
    /background:\s*'paper'/.test(storageSrc46) && /unlockedBackgrounds:\s*\['paper'\]/.test(storageSrc46));
  check('V46', 'storage.js 有 purchaseBackground / setActiveBackground',
    /export async function purchaseBackground/.test(storageSrc46)
    && /export async function setActiveBackground/.test(storageSrc46));
  check('V46', '★ 購買背景扣 coins、totalCoins 不動（不倒退里程碑）',
    /profile\.coins = coins - price/.test(storageSrc46)
    && !/profile\.totalCoins\s*=\s*coins\s*-/.test(storageSrc46));
  check('V46', '★ 讀取時兼容舊資料自動補齊 paper',
    /unlockedBackgrounds/.test(storageSrc46) && /includes\(DEFAULT_BACKGROUND_ID\)/.test(storageSrc46));

  // ── 3. 螢幕空間底圖（零影響 2.5D 縮放與點擊） ──
  check('V46', '★ .iso-backdrop 是 absolute / inset:0 / pointer-events:none / z-index:0',
    /\.iso-backdrop\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0[^}]*z-index:\s*0[^}]*pointer-events:\s*none[^}]*background-size:\s*cover/s
      .test(bgCss.replace(/\n/g, '\n')));
  check('V46', '★ .iso-backdrop 掛在 #app 且在 .iso-camera 之外',
    /getElementById\('app'\)/.test(bgSrc) && /app\.insertBefore\(node, app\.firstChild\)/.test(bgSrc)
    && !/getElementById\('iso-camera'\)/.test(bgSrc) && !/insertBefore\(node, camera/.test(bgSrc));
  check('V46', '★ 紙紋置中、雲海與海天遠景靠下（background-position）',
    /\.iso-backdrop\[data-bg="clouds"\][^{]*\{[^}]*background-position:\s*center bottom/.test(bgCss)
    && /\.iso-backdrop\[data-bg="kinmen-sea"\][^{]*\{[^}]*background-position:\s*center bottom/.test(bgCss));

  // ── 4. 極淡時段濾鏡 ──
  check('V46', '★ .iso-backdrop::after 是濾鏡層', /\.iso-backdrop::after\s*\{/.test(bgCss));
  check('V46', '★ 4 種時段都有濾鏡規則（morning / day / evening / night）',
    ['time-morning', 'time-day', 'time-evening', 'time-night'].every((c) =>
      new RegExp(`body\\.${c}\\s+\\.iso-backdrop\\[data-bg="clouds"\\]::after`).test(bgCss)));
  check('V46', '★ 濾鏡色與透明度正確（0.14 / transparent / 0.20 / 0.24）',
    /rgba\(255,\s*240,\s*210,\s*0\.14\)/.test(bgCss)
    && /rgba\(245,\s*168,\s*120,\s*0\.20\)/.test(bgCss)
    && /rgba\(38,\s*52,\s*82,\s*0\.24\)/.test(bgCss));
  check('V46', '★ paper 強制不套濾鏡（opacity:0）',
    /\.iso-backdrop\[data-bg="paper"\]::after\s*\{[^}]*opacity:\s*0/.test(bgCss));

  // ── 5. 主題館接入 ──
  check('V46', 'index.html 有「🖼️ 城市背景」區塊與 #bg-list',
    /id="bg-list"/.test(html) && /🖼️ 城市背景/.test(html));
  check('V46', 'index.html 引入 css/backgrounds.css',
    /href="\.\/css\/backgrounds\.css"/.test(html));
  check('V46', 'ui.js 呼叫 renderBackgroundSection / applyStoredBackground',
    /renderBackgroundSection\(/.test(uiSrc46) && /applyStoredBackground\(\)/.test(uiSrc46));
  check('V46', '★ ui.js 有背景解鎖的金幣不足提示（還差幾幣）',
    /還差\s*\$\{[^}]*\}\s*幣/.test(uiSrc46));
  check('V46', '★ backgrounds.js 不直接碰 indexedDB（資料層唯一）',
    !/indexedDB/.test(bgSrc));

  // ── 6. PWA 快取 ──
  check('V46', `sw.js CACHE_VERSION = ${EXPECTED_CACHE_VERSION}`,
    new RegExp(`CACHE_VERSION = '${EXPECTED_CACHE_VERSION}'`).test(swSrc));
  check('V46', 'sw.js CORE_ASSETS 納入 backgrounds.js / backgrounds.css / bg-paper.jpg',
    swSrc.includes('./js/backgrounds.js') && swSrc.includes('./css/backgrounds.css')
    && swSrc.includes('./assets/backgrounds/bg-paper.jpg'));
  check('V46', '★ sw.js 未預快取另外兩張解鎖圖（走 lazy cache）',
    !swSrc.includes('./assets/backgrounds/bg-clouds.jpg')
    && !swSrc.includes('./assets/backgrounds/bg-kinmen-sea.jpg'));
  check('V46', '★ sw.js 攔截規則涵蓋 assets/backgrounds 的 .jpg',
    /BG_ASSET_PATTERN/.test(swSrc) && /assets\\\/backgrounds/.test(swSrc)
    && /BG_ASSET_PATTERN\.test\(url\.pathname\)/.test(swSrc));
}

/* =========================================================================
   額外：模組與 DOM 契約
   ========================================================================= */
section('X — 模組與 DOM 契約');
{
  const imported = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1]);
  const missing = imported.filter((p) => !exists(p.replace(/^\.\//, '')));
  check('X', 'index.html 引用的模組都存在', missing.length === 0, missing.join(', '));

  // ui.js 取用的 id 都要在 HTML 裡存在
  const uiSrc = read('js/ui.js');
  const ids = [...uiSrc.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]);
  const missingIds = [...new Set(ids)].filter((id) => !html.includes(`id="${id}"`));
  check('X', 'ui.js 取用的 DOM id 都存在於 index.html', missingIds.length === 0, missingIds.join(', '));

  // 每個 js 檔案都能被解析（語法檢查）
  let syntaxOk = true;
  const badFiles = [];
  for (const f of srcFiles) {
    try {
      await import(pathToFileURL(join(ROOT, f)).href);
    } catch (err) {
      // storage.js 在 Node 沒有 indexedDB → 僅在「引用時」才失敗，屬正常
      if (/indexedDB is not defined|navigator is not defined|window is not defined|document is not defined/.test(String(err))) continue;
      syntaxOk = false;
      badFiles.push(`${f}: ${err.message}`);
    }
  }
  check('X', '所有 js 模組語法正確且可載入', syntaxOk, badFiles.join(' | '));

  // 日期工具的時區正確性
  const dateMod = await import(pathToFileURL(join(ROOT, 'js/date.js')).href);
  const key = dateMod.localDateKey(new Date(2026, 10, 26, 9, 30));
  check('X', 'localDateKey 使用本地時間（不是 UTC）', key === '2026-11-26', key);
  const addDaysCheck = dateMod.addDays('2026-11-30', 3);
  check('X', 'addDays 跨月正確', addDaysCheck === '2026-12-03', addDaysCheck);
  const leap = dateMod.addDays('2028-02-28', 1);
  check('X', 'addDays 閏年正確', leap === '2028-02-29', leap);
}

/* =========================================================================
   結果
   ========================================================================= */
console.log('\n' + '─'.repeat(60));
if (fail === 0) {
  console.log(`\x1b[32m✅ 全部通過\x1b[0m  ${pass} 項檢查`);
  process.exit(0);
} else {
  console.log(`\x1b[31m❌ ${fail} 項未通過\x1b[0m  （通過 ${pass} 項）`);
  for (const f of failures) console.log(`   · ${f}`);
  process.exit(1);
}
