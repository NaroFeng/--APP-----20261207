# AGENTS.md — 銀髮生活城市 開發手冊（精簡版）

> 本檔為**最高優先級規範**，僅保留當前有效的硬性條文。
> 歷史規格細節（V1–V46 驗收表、Phase 規劃、防呆文案、資料字典）已歸檔至
> **`docs/SPEC_ARCHIVE.md`**；需查閱舊條文時請局部搜尋該檔，勿整檔讀取。

## 1. 專案定位與結構

**銀髮生活城市（Silver-City）**：純原生 Vanilla JS（ES Modules）、**零外部執行期依賴**、
離線優先 PWA。7×7 2.5D 浮空島城市；長者每記一筆生活紀錄，就養出一棟建築。
口號：**不用學，按一壓就會** / **零建置、零後端、零登入、資料不出手機**。

目錄地圖（檔名 → 職責）：

| 路徑 | 職責 |
|---|---|
| `index.html` | 單頁 App Shell：首頁城市、底部三鍵列、所有 Modal 容器 |
| `manifest.json` | PWA 安裝資訊（相對路徑） |
| `sw.js` | Service Worker：App Shell 預快取 ＋ 大型圖檔 lazy cache |
| `js/config.js` | 唯一設定來源（類別、門檻、冷卻、語音規則、主題表） |
| `js/storage.js` | **唯一資料存取層**（IndexedDB、交易、匯出／匯入） |
| `js/main-app-bridge.js` | **跨 App 連動橋接**（唯讀主 App 同源本機儲存；今日事件 → 建築資格解鎖） |
| `js/ui.js` | 畫面渲染與互動（首頁、記事兩步式、各 Modal） |
| `js/grid.js`、`js/board-iso.js` | 7×7 棋盤狀態、2.5D 等距繪製與鏡頭互動 |
| `js/voice.js` | 語音快速記事與 Step 2 聽寫（純前端解析） |
| `js/postcard.js` | 今日明信片（原生 `<canvas>` 繪製） |
| `js/main.js` | 啟動流程與模組組裝 |
| `css/` | `base.css`（字級階梯與變數）、`layout.css`、`components.css`、`city.css`、`board-iso.css`、`backgrounds.css`、`embed.css`（iframe／子目錄嵌入版：可垂直捲動、390px 零水平溢出） |
| `assets/` | 圖示與各主題 24 棟建築去背 PNG |
| `tools/run-quiet.mjs` | 靜音快測入口（失敗才看 `.tmp/test.log`） |
| `docs/SPEC_ARCHIVE.md` | 歷史完整規格（V1–V46、Phase 規劃、文案庫） |

## 2. 開發與快測指令

- 靜音快測：`node tools/run-quiet.mjs`（**唯一**快測入口）。
- 僅在失敗時讀取 `.tmp/test.log` 的失敗段落，勿整檔貼上。
- 本地預覽：專案根目錄 `python -m http.server`（無 `npm install`、無 lockfile）。
- 產出物只含 HTML/CSS/JS；**不得**新增 `package.json` 相依或任何建置步驟。
- 跨機實機驗收：`node tools/silver-city-e2e.mjs`（於母專案根目錄，借用兄弟專案 playwright）。
- 快測全綠後可執行**本地** `git commit`；**嚴禁自動 `git push`**。

## 3. 不可違反的硬紅線

- **相對路徑**：全站資源一律 `./` 相對路徑，**零根斜線**（`/assets/`、`/sw.js`、`/index.html` 全禁），確保 GitHub Pages 子路徑部署不 404。
- **單一資料層**：`IndexedDB` 的 `DB_VERSION` 維持 `1`（8 stores）；所有讀寫唯一入口為 `js/storage.js`。新增外掛模組**不得**直接操作 IndexedDB，一律經 `storage.js` 的交易 API。
- **跨 App 唯讀例外**：`js/main-app-bridge.js` 是**唯一**可讀取同源本機儲存（主 App 的 `lohas-reminders-v1`）的模組，且**唯讀**（不寫回、不改格式）；其餘模組一律禁止本機儲存／cookie（驗證見 `tools/verify.mjs` V2 例外清單）。
- **嵌入版版面**：`js/main.js` 偵測到 iframe 或 `?embed=1` 時才套用 `css/embed.css`（解除「零捲動」鎖定 → 可正常垂直捲動）；**獨立開啟時版面完全不變**（維持長者友善的一屏零捲動）。
- **分流防呆**：藥局 `cooldownMinutes = 240` 分鐘、其餘 5 類 30 分鐘；一般類別選「不同的新事件」計入當日進度，藥局「吃另一種藥」屬同一服藥時段不計入進度。
- **雙軌金幣**：`coins` 為可花費餘額、`totalCoins` 為歷史累計；里程碑只看 `totalCoins`，花幣不得讓稱號倒退。
- **每日建築上限**：同一大類當天最多產出 1 棟建築；當日已達標後的追加紀錄仍可寫入，但**一律不發金幣**。
- **隱私紅線**：明信片（`js/postcard.js`）**絕不**曝光記帳金額或細項，只呈現鼓勵與城市概況。
- **適老底線**：主畫面零捲動（`100dvh` + `overflow: hidden`）；主要觸控鈕 ≥ 48px（主按鈕 ≥ 56px）；已放置建築加高對比等級角標（Lv.N）。
- **堆疊順序**：彈窗 `z-index` 必須**嚴格高於**棋盤與步道，棋盤層設 `isolation: isolate` 隔絕堆疊。
- **禁用拖曳**：不得引入任何拖曳手勢，搬家一律「點選 → 選目的地」並支援互換（Swap）。
- **禁用第三方庫**：不得引入截圖／轉圖庫（`html2canvas`、`dom-to-image` 等），明信片一律用原生 `<canvas>`。
- **禁用前端鬧鐘**：不得用 `setTimeout` ＋ `Notification` 假裝服藥鬧鐘，一律交原生行事曆（`.ics`）。
- **Service Worker**：`sw.js` 快取升版時**須同步**更新 `tools/verify.mjs` 的對應斷言，否則快測必紅；非預設的大型圖檔一律走 lazy cache，不得塞進 App Shell 預快取。

## 4. AI 協作防膨脹規則

- 新功能優先以**獨立外掛模組**實作（單一職責、`import/export` 對外介面清晰）。
- 單一檔案 **> 350 行**時，須於交付說明中提出**拆檔建議**，不得默默膨脹。
- **Write-First**：動筆前**禁讀** `docs/SPEC_ARCHIVE.md` 與 `tools/verify.mjs`；先寫，再跑快測。
- 除非當次 Prompt **明確要求**，**嚴禁**主動在 `tools/verify.mjs` 追加新的 Vxx 測試區塊，或順手修改 JS／CSS／HTML／`sw.js`。
- 歷史規格 V1–V46 請**按需局部查詢** `docs/SPEC_ARCHIVE.md`（grep 定位單條，禁止整檔讀取）。
- 常用驗收錨點（完整條文見 `docs/SPEC_ARCHIVE.md`）：

| 編號 | 摘要 |
|---|---|
| A25 | 同一大類當天最多產出 1 棟建築 |
| A41 | 當日已達標後續寫入發放 0 金幣 |
| A49 | 記事 Step 1 主動顯示語音按鈕 |
