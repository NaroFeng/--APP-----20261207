# PLAN.md — 銀髮生活城市 專案計劃

> 對應規範：`AGENTS.md`（鐵律 / 驗收標準）
> 對應資料規格：`DATA_SCHEMA.md`（IndexedDB schema / 建築目錄）
> 本檔維護重點：**每個 Phase 開工前更新「進度」欄位**；架構有變動就更新對應章節。

---

## 1. 專案範圍

### 1.1 做什麼

| 模組 | 說明 | 歸屬 Phase |
|---|---|---|
| 生活紀錄 | 6 大類、每日達標閾值、進度緩衝 | Phase 1 |
| 防呆機制 | **分流冷卻**（藥局 240 分／其餘 30 分）+ 大字確認視窗 | Phase 1 |
| 藥品方案 | 短期／長期藥模板、療程天數、動態藥局 target | Phase 1 |
| 歷史快捷 | 每類別前 3 頻繁項目，一點即成 | Phase 1 |
| 城市養成 | 5×5 棋盤、放置、自動合併、拆除、退休 | Phase 2 |
| 金幣經濟 | **雙軌**：紀錄 / 合併 / 退休 的獎勵 | Phase 2 |
| 金幣里程碑 | 依**累計**金幣自動解鎖城市稱號 | Phase 2 |
| 主題包系統 | `THEMES` 註冊表、主題館購買、即時切換 | Phase 2 |
| 城市棋盤 | 5×5 棋盤、放置、自動合併、拆除、退休 | Phase 2 |
| 收藏圖鑑 | 已退休 Lv.4 的永久收藏瀏覽 | Phase 2 |
| 朋友 NPC | 漫步動畫 + 點擊關心 | Phase 2 |
| 語音輸入 | Web Speech API（**輔助**路徑）＋ 大字體確認卡片 | Phase 3 |
| 生活紀錄時間軸 | 依日期分組的時間軸 ＋ 今日統計 | Phase 3 |
| 備份還原 | 匯出 / 匯入 JSON | Phase 3 |
| 今日明信片 | 原生 `<canvas>` 繪製 + 分享／下載 | Phase 3 |
| PWA 交付 | manifest、SW、離線、圖示 | Phase 1 骨架 + Phase 3 收尾 |

### 1.2 不做什麼（明確排除，避免範圍膨脹）

- ❌ 多帳號 / 登入 / 雲端同步（純本地，資料不出裝置）
- ❌ 社交網路、聊天機器人、真實 NPC AI
- ❌ 任何形式的廣告、推播通知、追蹤
- ❌ 醫療建議 / 藥物提醒排程（本 App 只「記錄」，不做醫療判斷）
- ❌ 桌機版專屬佈局（mobile-first，桌機只是放大版）
- ❌ 第三方截圖／轉圖庫（明信片一律用原生 `<canvas>` 繪製）

---

## 2. 專案目錄樹

```
銀髮生活城市/
│
├── index.html                    ★ App Shell：六大按鈕區 + 城市棋盤 + 所有 Modal 骨架
├── manifest.json                 PWA 設定（名稱、圖示、顯示模式、捷徑）
├── sw.js                         Service Worker（App Shell 預快取 + 美術資產 lazy cache）
├── .nojekyll                     GitHub Pages：關閉 Jekyll（點開頭檔不被忽略）
├── AGENTS.md                     開發鐵律與驗收標準
├── PLAN.md                       本檔
├── DATA_SCHEMA.md                IndexedDB schema + 建築目錄
├── README.md                     使用說明 / 部署說明 / 給長者的操作指引
│
├── css/
│   ├── base.css                  ★ :root 設計 tokens、reset、字體階梯、對比色票
│   ├── layout.css                App Shell 版面：頂欄 / 內容區 / 底部導覽 / 捲動
│   ├── components.css            按鈕 / 卡片 / 晶片 / Modal / Toast / 進度條
│   └── city.css                  5×5 棋盤格、建築卡片、合併動畫、放置模式
│
├── js/
│   ├── main.js                   ★ 啟動流程：開機畫面 → 載入 storage → 渲染 → 綁事件
│   ├── config.js                 ★ 唯一設定來源：6 大類別(含冷卻/閾值)、建築目錄(24)、
│   │                                 金幣、里程碑、朋友、藥品模板
│   ├── storage.js                ★ 唯一資料存取層（IndexedDB 封裝 + 交易 + 匯入匯出）
│   ├── date.js                   本地日期工具：dateKey / 跨日判定 / 加天 / 格式化
│   ├── buffer.js                 進度緩衝：達標判定、跨日重置、動態 target、發放建築
│   ├── dedupe.js                 防呆：依類別冷卻判定 + 通用/藥局兩種確認視窗流程
│   ├── presets.js                歷史快捷：前 3 名統計 + 藥品方案（療程、每日次數）
│   ├── grid.js                   棋盤：放置、合併、拆除、退休、爆倉判定
│   ├── theme.js                  ★ 主題包：讀寫 activeTheme / unlockedThemes、購買主題
│   ├── ics.js                    ★ RFC 5545 行事曆提醒（療程 .ics + 延後補提醒 .ics）
│   ├── milestones.js             累計金幣里程碑解鎖（Phase 2）
│   ├── voice.js                  ★ Phase 3 上半：語音快速記事（Web Speech API ＋
│   │                                 純前端 Keyword/Regex 解析 ＋ 大字體確認卡片）
│   ├── audio.js                  WebAudio 合成音效（無外部音檔）
│   ├── ui.js                     渲染層：按鈕、快捷列、棋盤、Modal、Toast、announce
│   ├── backup.js                 匯出 / 匯入 JSON 流程與 UI
│   └── postcard.js               今日明信片：原生 canvas 繪製 + share/download（Phase 3）
│
├── assets/
│   ├── buildings/                ★ 美術資產包《銀髮記帳與生活城市》
│   │   ├── kinmen/              主題包：金門風華（免費預設）
│   │   │   └── {type}_lv{1-4}.png   6 類 × 4 級 = 24 張
│   │   ├── classic/             主題包：溫馨小鎮（150 金幣）
│   │   │   └── {type}_lv{1-4}.png   6 類 × 4 級 = 24 張
│   │   └── README.md             美術規格（尺寸、留白、命名、主題新增流程）
│   ├── sounds/                   （選用）若要真實音檔；預設用 WebAudio 合成，不需檔案
│   └── icons/                    PWA 圖示（192 / 512 / 1024 / maskable / apple-touch / favicon）
│       ├── icon-source.jpg       圖示原圖（唯一來源，tools/make_icons.py 由此轉換）
│       ├── icon-192.png          192×192
│       ├── icon-512.png          512×512
│       ├── icon-1024.png         1024×1024
│       ├── icon-maskable-512.png 512×512（主體置於安全區內）
│       ├── apple-touch-icon.png  180×180（iOS 主畫面捷徑）
│       └── favicon-32.png        32×32（瀏覽器分頁圖示）
│
└── tools/                        開發期工具（不影響部署）
    ├── verify.mjs                ★ 零相依驗證：建築目錄 / Emoji 覆蓋 / 索引 / 禁用 API
    └── shot-states.mjs           （選用）截圖各種狀態
```

> **執行期只需要**：`index.html`、`css/`、`js/`、`manifest.json`、`sw.js`、`assets/`（含 `assets/icons/`）。
> `tools/` 與文件不進部署包。

### 2.1 檔案責任表（避免互相踩）

| 檔案 | 只負責 | 絕不碰 |
|---|---|---|
| `js/config.js` | 靜態設定（類別、閾值、冷卻、建築、朋友、金幣、里程碑、藥品模板） | 不做任何 IO |
| `js/storage.js` | IndexedDB 讀寫 | 不碰 DOM、不含業務規則 |
| `js/buffer.js` | 達標 / 跨日 / 動態 target / 發放建築 | 不直接寫 DB，透過 storage 的交易 API |
| `js/dedupe.js` | 依類別冷卻判定 | 不寫 DB |
| `js/presets.js` | 快捷前 3 名 + 藥品方案（療程、每日次數） | 不直接寫 DB（透過 storage） |
| `js/grid.js` | 棋盤規則（純邏輯）+ 合併演算法 | 不碰 DOM |
| `js/ui.js` | 畫面渲染 | 不直接碰 DB（一律呼叫 storage） |
| `js/voice.js` | 語音辨識 + 關鍵字對應 | 不寫 DB（交給 ui → dedupe → buffer） |
| `js/milestones.js` | 累計金幣里程碑判定 | 不碰 DOM |
| `js/postcard.js` | 明信片 canvas 繪製 | 不寫 DB（只讀傳入的資料） |

---

### Phase 2.5 — UX 極簡化與規則修訂（不新增 Object Store）

**目標**：讓長者打開 App「第一眼就看城市、想記事時兩步就記完」。
**約束**：**不新增 IndexedDB Object Store**，只擴充既有 store 的欄位。

| # | 工作項 | 產出 |
|---|---|---|
| 2.5.1 | 頂列瘦身回單排（精簡日期 / coins / 稱號） | 最大可視面積留給棋盤 |
| 2.5.2 | 首頁移除 6 顆攤開的分類大按鈕 | 首頁＝城市 |
| 2.5.3 | 底部固定三鍵拇指列（`safe-area-inset-bottom`） | 蓋房子/合併・＋記事・選單 |
| 2.5.4 | 棋盤等級角標（`Lv.1`–`Lv.4`，高對比） | 秒辨等級 |
| 2.5.5 | 「記事」兩步漸進式彈窗（Step 1 選類別 → Step 2 差異化欄位） | 每次單一決策 |
| 2.5.6 | 零斷點蓋房導流（達標當下顯示「馬上蓋」／「先放倉庫」） | 記完就看到建築 |
| 2.5.7 | 建築搬家（點選式・支援互換 Swap・不做收回倉庫） | 零拖曳自由佈置 |
| 2.5.8 | `storage.moveOrSwapBuilding(fromPos, toPos)` 單一原子交易 | 資料一致性 |
| 2.5.9 | 搬家／放置模式降躁（隱藏 NPC 與提醒框） | 不干擾點擊 |
| 2.5.10 | 建築頭頂進度提醒框（僅瀏覽模式、最高等級建築、同級取最前） | 雙層提醒 (a) |
| 2.5.11 | 朋友 NPC 隨機提醒氣泡（8–12 秒輪流、`pointer-events: none`） | 雙層提醒 (b) |
| 2.5.12 | **修正超額產幣 Bug**（`granted` 後一律 0 金幣） | 純任務產幣 |
| 2.5.13 | `presets.reminderTimes`（可自訂服藥時間，向下相容） | 療程時間可調 |
| 2.5.14 | `js/ics.js`：RFC 5545 療程 `.ics` + 延後補提醒 `.ics` | 交給原生行事曆 |
| 2.5.15 | 未滿 4 小時智慧提示 ＋「延後 30 分鐘再提醒」雙軌 | 醫療安全 |
| 2.5.16 | `meta['medicineSnooze']` 狀態 + 前台到時自動彈窗提醒 | 站內補提醒 |
| 2.5.17 | `tools/verify.mjs` 新增 V22～V32 | 機械驗收 |

**Phase 2.5 關卡**

- [ ] A32～A45 全部通過
- [ ] `tools/verify.mjs` 全綠（V22～V32）
- [ ] 跨文件一致性全綠
- [ ] Phase 1 / Phase 2 舊測試**改用新選擇器**後仍全綠
- [ ] **未新增任何 Object Store**（DB_VERSION 不變）

---

## 3. 三階段迭代計劃

### Phase 1 — 地基：資料層 + 紀錄 + 防呆 + 藥品方案 + 快捷

**目標**：長者能按下大按鈕完成紀錄、看到進度、拿到建築（暫時不入棋盤）。

| # | 工作項 | 產出 |
|---|---|---|
| 1.1 | App Shell：`index.html` 骨架 + `css/base.css` tokens + 開機畫面 | 可開啟的空殼，6 顆大按鈕 |
| 1.2 | `js/config.js`：6 類別（含 `target` / `cooldownMinutes`）+ 24 建築（含 Emoji 佔位）+ 金幣 + 里程碑 + 藥品模板 | 單一設定來源 |
| 1.3 | `js/storage.js`：DB 建立、8 個 store、索引、交易、`exportAll/importAll` | 資料層可用 |
| 1.4 | `js/date.js` + `js/buffer.js`：dateKey、跨日重置、達標判定、**動態 target** | 進度緩衝正確 |
| 1.5 | `js/dedupe.js`：**分流冷卻**（藥局 240／其餘 30）+ 通用視窗 + **藥局專屬視窗** | 防呆可擋 |
| 1.6 | `js/presets.js` + 快捷列 UI：前 3 名、一點即成 + **藥品方案（短期／長期模板、療程）** | 快捷可點、藥品可登記 |
| 1.7 | `js/audio.js`：WebAudio 音效 + 開關 | 回饋有感 |
| 1.8 | `manifest.json` + `sw.js` + `assets/icons/` | 可安裝、可離線開啟 |
| 1.9 | `tools/verify.mjs` | 機械驗證過關 |

**Phase 1 關卡（Definition of Done）**

- [ ] A1～A8 全部通過（`AGENTS.md` §6.2）
- [ ] A16～A20 全部通過（藥局冷卻分流 / 藥品方案 / 動態 target）
- [ ] `node tools/verify.mjs` 全綠
- [ ] 離線（DevTools → Network → Offline）重新載入仍可記錄
- [ ] 跨日重置正確（用注入測試時間驗證）
- [ ] 分流防呆：5 類 30 分鐘、藥局 240 分鐘，兩種視窗行為都正確
- [ ] **獲得建築時先放進「待放置倉庫」**（Phase 2 才放進棋盤），確認建築不會遺失

**風險**：`time_stamp` 與 `dateKey` 的時區錯誤（UTC vs 本地）→ 必測跨日與跨月。

---

### Phase 2 — 城市：5×5 棋盤 + 合併 + 雙軌金幣 + 主題包 + 里程碑 + 朋友

**目標**：把 Phase 1 產生的建築放進城市，升級、爆倉處理、金幣回饋、主題包切換、里程碑稱號、朋友互動。

| # | 工作項 | 產出 |
|---|---|---|
| 2.1 | `js/grid.js`：棋盤資料結構（row/col）、放置、取出 | 可放可取 |
| 2.2 | `css/city.css`：5×5 網格、格子視覺、空地提示、放置模式 | 棋盤看起來像城市 |
| 2.3 | 放置流程：獲得建築 →「🏙️ 立刻放置」→ 空地高亮 → 點選放置 | 完整放置動線 |
| 2.4 | 待放置倉庫 UI（`📦 倉庫 (n)`） | 不放也不會遺失 |
| 2.5 | **自動合併**演算法 + 「🤝 自動合併」大按鈕 | 一鍵升級 |
| 2.6 | 合併動畫（兩棟合體 → 升級）＋ 音效 ＋ 金幣獎勵 | 有爽感 |
| 2.7 | 點擊建築 → 選單：「🧹 拆除(不退費)」（全部等級）／「💰 退休」（Lv.4） | 爆倉處理 |
| 2.8 | 爆倉提示「城市太擠囉！」 | 滿格引導 |
| 2.9 | 朋友 NPC（`friends` store）：茶館(`social`)紀錄解鎖朋友、可對話 | 社交感 |
| 2.10 | Emoji Fallback 完整運作 + 美術接入說明（`assets/buildings/README.md`） | 無破圖 |
| 2.11 | `js/theme.js`：**`THEMES` 註冊表**（id / name / assetDir / cost / boardPalette / buildingNames） | 外觀與資料解耦 |
| 2.12 | 主題館（商店）：預覽、切換已解鎖主題、購買未解鎖主題（**大字體防誤觸確認**） | 可花費金幣 |
| 2.13 | **雙軌金幣**：`coins`（可花費）／`totalCoins`（累計）；購買扣 `coins`，`totalCoins` 不動 | 稱號不倒退 |
| 2.14 | `js/milestones.js`：依 `totalCoins` 的里程碑（200/600/1500）→ 解鎖城市稱號 + 提示 | 長期回訪動機 |
| 2.15 | 里程碑稱號顯示於頂列 | 看得見的獎勵 |
| 2.16 | **建築放大詳情**：點擊棋盤建築 → 200–240px 放大圖 + 該主題在地化名稱 + 管理選單 | 看清細節 |
| 2.17 | 主題切換即時反映：棋盤 / 倉庫 / 收藏圖鑑 / 詳情視窗**不重整頁面** | 一致性 |
| 2.18 | 收藏圖鑑（已退休 Lv.4）瀏覽 | 成就感 |
| 2.19 | 朋友 NPC：畫面上**非同步漫步** + 點擊關心（累積 `social` 紀錄） | 陪伴感 |

**Phase 2 關卡**

- [ ] A9、A10 通過
- [ ] A21 通過（金幣里程碑解鎖一次且不重複提示）
- [ ] A23～A31 通過（棋盤 / 合併 / 建築上限 / 拆除退休 / 放大詳情 / 主題館 / 主題即時切換 / 里程碑不倒退 / 朋友互動）
- [ ] 合併演算法：4 棟同類 Lv.1 能鏈式合成 1 棟 Lv.3
- [ ] 合併結果與金幣一致（`config.js` 的金幣表）
- [ ] 棋盤滿 25 格、無可合併 → 正確提示
- [ ] 拆除有二次確認、**不退幣**
- [ ] Lv.4 退休 → 建築進入永久收藏、金幣入帳
- [ ] 放置模式下點已佔用的格子 → 正確提示而非覆蓋
- [ ] 里程碑只解鎖**裝飾性**內容，不發放金幣（金幣仍只進不出）

**風險**：合併演算法在「多組同時可合併」時順序不確定 → 規則固定為
「依 `placedAt` 升序取最前面兩棟合併，合併結果留在後者（較新）的格子」，並在單一交易內完成。

---

### Phase 2.5 — 美術接入（與 Phase 2 併行，不阻擋）

美術資產包到位後，只做兩件事：

1. 把 24 張 PNG 放進 `assets/buildings/`（命名 `{type}_lv{N}.png`）。
2. 把 24 筆加進 `sw.js` 的 `CORE_ASSETS`（或改為首次用到時 lazy cache）。

程式碼**零修改**（因為 `config.js` 已經寫好路徑，Emoji Fallback 會自動讓位給 PNG）。

驗收：`tools/verify.mjs` 的 V3 檢查 24 個檔案都存在；V4 確保 Emoji 佔位仍保留（圖沒載入時有備援）。

---

### Phase 3 — 語音 + 備份 + 交付打磨

| # | 工作項 | 產出 |
|---|---|---|
| 3.1 | `js/voice.js`：Web Speech API 封裝、不支援就隱藏按鈕 | 語音可選 |
| 3.2 | 關鍵字對應表（繁中 → 6 類別）+ 數量抽取（「喝水 300cc」） | 說了就懂 |
| 3.3 | 語音結果 → 預填歷史最常用名稱 → **確認視窗** → 才寫入 | 語音不亂寫 |
| 3.4 | `js/backup.js`：匯出 JSON（下載檔）、匯入（讀檔 + 驗證 + 摘要 + 確認） | 可備份 |
| 3.5 | 歷史紀錄頁（依日期列出所有紀錄，可刪除誤記） | 可回溯 |
| 3.6 | 設定頁（音效開關、語音開關、清除資料、關於） | 可調 |
| 3.7 | 適老化無障礙稽核（對比、鍵盤、螢幕閱讀器、reduced-motion） | 合規 |
| 3.8 | 教學導覽（首次開啟的 3 步圖文說明） | 長者會用 |
| 3.9 | README（給長者的一頁操作說明 + 給維護者的部署說明） | 可交接 |
| 3.10 | `js/postcard.js`：**原生 `<canvas>`** 繪製「今日成果明信片」（今日新增建築 + 事項清單）→ PNG | 可分享的成果 |
| 3.11 | 分享流程：`navigator.share()`（含 `files`）優先；不支援則降級為下載 PNG | 分享得到 |
| 3.12 | 明信片版面：日期、今日紀錄清單、新建築 Emoji/美術、鼓勵話語 | 有溫度 |

**Phase 3 關卡**

- [ ] A11、A12、A13、A14、A15 全部通過
- [ ] A22 通過（今日明信片：canvas 繪製 + share／download 降級）
- [ ] 不支援語音的瀏覽器上，語音按鈕**整顆消失**且版面不塌
- [ ] 匯入前顯示「將匯入 N 筆紀錄 / N 棟建築」的摘要，並二次確認
- [ ] 匯入可選擇「取代」或「合併」（合併以 id 去重）
- [ ] 教學導覽可略過、只出現一次
- [ ] 明信片**完全不使用**第三方截圖庫（全專案搜尋 `html2canvas` / `dom-to-image` 為 0）
- [ ] 不支援 `navigator.share()` 的瀏覽器自動降級為下載，且使用者看得到說明

---

### 3.1 階段時間軸（建議，1 人開發）

```
Week 1   ├─ Phase 1 ████████████  (骨架 / storage / buffer / dedupe / presets / 藥品方案)
Week 2   ├─ Phase 1 ████
         ├─ Phase 2 ████████████  (棋盤 / 合併 / 金幣 / 朋友 / 里程碑)
Week 3   ├─ Phase 2 ███
         ├─ Phase 2.5 ██         (美術接入)
         ├─ Phase 3 ████████     (語音 / 備份 / 明信片 / 打磨)
Week 4   └─ 測試 / 修正 / 社區試用
```

---

## 4. 資料流總覽

```
                 ┌──────────────────────┐
   使用者點擊 ──▶ │  UI 層 (ui.js)      │
                 └──────────┬───────────┘
                            │ 取得 category + itemName + source
                            ▼
                 ┌──────────────────────┐
                 │ 防呆層 (dedupe.js)   │  ◀── 查 logs 最近一筆同類 time_stamp
                 │ 依類別取冷卻分鐘數    │      藥局 240 分 / 其餘 30 分
                 └──────────┬───────────┘
            ┌────────────────┼────────────────┐
            │ 視窗取消        │ 選「按錯了」     │ 選「新的事件／吃另一種藥」
            ▼                ▼                ▼
         不儲存           不儲存        ┌────────────────────┐
                                        │ 進度層 (buffer.js) │
                                        │ current_count + 1  │
                                        │ 達標? → 發放建築    │
                                        └─────────┬──────────┘
                                                  ▼
                                        ┌────────────────────┐
                                        │ storage.js（交易） │
                                        │ logs + progress    │
                                        │ + presets + coins  │
                                        │ + warehouse        │
                                        └─────────┬──────────┘
                                                  ▼
                                        ┌────────────────────┐
                                        │ grid.js (Phase 2)  │ 放置 / 合併
                                        └─────────┬──────────┘
                                                  ▼
                                        ┌────────────────────┐
                                        │ milestones.js      │ 累計金幣解鎖
                                        │ (Phase 2)          │
                                        └────────────────────┘
```

> **「新的事件／吃另一種藥」分支的特殊性**：該筆仍寫入 `logs`（`counted = false`），
> 但 **`current_count` 不增加** → 同一服藥／同一事件時段只算一次，
> 且當日該類別的建築仍封頂 1 棟。

---


## 5. Emoji Fallback 機制（美術未到位前的核心設計）

### 5.1 目標

**在 24 張 PNG 到位之前，App 的每一個建築位置都必須有完整、可辨識、能看出等級差異的視覺，
且永遠不會出現破圖（broken image icon）。**

### 5.2 三層Fallback 機制

| 層 | 機制 | 觸發條件 |
|---|---|---|
| L1 | **PNG 優先** | `<img src="assets/buildings/water_lv1.png">` 正常載入 → 顯示美術 |
| L2 | **Emoji 佔位** | `img.onerror` 觸發 → 換成對應等級的 Emoji 字符 | 
| L3 | **純文字標籤** | Emoji 也拿不到（極端環境）→ 顯示「💧Lv.1」文字徽章 |

實作方式（`js/ui.js` 的 `renderBuilding()`）：

```
建立 <div class="building">
  ├─ <span class="building__emoji">💧</span>   ← 一開始就渲染（永遠存在）
  └─ <img class="building__img" src="...png"> ← 疊在 emoji 上
       └─ onload  → 加上 .has-art（emoji 淡出）
       └─ onerror → 移除 img，只留 emoji
```

> 關鍵：**Emoji 先渲染、圖片後疊上去**。這樣圖片載入中不會閃爍空白，
> 圖片失敗也永遠有東西可看。`<img>` 使用 `loading="lazy"` 避免一次載 24 張。

### 5.3 Emoji 對應表（24 筆，與 `DATA_SCHEMA.md` §10 一致）

| 類別 | 代號 | Lv.1 | Lv.2 | Lv.3 | Lv.4 |
|---|---|---|---|---|---|
| 水源 | `water` | 💧 | 🚰 | ⛲ | 🌊 |
| 藥局 | `medicine` | 💊 | 💉 | 🏪 | ⚕️ |
| 金庫 | `vault` | 👛 | 🏦 | 💎 | 👑 |
| 植物園 | `garden` | 🌱 | 🌷 | 🌳 | 🏵️ |
| 茶館 | `social` | 🍵 | 🫖 | 🏮 | 🎋 |
| 健康站 | `wellness` | 🧼 | 🚿 | 🏥 | 🫀 |

> 規則：**同一類別的 4 級 Emoji 必須互不相同**（讓長者看得出等級差），
> 且全部 24 個不得重複（`tools/verify.mjs` V4 自動檢查）。
> 代號鎖定為 `medicine` / `water` / `vault` / `garden` / `social` / `wellness`（V15 檢查）。

### 5.4 美術接入時的切換

1. 放入 `assets/buildings/{type}_lv{N}.png`
2. `sw.js` 的 `CORE_ASSETS` 加入該路徑（或保留 lazy cache）
3. `tools/verify.mjs` 確認 24 檔存在

**不需要改任何 JS 邏輯**——`config.js` 早已寫好 `imagePath`，
L1/L2/L3 機制會自動讓 PNG 取代 Emoji。

---

## 6. 流程圖（文字版）

### 6.1 單一類別「達標 → 發放建築」流程

以【水源】為例（target = 3）。其他 5 類邏輯完全相同，僅 target 不同。

```
[使用者點擊大按鈕「💧 喝水 (0/3)」]
        │
        ├─ 該類別當日進度是否已滿足且已發過建築？(granted == true)
        │       │
        │       ├─ 是 ─▶ [仍可繼續記錄，但直接走「不計入進度」分支]
        │       │         （例如喝水喝到第 4、5 次，紀錄照存，但不會再發建築）
        │       │            → 跳到【寫入紀錄（counted = false）】
        │       │
        │       └─ 否 ─▶ 往下
        │
        ▼
[開啟「記錄一筆」視窗]
   ├─ 標題：💧 喝水
   ├─ 顯示目前進度：今天已喝 1 / 3 次
   ├─ 大按鈕區：
   │     ├─ 「☀️ 喝水」   → 直接以預設名稱「喝水」完成紀錄
   │     ├─ 「💧 300cc」  → 以「300cc」完成紀錄
   │     ├─ 「＋ 其他」   → 開啟文字輸入（預填歷史最常用名稱）
   │     └─ 「✕ 取消」
   ├─ 快捷列（歷史前 3 名）：[降血壓藥] [維他命] [魚油] ← 點一下即完成
   └─ （僅藥局）「💊 登記新藥」→ 開啟藥品方案設定（見 §6.8）
        │
        ▼
[提交：category, itemName, source]
        │
        ▼
════ 防呆關卡 ════（詳見 §6.2，冷卻時間依類別分流）
        │
        ▼
[storage 交易開始]  (atomic)
   ├─ 寫 logs：{ type, itemName, time_stamp: Date.now(), dateKey, source, counted }
   ├─ 寫 presets：該 (type, normalizedName) 的 count +1、lastUsedAt 更新
   ├─ 寫 progressBuffer[(dateKey, type)]：current_count += 1
   │        └─ current_count 上限 = target（超過不累加）
   ├─ 判斷：current_count >= target 且 granted == false？
   │        ├─ 是 → granted = true
   │        │      └─ 寫 warehouse：{ type, level: 1 }   ← 待放置建築
   │        │      └─ coins += 發放獎勵、totalCoins += 發放獎勵
   │        │      └─ 檢查里程碑（Phase 2）
   │        │      └─ transaction complete
   │        │      └─ ▼ 顯示「獲得建築」視窗
   │        └─ 否 → transaction complete
   └─ transaction complete
        │
        ▼
[顯示「獲得【水源(Lv.1)】！」視窗]
   ├─ 大字：建築預覽（Emoji 或 PNG）+ 「水源(Lv.1)」
   ├─ 按鈕：「🏙️ 立刻放置」  → 關閉視窗 → 進入放置模式 → 點空地 → 放下
   ├─ 按鈕：「📦 先放倉庫」  → 關閉視窗 → 建築留在 warehouse（Phase 2 可再放）
   └─ 按鈕：「👌 好的」      → 同上，留在倉庫
```

### 6.2 「分流防呆冷卻」流程

> **需求修訂 1。** 冷卻分鐘數取自 `config.CATEGORIES[type].cooldownMinutes`
> （藥局 240、其餘 30），**依類別分流**。

```
[收到一筆新增請求：category, itemName, source]
        │
        ▼
[cooldownMinutes = config.CATEGORIES[category].cooldownMinutes]   ← 依類別
        │
        ▼
[storage.getLastLogOfType(category)]  →  lastLog (含 time_stamp) 或 null
        │
        ▼
[lastLog == null ?]
   ├─ 是 ─▶ [無同類前例] → 直接進入寫入流程（§6.1 儲存步驟）
   │
   └─ 否
        │
        ▼
[now - lastLog.time_stamp < cooldownMinutes 分鐘 ?]
   │
   ├─ 否（已過冷卻期）→ 直接進入寫入流程
   │
   └─ 是（仍在冷卻期）──▶ ★ 依類別分流 ★
            │
            ├─═══ 通用視窗（5 類：water / vault / garden / social / wellness）═══
            │      標題：「等等，好像剛剛記過了！」
            │      內文（≥ 22px）：
            │        「您在 [HH:MM] 剛才記過 [lastLog.itemName] 囉！」
            │        「請問這是一筆【💊 不同的新藥物/新事件】，」
            │        「　　　還是【❌ 不小心按錯了】？」
            │
```
            │      ├─ 按鈕 A（≥56px）：「💊 不同的新藥物/新事件」
            │      │     └─▶ [寫入 logs，counted = true]
            │      │         [★ 計入當日進度 current_count + 1]
            │      │         [若當日額度已滿（granted=true）→ 只記錄，不發新建築]
            │      │         [該筆成為此類別新的「最近紀錄」，下次仍會觸發防呆]
            │      │
            │      ├─ 按鈕 B（≥56px）：「❌ 不小心按錯了」
            │      │     └─▶ [完全丟棄：不寫 logs、不動 progress、不動 presets]
            │      │
            │      └─ 背景點擊 / Esc / 關閉鈕
            │            └─▶ 一律等同按鈕 B（不儲存）
            │      ├─ 按鈕 B（≥56px）：「❌ 不小心按錯了」
            │      │     └─▶ [完全丟棄：不寫 logs、不動 progress、不動 presets]
            │      │
            │      └─ 背景點擊 / Esc / 關閉鈕
            │            └─▶ 一律等同按鈕 B（不儲存）
            │
            └─═══ 藥局專屬視窗（medicine，4 小時內）═══
                   標題：「等等，剛剛有記過藥喔！」
                   內文（≥ 22px）：
                     「您在 [HH:MM] 已經紀錄過 [lastLog.itemName] 囉！」
                     「請問這是：」
                     「　① 吃另一種藥（可從藥品清單選取或登記新藥）」
                     「　② 不小心按錯了」
                   │
                   ├─ 按鈕 ①（≥56px）：「💊 吃另一種藥」
                   │     └─▶ [開啟「藥品清單」視窗]
                   │            ├─ 進行中的藥品方案清單（presets，篩選後）
                   │            │    → 點一項 → [以該藥名寫入 logs，counted = false]
                   │            ├─ 「➕ 登記新藥」
                   │            │    → [開啟藥品方案設定（見 §6.8）] → 建立後
                   │            │      [以新藥名寫入 logs，counted = false]
                   │            └─ 「✕ 取消」→ 等同按鈕 ②（不儲存）
                   │
                   ├─ 按鈕 ②（≥56px）：「❌ 不小心按錯了」
                   │     └─▶ [完全丟棄：不寫 logs、不動 progress、不動 presets]
                   │
                   └─ 背景點擊 / Esc / 關閉鈕
                         └─▶ 一律等同按鈕 ②（醫療安全優先，不儲存）

★ 兩種視窗的共同結果（都會寫入 logs，isDuplicateGuard = true）：
   · 該筆成為此類別新的「最近紀錄」，冷卻期內再按仍會被攔
   · 「避免洗建築」一律由 granted 旗標把關：同一大類**當天最多 1 棟建築**

★ 兩種視窗的差異（★ 刻意不同，別搞混）：
   · 一般類別「不同的新事件」→ counted = TRUE  → ★ 計入 current_count
     （使用者已主動確認「這是另一件事」，不該浪費這次機會；
       否則「喝水 3 次」的門檻實務上無法達成）
   · 藥局「吃另一種藥」　　→ counted = FALSE → 不計入 current_count
     （同一服藥時段，避免同一餐吞多種藥灌水）
```

**跨日邊界處理**：若 `lastLog` 是昨天 23:50 的紀錄、現在是今天 00:05，
`now - time_stamp = 15 分鐘 < 冷卻期` → **仍然彈防呆**（依真實經過時間判定，不看日期）。
但因 `dateKey` 已換日，今日的 `progressBuffer` 是新的 `current_count = 0`，
選「新的事件」會存入**今天**並從 0 開始重新累加。

**醫療安全優先**：當日藥局額度已用完（`granted == true`）時，
4 小時內的第二次藥局紀錄**仍然要彈窗**（使用者可能按錯藥名）；
但即使選 ①，**不會**再發第二棟藥局建築。


### 6.3 跨日重置流程

```
[App 啟動] 或 [visibilitychange 回到前景] 或 [每分鐘 tick]
        │
        ▼
[todayKey = localDateKey(new Date())]
        │
        ▼
[比對 profile.lastActiveDateKey]
        │
   ├─ 相同 → [不動作]
   │
   └─ 不同（跨日了）
        │
        ├─ 讀取今日的 progressBuffer 列（不存在則建立）
        │     current_count = 0, granted = false
        │     target = 設定值；藥局 = 動態計算（見 §6.8）
        ├─ ★ 檢查藥品療程是否結束 → 標記 courseEndedAt、移出活躍方案
        ├─ ★ 重算藥局 target（若 targetMode === 'auto'）
        ├─ 寫入 profile.lastActiveDateKey = todayKey
        ├─ 重新渲染 6 顆大按鈕 → 全部回到 (0/3)、(0/2)、(0/1)
        └─ 清理：刪除 30 天前的 progressBuffer（保留 logs 歷史）
```

> 硬性規則：**舊的 `current_count` 絕不累積到新的一天**（`AGENTS.md` §4）。

### 6.4 放置建築流程（Phase 2）

```
[獲得建築（warehouse 有待放置建築）]
        │
        ├─ 視窗按「🏙️ 立刻放置」
        │     └─▶ 進入【放置模式】
        │
        ▼
【放置模式】
   ├─ 棋盤所有「空地」加上 .is-placeable（呼吸光圈）
   ├─ 頂部橫幅：「請點選一個空格，放置【💧 水源(Lv.1)】」+ 「✕ 取消」
   ├─ 點擊空地 → 建築放下（落地動畫 + 音效）
   │     └─▶ 離開放置模式，warehouse 扣除 1
   ├─ 點擊已佔用的格子 → Toast「這裡已經有建築囉，請選一個空格！」
   │     └─▶ 留在放置模式
   └─ 按「✕ 取消」→ 建築留在 warehouse（不遺失）
        │
        ▼
[若 warehouse 仍有建築 → 城市標題列顯示「📦 倉庫 (n)」]
```

### 6.5 自動合併流程（Phase 2）

```
[點擊「🤝 自動合併」大按鈕]
        │
        ▼
[讀取棋盤全部建築 → 依 (type, level) 分組]
        │
        ▼
[存在可合併組合？]
   │   (某 type 的某 level ≥ 2 棟，且 level < 4)
   │
   ├─ 否 ─▶ [顯示「現在沒有可以合併的建築喔」] → 結束
   │
   └─ 是
        │
        ▼
[依規則挑選：取 level 由小到大；同 level 取 placedAt 最早的兩棟]
        │
        ├─ A = 較早放置的（放在 rowA/colA）
        └─ B = 較晚放置的（放在 rowB/colB）
        │
        ▼
[合併結果 = (type, level+1)，落在 B 的格子 (rowB/colB)]
        │
        ├─ 刪除 A（格子清空）
        ├─ B 升級為 level+1
        ├─ coins += mergeReward[level]（Lv.1→2:20、Lv.2→3:60、Lv.3→4:150）
        │
        ▼
[動畫：A 的位置飛向 B → B 放大彈跳 → 顯示「💧 水源(Lv.1) + 💧 水源(Lv.1) = 💧 水源(Lv.2)！」]
        │
        ▼
[音效 + 震動 + aria-live 播報]
        │
        ▼
[回到步驟「讀取棋盤全部建築」→ 鏈式合併（4 棟 Lv.1 → 2 棟 Lv.2 → 1 棟 Lv.3）]
        │
        ▼
[無可合併 → 顯示合併結果摘要：「本次合併了 3 次，獲得金幣 +100（20+20+60）」] → 結束
```

### 6.6 滿格（爆倉）處理流程（Phase 2）

```
[棋盤 25 格全滿]
        │
        ▼
[檢查是否還有可合併的組合]
        │
   ├─ 有 ─▶ [提示「城市太擠囉！先合併一下，就可以騰出空間囉」]
   │          └─ [自動合併按鈕變成醒目的主要按鈕]
   │
   └─ 無（且無任何 Lv.4 可合併）
        │
        ▼
[提示「城市太擠囉！」]
        │
        ▼
[使用者點擊任一建築 → 開啟建築選單]
        │
        ├─ 「🧹 拆除(不退費)」
        │     └─▶ [二次確認視窗：「確定要拆除【💧 水源(Lv.2)】嗎？拆除後無法復原，也不會退還金幣。」]
        │           ├─ 確定 → 該格清空、coins 不變
        │           └─ 取消 → 回到棋盤
        │
        └─ 「💰 退休（永久收藏）」
              └─▶ [僅 Lv.4 可選]
                    ├─ 確定 → 該格清空、coins += 500
                    │         建築寫入 collection（永久收藏，可查看）
                    └─ 取消 → 回到棋盤
```

> **設計決策**：「退休」僅對 **Lv.4** 開放（依需求原文「將 Lv.4 建築永久收藏」）。
> Lv.1～Lv.3 只提供「拆除」。若日後希望低等級也能退休，改 `js/config.js` 的
> `retireableLevels` 即可，不需改邏輯。

### 6.7 語音輸入流程（Phase 3 上半・已實作）

```
[使用者點擊「🎤 按一下，用說的記」（記事 Step 1 最上方槽位，主動顯示）]
        │
        ▼
[瀏覽器支援 SpeechRecognition / webkitSpeechRecognition ?]
   ├─ 否 → [槽位顯示柔和提示「此瀏覽器不支援語音，請直接點選下方分類」]
   │        （★ 不隱藏、不報錯；6 大類按鈕與其他功能完全不受影響）→ 結束
   │
   └─ 是
        │
        ▼
[請求麥克風權限 → 使用者同意 ?]
   ├─ 否 → [大字提示「麥克風沒有開啟，請允許錄音，或直接點下方分類。」] → 結束
   └─ 是
        │
        ▼
[開始辨識：lang='zh-TW' → 大字狀態「🎤 正在聽您說話，請慢慢說…」+「⏹ 停止」]
        │
        ▼
[取得 transcript]
        │
        ▼
[★ 純前端確定性解析（Keyword + Regex，config.VOICE_RULES；無任何網路請求）]
   │   · 取「最長命中」；同長度依 priority（藥局優先）
   │   · friends 姓名命中 → 一律 social
   │   · 金庫抓「元／塊／台幣／$」；水源抓「cc／ml／毫升」
   │
   ├─ 命中 → [推斷 category + itemName + amount]
   │           ├─ 「我剛剛吃了降血壓藥」→ medicine，itemName 預填「血壓藥」
   │           ├─ 「我剛剛喝了300cc的水」→ water，itemName 預填「喝水」、amount 300
   │           ├─ 「我花了50元買菜」→ vault，itemName 預填「買菜」、amount 50
   │           ├─ 「我去公園散步」→ garden，itemName 預填「散步」
   │           ├─ 「我剛剛跟隔壁王阿姨聊天」→ social，itemName 預填「隔壁王阿姨」
   │           └─ 「我洗完澡了」→ wellness，itemName 預填「洗澡」
   │
   └─ 未命中 → [卡片顯示原文，請使用者自己點類別]（不亂猜）
        │
        ▼
[★ 大字體確認卡片：原文 + 6 大類按鈕（可微調）+ 名稱（可改）+ 金額（選填）
 ＋「✅ 確認記下來」「🔁 再說一次」「✕ 取消」]
        │
        ▼
[使用者按「確認記下來」→ ui.js submitNote(type, itemName, 'voice')
  → §6.2 防呆（30 分／4 小時）→ §6.1 原子交易 → 進度緩衝]  ← ★ 語音不可繞過防呆
```

---

### 6.8 藥品方案設定流程（Phase 1）

> **需求修訂 2。** 藥品方案擴充於 `presets` 表（`dailyCount` / `courseDays` / `startDate`）。

```
[使用者點「💊 登記新藥」（在藥局記錄視窗或藥局專屬彈窗中）]
        │
        ▼
[開啟「登記新藥」視窗]
   ├─ 欄位 1：藥品名稱（文字輸入，預填「降血壓藥」等歷史常用名）
   ├─ 欄位 2：模板選擇（兩個大按鈕）
   │      ├─ 「📋 短期處方」 → 預設 dailyCount=3（三餐）、courseDays=3、startDate=今日
   │      │        └─ 開關「🌙 含睡前」→ 開啟後 dailyCount 變 4
   │      └─ 「♾️ 長期藥」   → courseDays=null（無期限）、dailyCount 自訂 1–4
   ├─ 欄位 3：每日次數（大按鈕 1 / 2 / 3 / 4）
   ├─ 欄位 4：療程天數（僅短期處方顯示；大按鈕 1…14 或「不設限」）
   └─ 按鈕：「💾 儲存」 / 「✕ 取消」
        │
        ▼
[storage.upsertPreset({ type:'medicine', itemName, normalizedName,
                        dailyCount, courseDays, startDate })]
        │
        ▼
[重新計算今日藥局 target]
   ├─ 取得所有「進行中藥品方案」
   │     進行中 = type==='medicine' && dailyCount != null
   │              && (courseDays == null || startDate + courseDays >= todayKey)
   ├─ target = max(dailyCount) ；若無進行中方案 → target = 2
   └─ 寫 progressBuffer[(todayKey,'medicine')].target
        │  （若 targetMode === 'manual' → 不覆蓋，保留使用者手動值）
        ▼
[重新渲染藥局大按鈕 → 顯示 (current_count / target)]
        │
        ▼
[療程到期檢查（App 啟動 / 跨日 / 每分鐘 tick）]
   ├─ 對每個短期方案：todayKey > startDate + courseDays ?
   │      ├─ 是 → 寫 courseEndedAt = Date.now()（★ 自動標記療程結束）
   │      │      └─ 從「進行中藥品方案」移除 → 不再計入 target
   │      │      └─ ★ 歷史紀錄（logs）與 presets 該列一律保留
   │      └─ 否 → 維持進行中
   └─ 若有方案因此結束 → 重新計算 target → 重新渲染
```

### 6.9 金幣里程碑解鎖流程（Phase 2）

> **需求修訂 3。** 金幣仍**只進不出**；里程碑只解鎖**裝飾性**內容，不發金幣。

```
[每次金幣收入事件後（記錄達標 / 合併 / 退休）]
        │
        ▼
[coins += gain、totalCoins += gain；寫 meta['profile']]
        │
        ▼
[讀 meta['milestones']（不存在則建立 { unlockedIds:[], notifiedIds:[] }）]
        │
        ▼
[依門檻升冪掃描 config.MILESTONES]
        │
        ├─ for each m:
        │     ├─ totalCoins >= m.at ?
        │     │     ├─ 是 → 若 m.id 不在 unlockedIds
        │     │     │        ├─ unlockedIds.push(m.id)     ← 解鎖
        │     │     │        ├─ notifiedIds.push(m.id)     ← 標記待提示
        │     │     │        └─ [後續] 檢查 m.kind
        │     │     │             ├─ 'theme' → 解鎖新島嶼背景主題
        │     │     │             └─ 'title' → 解鎖城市稱號
        │     │     └─ 否 → break（門檻升冪，後面的也不會到）
        │
        ▼
[寫回 meta['milestones']]
        │
        ▼
[有 newly notifiedIds ?]
   ├─ 是 → [顯示解鎖慶祝視窗／Toast：🎉 解鎖「晨曦島」！]
   │        └─ notifiedIds 清空（已提示過的不再提示）★ 冪等
   └─ 否 → 不動作
```

### 6.10 今日成果明信片生成與分享流程（Phase 3）

> **需求修訂 4。** 一律用**原生 `<canvas>`** 手動繪製，**嚴禁**引入 html2canvas 等第三方截圖庫。

```
[使用者點「🖼️ 今日明信片」]
        │
        ▼
[讀取今日資料]
   ├─ 今日 logs（dateKey == todayKey）
   ├─ 今日新增的建築（warehouse 中今日取得者）
   └─ 今日進度摘要（6 類別的 current_count / target）
        │
        ▼
[js/postcard.js：建立 <canvas> 1080×1350（4:5）]
   ├─ 繪製背景（依目前啟用的島嶼主題／里程碑主題色）
   ├─ 繪製標題：「銀髮生活城市 · 今日成果」
   ├─ 繪製日期（中文格式，如「2026 年 11 月 26 日 星期四」）
   ├─ 繪製今日新增建築（用 Emoji 或已載入的 PNG；圖未就緒就用 Emoji）
   ├─ 繪製今日事項清單（每類別一行：Emoji + 類別 + 次數 + 項目名稱）
   ├─ 繪製鼓勵話語（「今天也好好照顧自己喔！」）
   └─ 繪製金幣數與步數等小統計
        │
        ▼
[canvas.toBlob('image/png') → File]
        │
        ▼
[navigator.share 可用？]
   │
   ├─ 是（且 navigator.canShare({ files:[file] }) 為 true）
   │     └─▶ [await navigator.share({ files:[file], title:'我的今日明信片',
   │                                    text:'今天也好好照顧自己！' })]
   │           └─ 成功 → 顯示「已分享！」
   │           └─ 使用者取消 → 不報錯，顯示「沒分享也沒關係喔」
   │
   └─ 否 → [降級：a = 下載 PNG]
         ├─ 建立 <a download="silver-city-2026-11-26.png"> + URL.createObjectURL
         ├─ 點擊觸發下載
         └─ 顯示大字說明：「已幫您存下明信片圖片喔！」
```

> **降級策略總表**

| 能力 | 支援 | 不支援時 |
|---|---|---|
| `navigator.share` + `navigator.canShare({files})` | 走系統分享面板 | 自動降級為下載 PNG，並顯示說明 |
| `canvas.toBlob` | 產生 PNG | 降級為 `canvas.toDataURL('image/png')` 再下載 |
| `navigator.vibrate` | 震動回饋 | 略過（不影響功能） |


### 6.11 主題館購買流程（Phase 2）

> **架構修訂 1：雙軌金幣。** 購買只扣 `coins`，`totalCoins` 不動。

```
[使用者點「🎨 主題館」]
        │
        ▼
[開啟主題館視窗]
   ├─ 列出所有主題（config.THEMES）
   │    ├─ 已解鎖 → 顯示「✅ 使用中」或「🔄 切換」
   │    └─ 未解鎖 → 顯示預覽圖 + 「💰 150 金幣」+「🛒 購買」
   ├─ 預覽：顯示該主題的代表建築（放大圖）與在地化名稱
   └─ 顯示目前金幣：🪙 {coins}（可花費）
        │
        ├─── 選「切換」──▶ [寫 meta['activeTheme'] = id]
        │                   └─▶ [重繪棋盤 / 倉庫 / 收藏圖鑑 / 詳情視窗]
        │                        ★ 不重整頁面
        │
        └─── 選「購買」──▶ ★ 大字體防誤觸確認視窗 ★
                           │
                           ├─ 標題：「確定要購買【溫馨小鎮】嗎？」
                           ├─ 內文（≥ 22px）：
                           │     「這會花掉 {cost} 金幣。"
                           │     「買了之後就會永久擁有了，隨時可以切換回來。」
                           │     「目前金幣：🪙 {coins} → 購買後：🪙 {coins - cost}」
                           │
                           ├─ 按鈕 A（≥56px）：「✅ 確定購買」
                           │     └─▶ [單一交易]
                           │          ├─ 檢查 coins >= cost（不足 → 提示並中止）
                           │          ├─ coins -= cost        ← ★ totalCoins 不動
                           │          ├─ unlockedThemes.push(themeId)
                           │          └─ 寫 meta
                           │     └─▶ [成功提示] → [自動切換成新主題]
                           │
                           ├─ 按鈕 B（≥56px）：「❌ 不用了」
                           │     └─▶ [關閉視窗，什麼都沒變]
                           │
                           └─ 背景點擊 / Esc → 等同按鈕 B
```

### 6.12 主題切換的即時反映（Phase 2）

```
[meta['activeTheme'] 改變]
        │
        ▼
[renderAll()]
   ├─ 棋盤：每格的 <img src> 換成新主題路徑（getBuildingImagePath）
   │        每格的 aria-label 換成新主題名稱（getBuildingName）
   ├─ 棋盤底色：套用 theme.boardPalette 的 CSS 變數覆寫
   │        （--board-bg / --board-cell / --board-cell-alt / --board-line）
   ├─ 待放置倉庫：換圖 + 換名
   ├─ 收藏圖鑑：換圖 + 換名
   └─ 放大詳情視窗（若開著）：換圖 + 換名
        │
        ▼
★ 全部就地更新（innerHTML / src / CSS 變數），不重新載入頁面
```

### 6.13 建築放大詳情與管理（Phase 2）

```
[使用者點擊棋盤上的建築]
        │
        ▼
[開啟建築詳情視窗]
   ├─ 上方：放大建築圖（200px～240px，透明背景 PNG）
   │        ★ 發揮 512px 原始畫質優勢，讓長者看清細節
   ├─ 建築名稱：getBuildingName(activeTheme, type, level)
   │        （例：紅磚醫藥亭）
   ├─ 等級標示：Lv.N（對應類別：💊 藥局）
   └─ 管理選單（依等級不同）：
        ├─ Lv.1～Lv.3：
        │    └─ 「🧹 拆除(不退費)」
        │         └─▶ [二次確認視窗]
        │              ├─ 確定 → 刪除該格（coins 不變）
        │              └─ 取消 → 回到詳情視窗
        │
        └─ Lv.4：
             ├─ 「💰 退休（永久收藏）」
             │    └─▶ [二次確認視窗：「確定要退休嗎？會得到 500 金幣，"
             │                    「這棟建築會永久收藏起來喔。」]
             │         └─▶ [刪除該格 + 寫 collection + coins += 500]
             └─ 「🧹 拆除(不退費)」
```

### 6.14 朋友 NPC 漫步與互動（Phase 2）

```
[App 啟動 / 回到前景]
        │
        ▼
[讀 friends store → 已解鎖的朋友]
        │
        ▼
[每個朋友在畫面上「漫步」]
   ├─ 用 CSS animation 做橫向移動（非同步、各自不同速度）
   ├─ 走完一圈後隨機決定是否停下來「喘口氣」
   └─ ★ 漫步動畫不得遮住任何可點擊的按鈕（pointer-events 設計）
        │
        ▼
[使用者點擊朋友]
   ├─ 跳出對話框（greetings 輪替）
   ├─ 互動計數 interactCount += 1
   ├─ ★ 累計 `social` 紀錄筆數 → 解鎖下一位朋友
   └─ 對話框 3 秒後自動消失
```

### 6.15 記事兩步流程（Phase 2.5）

```
[點底部「＋ 記事」]
        │
        ▼
[Step 1：選類別]
   ├─ 上方：★ 語音槽位（Phase 3 上半已實作 → 「🎤 按一下，用說的記」大按鈕）
   └─ 6 大類大按鈕，每格顯示今日進度：
         「💧 喝水  (1/3)」  「💊 吃藥  (0/2)  ✓已完成」…
        │
        ▼
[Step 2：依類別差異化欄位]
   ├─ medicine：
   │    ├─ ★ 未滿 4 小時提示卡（now < nextSafeTs）
   │    │    「上次服藥為 [HH:MM]，距離滿 4 小時還差 [X] 分鐘（建議 [HH:MM] 再吃）」
   │    │    └─ 大按鈕「⏰ 延後 30 分鐘再提醒我」
   │    ├─ 進行中藥品大按鈕（一點即記錄）
   │    └─ 可折疊「新增／管理藥品方案」
   │         └─ 方案編輯：每日次數 1–4 / 療程天數 / ★ 服藥時間 <input type="time">
   │              └─ 「⏰ 加入手機行事曆提醒」→ 下載 .ics
   ├─ vault：
   │    ├─ 上：歷史常用項目快捷
   │    └─ 下：選填金額欄 ＋ 大顆快捷金額（+50 / +100 / +200 / +500 / 清除）
   │         └─ 不填金額也能直接送出
   ├─ social：朋友大按鈕 ＋ 互動方式（打電話／傳訊息／見面）
   └─ water / garden / wellness：當日進度 ＋ 歷史前 3 高頻快捷（一點即成）
        │
        ▼
[寫入 logs + progressBuffer]
   ├─ 達標 → 發放 Lv.1 建築 → ★ 彈窗「立即顯示」兩顆大按鈕：
   │    「🏗️ 馬上蓋在城市裡」（直接進入放置模式）／「先放倉庫」
   └─ 未達標 → 回到 Step 1（或關閉）
```

### 6.16 建築搬家／互換流程（Phase 2.5）

```
[點棋盤建築 → 220px 詳情視窗 → 點「📍 搬家」]
        │
        ▼
[關閉視窗 → 進入搬家模式]
   ├─ 原建築發光（.is-moving）
   ├─ 頂部橫幅：「請點選要搬到的位置（點另一棟可互換）／✕ 取消搬家」
   ├─ ★ 隱藏朋友 NPC 與建築頭頂提醒框（降躁）
        │
        ▼
[點棋盤格子]
   ├─ 空地 → moveOrSwapBuilding(from, to)
   │           └─ 單一交易：讀 from、刪 from、寫 to
   ├─ 另一棟建築 → moveOrSwapBuilding(from, to)
   │           └─ 單一交易：讀兩棟 → 互換 row/col → 各自寫回
   └─ 同一格 → 取消搬家
        │
        ▼
[離開搬家模式 → 恢復 NPC 與提醒框 → 重繪棋盤]
```

### 6.17 延後 30 分鐘雙軌流程（Phase 2.5）

```
[點「⏰ 延後 30 分鐘再提醒我」]
        │
        ▼
[同時做兩件事]
   ├─ 軌 1：產出 medicine-snooze.ics
   │    ├─ 事件時間 = now + 30 分鐘（單次、不重複，無 RRULE）
   │    ├─ 附準點 VALARM（TRIGGER:-PT0M）
   │    └─ Blob + createObjectURL → 下載（交給原生行事曆）
   │
   └─ 軌 2：寫入 meta['medicineSnooze']
        │      ├─ snoozeUntil = now + 30 分鐘（epoch ms）
        │      └─ message = 提示字
        │
        ▼
[吃藥卡片顯示「⏰ 已設定 [HH:MM] 補提醒」]
        │
        ▼
[App 在前景：每分鐘 tick 檢查 now >= snoozeUntil]
   ├─ 是 → 跳出大字體站內提醒視窗 + 播放 audio.js 提示音
   │        └─ 確認 / 完成服藥 → 清除 meta['medicineSnooze']
   └─ 否 → 繼續
```

## 7. 金幣經濟表（`js/config.js` 唯一來源）

| 事件 | 金幣 | 備註 |
|---|---|---|
| **購買主題** | **−（主題 `cost`）** | ★ 只扣 `coins`，`totalCoins` 不動 |
| **超額紀錄（當日該類別已達標）** | **0** | ★ 純任務產幣（Phase 2.5 修正）；提示「今日此項金幣已領滿」 |
| **藥局「吃另一種藥」（4 小時內）** | **0** | 同一服藥時段 → 0 進度、0 金幣 |
| 記錄一筆（未達標） | +3 | 基本回饋 |
| 記錄一筆（當日達標、發出建築） | +10 | 取代上面的 +3 |
| 合併 Lv.1 → Lv.2 | +20 | |
| 合併 Lv.2 → Lv.3 | +60 | |
| 合併 Lv.3 → Lv.4 | +150 | |
| 退休 Lv.4 | +500 | 同時永久收藏 |
| 拆除 | 0 | **不退費**（需求明定） |
| 每日首次完成任一大類 | +5 | 鼓勵連續紀錄 |

> 收入事件：`coins += gain`、`totalCoins += gain`。
> 購買主題：`coins -= cost`、**`totalCoins` 不變**。
> 里程碑判定基準：**`totalCoins`**（累計值，只增不減）→
> 長者花金幣買主題時，**稱號與成就絕不倒退**。
> 主題價格：`kinmen` = 0（免費預設解鎖）、`classic` = 150。

### 7.1 ★ 雙軌金幣與主題館（架構修訂 1）

> **金幣改為雙軌**：`coins`（可花費）／`totalCoins`（累計，只增不減）。
> 主題館只賣**永久主題外觀**，不賣消耗品。

| 欄位 | 意義 | 會不會減少 |
|---|---|---|
| `meta.profile.coins` | **可花費**金幣（主題館餘額） | ★ 會（購買主題時扣） |
| `meta.profile.totalCoins` | **歷史累計**金幣 | ★ **永遠不會** |

| 主題 | 售價 | 說明 |
|---|---|---|
| `kinmen`（金門風華） | **0** | 免費預設解鎖 |
| `classic`（溫馨小鎮） | **150** | 供實測購買與切換閉環 |

- 購買主題：只扣 `coins`；**`totalCoins` 完全不動**。
- 購買流程必須跳**大字體防誤觸確認視窗**，並在**同一個交易**裡完成
  「扣 `coins` ＋ 主題 id 寫入 `meta['unlockedThemes']`」（失敗整筆回滾）。
- 解鎖後可在主題館隨時切換，**不重整頁面**即反映到棋盤／倉庫／收藏圖鑑／詳情視窗。

### 7.2 ★ 金幣里程碑（依 `totalCoins`）

| `id` | 門檻（累計 `totalCoins`） | 類型 | 解鎖內容 |
|---|---|---|---|
| `island_dawn` | **200** | 稱號 | 城市稱號「銀髮城市市長（初試啼聲）」 |
| `island_sunset` | **600** | 稱號 | 城市稱號「金門生活達人」 |
| `title_silver_hair` | **1500** | 稱號 | 城市稱號「銀髮城市市長」 |

- 判定依據是**累計金幣 `totalCoins`**（只增不減），不是目前餘額 `coins`。
- 解鎖**不發放金幣**（只解鎖稱號等裝飾性內容）。
- 解鎖狀態存於 `meta['milestones']`，判定**冪等**（不重複解鎖、不重複提示）。
- 流程圖見 §6.9。

---

## 8. 里程碑與風險

| # | 風險 | 影響 | 緩解 |
|---|---|---|---|
| R1 | 跨日／時區錯誤（UTC vs local） | 進度整天錯亂 | `js/date.js` 唯一實作；測試必查跨日、跨月、跨時區 |
| R2 | 防呆視窗太常出現，長者覺得煩 | 使用率下降 | 只針對「同大類冷卻期內」；跨大類不擋；「新的事件」永遠可選；藥局已放寬到 4 小時 |
| R3 | 語音辨識率低（長者口音） | 挫折 | 語音是**輔助**；辨識失敗有手動Fallback；不支援就隱藏 |
| R4 | 棋盤滿格後無路可走 | 停滯 | 合併提示優先；拆除／退休提供出路；Lv.4 退休給大量金幣 |
| R5 | 美術延遲 | 視覺不完整 | Emoji Fallback 三層機制保底；美術接入零程式碼改動 |
| R6 | IndexedDB 在無痕模式被清空 | 資料遺失 | 匯出／匯入備份；啟動時偵測無痕模式並提示 |
| R7 | 手機儲存空間不足 | 寫入失敗 | 寫入包 try/catch；提示使用者匯出備份；30 天清理策略 |
| R8 | 藥局 4 小時冷卻期間使用者誤以為沒記到 | 重複服藥 | 紀錄照常寫入 `logs`（`counted=false`），歷史頁看得到；冷卻期內再按會再問一次 |
| R9 | 藥品療程結束後使用者忘記停藥 | 依賴 App 提醒 | App **只記錄不建議**（不做醫療判斷）；療程結束僅移出活躍目標，歷史保留 |
| R10 | 里程碑門檻設定過高，長期無回饋 | 動機下滑 | 200 / 600 / 1500 三段式；里程碑不發金幣，僅解鎖稱號 |
| R11 | 花金幣買主題後成就倒退 | 長者覺得「白花了」 | 里程碑一律看 `totalCoins`（累計），購買只扣 `coins` |
| R12 | 主題包越加越多，App 變肥 | 首次載入變慢 | SW 只預快取 App Shell；主題 PNG 全部 lazy cache；不做商店以外的消耗品 |
| R13 | 棋盤塞滿後沒有下一步 | 停滯 | 合併提示優先；拆除／退休提供出路；Lv.4 退休 +500 金幣可再買主題 |

---

## 9. 進度追蹤

| Phase | 狀態 | 完成 | 備註 |
|---|---|---|---|
| Phase 1 | ✅ 已完成 | 2026-11-26 | 骨架 / storage / buffer / 分流防呆 / 快捷 / 藥品方案 / PWA |
| Phase 2 | ✅ 已完成 | 2026-11-26 | 棋盤 / 合併 / 雙軌金幣 / 主題包 / 里程碑 / 放大詳情 / 朋友 / 收藏 |
| Phase 2.5（美術） | ✅ 已到位 | 2026-11-26 | kinmen + classic 兩套主題各 24 張 PNG |
| Phase 2.5（UX 極簡化） | ✅ 已完成 | 2026-11-29 | 首頁極簡 / 記事兩步 / 搬家互換 / 雙層提醒 / 超額不產幣 / 服藥排程與延後提醒 |
| Phase 3（語音＋時間軸） | 🟡 進行中 | 2026-11-29 | 語音快速記事（js/voice.js）＋ 生活紀錄時間軸；備份還原 / 今日明信片待做 |

### Phase 1 完成紀錄

- **靜態機械驗收**：`node tools/verify.mjs` → 82 項全綠（V1～V15 + 模組/DOM 契約 + 時區正確性）
- **執行期驗收**：Chromium 實機 64 項全綠
- **跨文件一致性**：94 項全綠
- **已交付**：6 顆大按鈕 + 進度條 + 歷史快捷前 3 名 + 分流防呆（通用／藥局兩種視窗）
  + 藥品方案（短期／長期、療程自動結束、動態 target）+ 待放置倉庫 + WebAudio 音效
  + PWA（manifest / SW / 圖示 / 離線可用）+ `tools/verify.mjs`

### Phase 2 完成紀錄

- **靜態機械驗收**：`node tools/verify.mjs` → **127 項全綠**（新增 V16～V21）
- **執行期驗收**：Chromium 實機 **62 項全綠**（A23～A31）
- **跨文件一致性**：**128 項全綠**
- **已交付**：
  - 5×5 棋盤、點擊放置、放置模式、**可鏈式自動合併**（4 棟 Lv.1 → 1 棟 Lv.3）
  - 拆除（不退費、二次確認）／**Lv.4 退休**（+500 金幣 → 永久收藏）／收藏圖鑑
  - **建築放大詳情**（220px 圖 + 主題在地化名稱）
  - **主題包系統**：`THEMES` 註冊表、**雙軌金幣**、主題館購買（大字體防誤觸）、**即時切換不重整頁面**
  - 里程碑稱號（依 `totalCoins`）、朋友 NPC 漫步 + 點擊關心
- **架構修訂落實**：外觀與資料徹底解耦（`grid`/`warehouse`/`collection` 只存 `{type, level}`）、
  全站零根路徑斜線、SW 只預快取 App Shell（主題 PNG 全部 lazy cache）

### Phase 2.5 完成紀錄（UX 極簡化與規則修訂）

- **靜態機械驗收**：`node tools/verify.mjs` → **192 項全綠**（新增 V22～V33）
- **跨文件一致性**：**148 項全綠**
- **執行期驗收**：Chromium 實機 **179 項全綠**
  （Phase 1 55 項 + Phase 2 62 項 + Phase 2.5 62 項）
- **未新增任何 Object Store**（`DB_VERSION` 仍為 1、8 個 store 不變）
- **已交付**：
  - 首頁極簡化（頂列單排、城市為主角、底部固定三鍵拇指列 + safe-area）
  - 棋盤等級角標（高對比 `Lv.1`–`Lv.4`）
  - 「記事」兩步漸進式彈窗（Step 1 選類別 / Step 2 差異化欄位 / 語音預留槽位）
  - 零斷點蓋房導流（達標當下「馬上蓋」／「先放倉庫」）
  - 建築自由搬家（點選式、支援 Swap、單一原子交易 `moveOrSwapBuilding`）
  - 雙層輕量提醒（建築頭頂進度框 + 朋友 NPC 隨機氣泡）
  - **超額不產幣修正**（`granted` 後一律 0 金幣 + 溫和提示）
  - 服藥時間可自訂（原生 `<input type="time">`）、RFC 5545 `.ics` 行事曆提醒、
    未滿 4 小時智慧提示、「延後 30 分鐘再提醒」雙軌（ics + `meta['medicineSnooze']`）

> **Phase 2.5 執行期抓到、並已修正的真實 bug**
> 1. `el.medPickModal` 漏在 DOM 對照表外 → 藥局防呆視窗的 Esc 會拋錯、整個彈窗關不掉
>    → 已補進 `verify.mjs` **V33（DOM 對照表完整性）**
> 2. `&&` 與 `??` 混用未加括號 → `js/ui.js` 語法錯誤、整個 App 起不來
> 3. 放置模式沒加 `.is-placing` → 空地不會高亮、使用者不知道要點哪裡
> 4. 進度提醒框與等級角標位置重疊 → 兩個都看不清
> 5. 模式橫幅疊在棋盤上 → 蓋住最下面一排格子、點不到
> 6. 藥局 Step 2 沒有自訂名稱的保底 → 沒有進行中藥品時完全無法記錄

> **Phase 2 執行期抓到、並已修正的真實 bug**
> 1. `warehouse.placed` 用 boolean → `by_placed` 索引查不到資料（倉庫永遠是空的）
>    → 補進 `verify.mjs` V2「被索引的欄位沒有用 boolean 存值」
> 2. 拿到建築後沒重繪棋盤 → 倉庫按鈕一直是 disabled
> 3. 放置模式點到已佔用的格子 → 開了建築詳情而不是提示「請選空格」
> 4. `[hidden]` 被明確的 `display` 蓋掉 → 隱藏元素仍看得到（綠色橫幅、無退休按鈕）
> 5. 朋友按鈕整個在動 → 觸控熱區不穩定（長者點不到）→ 改成只有頭像在動
> 6. 購買主題後只改前端變數、沒寫入 `activeTheme` → 重整後主題跳回去（等於白花錢）
> 7. 390px 窄螢幕頂列塞不下 → 改成兩排

---

### Phase 3 上半完成紀錄（語音快速記事 ＋ 生活紀錄時間軸）

- **零建置機械驗收**：`node tools/verify.mjs` → **258 項全綠**（新增 **V37 語音快速記事**、**V38 生活紀錄時間軸**）
  - V37 內含 **Mock 語音解析**（8 句）逐句比對類別／名稱＋金額擷取＋無法判別時不亂猜
- **Chromium 實機驗收**：**50 項全綠**（Mock `SpeechRecognition` 注入 ＋ 真實 IndexedDB 流程）
  - 腳本：**根目錄** `tools/silver-city-e2e.mjs`（★ 刻意不放進 `silver-city/tools/`，
    避免本專案引入任何 npm 相依；借用 `home/node_modules` 的 playwright）
  - A49 語音按鈕主動顯示（59px）／A50 不支援語音 → 柔和提示、其餘功能正常
  - A51 大字體確認卡片（原文／類別／名稱／可微調）、確認前零寫入
  - A52 語音走防呆：喝水 30 分 → 防呆視窗；「按錯了」不寫入、「新的事件」寫入且 `current_count` 累加
    ；藥局 4 小時 → 專屬視窗（含「延後 30 分鐘再提醒」）
  - A53 語音金額：「我花了50元買菜」→ 金庫／買菜／50 元
  - A54 時間軸：分組、今日預設展開、時間／圖示／名稱／金額、頂部三項統計、點標題列可展開其他日期
  - A55 時間軸與 `logs` 一致；主控台 `console.error` = 0
- **未新增 Object Store**（`DB_VERSION` 仍為 1，8 個 store 不變）
- **已交付**
  - `js/voice.js`：語音收音 + 純前端 Keyword/Regex 解析 + 大字體確認卡片（零網路請求）
  - `config.VOICE_RULES` / `VOICE_NAME_MAP` / `VOICE_DEFAULT_NAMES`：語音規則表（唯一來源）
  - `☰ 選單 → 📖 生活紀錄`：時間軸頁（今日統計 + 依日期分組）
  - `sw.js` App Shell 納入 `./js/voice.js`（主題 PNG 仍為 lazy cache）

---

*文件版本：v1.2（Phase 3 上半：語音快速記事 ＋ 生活紀錄時間軸）*
