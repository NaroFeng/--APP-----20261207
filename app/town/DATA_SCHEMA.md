# DATA_SCHEMA.md — 銀髮生活城市 資料規格

> 對應規範：`AGENTS.md`（§4 資料與儲存規範）
> 對應計劃：`PLAN.md`（§6 流程圖）
> 實作位置：`js/storage.js`（**唯一**的 IndexedDB 存取層）
> **⚠️ 本檔與 `js/storage.js` 必須同步；改 schema 必同時改兩邊並提升 `DB_VERSION`。**

---

## 1. 資料庫總覽

| 項目 | 值 |
|---|---|
| DB 名稱 | `silver-city-db` |
| `DB_VERSION` | `1`（初版） |
| 技術 | IndexedDB（原生物 API，無任何套件） |
| 交易模式 | `readwrite` 為主；跨表更新一律用**單一交易**確保原子性 |
| 日期基準 | **裝置本地時間**，`dateKey` 格式 `YYYY-MM-DD`（local，非 UTC） |
| 時間基準 | `time_stamp` = `Date.now()`（毫秒 epoch，UTC 基準，用於算差值） |

> **為什麼一個用 local、一個用 UTC？**
> `time_stamp` 只用來算「差幾分鐘」，用 epoch 最精準。
> `dateKey` 只用來分組「哪一天」，用 epoch 會在台灣早上 8 點前算成前一天，所以必須用本地時間格式化。

### 1.1 Store 清單

| Store | 必填／核心 | 說明 | 階段 |
|---|---|---|---|
| `logs` | ★ 需求指定 | 每一筆生活紀錄 | Phase 1 |
| `grid` | ★ 需求指定 | 7×7 棋盤上的建築 | Phase 1 建表 / Phase 2 使用 |
| `presets` | ★ 需求指定 | 歷史快捷項目（計數） | Phase 1 |
| `progressBuffer` | ★ 需求指定 | 當日進度緩衝 | Phase 1 |
| `friends` | ★ 需求指定 | 朋友 NPC | Phase 1 建表 / Phase 2 使用 |
| `warehouse` | 擴充 | 待放置建築（避免建築遺失） | Phase 1 |
| `collection` | 擴充 | 已退休的 Lv.4 永久收藏 | Phase 2 |
| `meta` | 擴充 | 金幣、設定、schema 版本 | Phase 1 |

> 擴充的 3 個 store 是**為了滿足需求語意**而必須存在的（否則建築會遺失、金幣無處放、
> 「退休＝永久收藏」無處存），非選配。

---

## 2. `logs` — 生活紀錄

> **需求指定表。** 一筆生活紀錄 = 一列。**所有**紀錄都會進這張表（含未達標的）。

### 2.1 欄位

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `id` | number | ✔ | `autoIncrement` 主鍵 |
| `type` | string | ✔ | 大類別代碼：`'water'｜'medicine'｜'vault'｜'garden'｜'social'｜'wellness'` |
| `itemName` | string | ✔ | 使用者輸入的項目名（如「降血壓藥」「300cc」「菜錢 200」） |
| `normalizedName` | string | ✔ | `itemName` 的正規化版本（去空白、全形轉半形、trim），供 `presets` 統計用 |
| `amount` | number \| null | | 數量（cc、顆、元）。語音抽取或手動輸入時填，否則 `null` |
| `note` | string | | 備註（選填） |
| `time_stamp` | number | ✔ | **紀錄發生的時刻（ms epoch）** ★ 防呆判定的唯一依據 |
| `dateKey` | string | ✔ | 本地日期 `YYYY-MM-DD`，★ 當日進度分組依據 |
| `source` | string | ✔ | 來源：`'manual'｜'quick'｜'voice'` |
| `counted` | boolean | ✔ | ★ `true`＝此筆**有**計入當日進度；`false`＝有儲存但**不計入**（藥局「吃另一種藥」＝同一服藥時段） |
| `isDuplicateGuard` | boolean | ✔ | `true`＝這筆是經過防呆確認視窗確認後才存入的 |
| `createdAt` | number | ✔ | 寫入資料庫的時間（ms epoch），用於備份排序 |

### 2.2 索引

| 索引名 | keyPath | 用途 |
|---|---|---|
| `by_date` | `dateKey` | 查某天的所有紀錄（歷史頁） |
| `by_type` | `type` | 查某類別的紀錄 |
| `by_type_date` | `['type', 'dateKey']` | 查某類別某天的紀錄 |
| `by_time` | `time_stamp` | 依時間排序；**防呆取「同類最近一筆」用此索引 + `by_type_date` 交叉** |
| `by_type_time` | `['type', 'time_stamp']` | ★ **防呆專用**：反向游標 `openCursor(range, 'prev')` 直接拿到同類最新一筆 |

### 2.3 關鍵查詢（storage.js 提供的 API）

```js
// ★ 防呆核心：取「同大類」最近一筆已儲存紀錄
getLastLogOfType(type) → log | null
// 實作：index('by_type_time').openCursor(IDBKeyRange.bound([type, 0], [type, Infinity]), 'prev')
//       → 取第一筆；null 表示該類別從未記錄過

getLogsByDate(dateKey) → log[]
getLogsByType(type, limit) → log[]
```

### 2.4 範例資料

```jsonc
// 第 1 筆：正常計入進度
{
  "id": 1, "type": "water", "itemName": "300cc", "normalizedName": "300cc",
  "amount": 300, "note": "", "time_stamp": 1732000000000, "dateKey": "2026-11-20",
  "source": "quick", "counted": true, "isDuplicateGuard": false, "createdAt": 1732000000000
}

// 第 2 筆：藥局同一服藥時段的另一種藥 → 儲存但不計進度
{
  "id": 2, "type": "medicine", "itemName": "維他命", "normalizedName": "維他命",
  "amount": null, "note": "", "time_stamp": 1732001200000, "dateKey": "2026-11-20",
  "source": "manual", "counted": false, "isDuplicateGuard": true, "createdAt": 1732001200000
}
```

> ★ **`counted` 的兩種情況（刻意不同）**
>
> | 情況 | `counted` | 原因 |
> |---|---|---|
> | 一般類別的「不同的新藥物/新事件」 | **`true`** | 使用者已主動確認「這是另一件事」，應計入進度（否則「喝水 3 次」實務上無法達成） |
> | 藥局的「吃另一種藥」 | **`false`** | 同一服藥時段，避免同一餐吞多種藥造成進度灌水 |
>
> 「避免洗建築」一律由 `progressBuffer.granted` 把關（同一大類每天最多 1 棟），與 `counted` 無關。

---

## 3. `progressBuffer` — 當日進度緩衝

> **需求指定表。** 這張表就是需求裡的「0/3 喝水、0/2 吃藥」的來源。

### 3.1 鍵結構

| 項目 | 值 |
|---|---|
| 主鍵 | **複合鍵 `['dateKey', 'type']`**（一天一類別一列） |
| 為什麼不用單一主鍵 | 複合鍵讓「查今天的 6 類別」變成一次 `getAll(range)`，且天然保證一天一類別只有一列 |

### 3.2 欄位

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `dateKey` | string | ✔ | 主鍵 part 1。本地日期 `YYYY-MM-DD` |
| `type` | string | ✔ | 主鍵 part 2。大類別代碼 |
| `current_count` | number | ✔ | ★ **今日已累積次數**（用於顯示 `(2/3)`）。跨日**不累積** |
| `target` | number | ✔ | ★ **今日達標閾值**（用於顯示 `(2/3)` 的分母）。藥局為**動態計算**（見 §3.3） |
| `targetMode` | string | ✔ | ★ `'auto'`＝跟著藥品方案自動算；`'manual'`＝使用者手動微調後固定 |
| `granted` | boolean | ✔ | ★ 今日是否**已經發放過**該類別的建築（防止洗建築） |
| `updatedAt` | number | ✔ | 最後更新時間（ms epoch） |
| `grantedAt` | number \| null | | 發放建築的時間（ms epoch），未發放為 `null` |

### 3.3 ★ 達標閾值與冷卻時間表（`js/config.js` 的 `CATEGORIES`，此表為其鏡像）

| type | 大類 | Emoji | 預設 `target` | 防呆冷卻 | 發放建築 | 備註 |
|---|---|---|---|---|---|---|
| `water` | 水源 | 💧 | **3** | 30 分鐘 | 水源(Lv.1) | 需求明訂 3 次 |
| `medicine` | 藥局 | 💊 | **2**（動態） | **240 分鐘（4 小時）** | 藥局(Lv.1) | ★ 冷卻時間分流（見下） |
| `vault` | 金庫 | 💰 | 1 | 30 分鐘 | 金庫(Lv.1) | 記 1 次即得 |
| `garden` | 植物園 | 🌱 | 1 | 30 分鐘 | 植物園(Lv.1) | 記 1 次即得 |
| `social` | 茶館 | 🍵 | 1 | 30 分鐘 | 茶館(Lv.1) | 記 1 次即得 |
| `wellness` | 健康站 | 🏥 | 1 | 30 分鐘 | 健康站(Lv.1) | 記 1 次即得 |

> **★ 防呆冷卻分流（需求修訂 1）**
> `cooldownMinutes` 為**依類別設定**的參數（`js/config.js` 參數化），不是全域常數。
> - `medicine` = **240 分鐘（4 小時）**：避免長者同一餐吞多種藥時被連續攔截而感到被阻止；
>   但 4 小時內的第二次紀錄仍會出現**專屬藥局彈窗**（見 §3.4）。
> - 其餘 5 類 = **30 分鐘**。
> - 冷卻判定仍以 `logs.time_stamp` 為準，跨日也照算（依真實經過時間）。

> **★ 藥局 `target` 動態計算（需求修訂 2）**
> ```
> target = max(dailyCount) of 所有「進行中藥品方案」
> 若沒有任何進行中藥品方案 → target = 2（預設值，仍可手動微調）
> ```
> - 「進行中藥品方案」＝ `presets` 中 `type='medicine'` 且 `dailyCount != null`，
>   且（`courseDays == null`（長期藥，無期限）**或** `startDate + courseDays >= 今日`）。
> - `targetMode = 'auto'` 時，App 啟動 / 跨日 / 藥品方案異動時都會重新計算並寫回本列。
> - `targetMode = 'manual'` 時，使用者手動設定的值優先，`auto` 計算不再覆蓋（仍保留手動微調彈性）。

> **自訂閾值**：使用者手動調整後 `targetMode` 轉為 `'manual'`，值寫入當日那一列的 `target`；
> `current_count` 不受影響。若改小到 `current_count >= target`，
> 立即視為達標並發放建築（`granted` 仍為 `false` 時）。

### 3.4 ★ 藥局 4 小時防呆彈窗（專屬文案）

`medicine` 在 4 小時內再次紀錄時，彈窗文案與其他類別**不同**：

```
您在 [HH:MM] 已經紀錄過 [上次藥名] 囉！
請問這是：
  ① 吃另一種藥（可從藥品清單選取或登記新藥）
  ② 不小心按錯了
```

| 選項 | 行為 |
|---|---|
| ① 吃另一種藥 | 開啟**藥品清單**（來源：`presets` 中進行中的藥品方案）供選取，或「➕ 登記新藥」建立新的藥品方案。選定後**照常寫入 `logs`**（`counted = false`），但視為「同一服藥時段」→ **不額外累加 `current_count`**；當日藥局建築仍封頂 1 棟 |
| ② 不小心按錯了 | 完全丟棄，不寫入 `logs`、不動 `progressBuffer`、不動 `presets` |
| 背景點擊 / `Esc` | 一律等同 ②（醫療安全優先，不可預設為新增） |

> **醫療安全優先（需求修訂 1）**：即使當日藥局額度已用完（`granted == true`），
> 4 小時內的第二次藥局紀錄**仍然要彈窗**——使用者可能剛才按錯藥名。
> 但即使選 ①，**不會**再發第二棟藥局建築。

### 3.5 ★ 跨日重置規則

```
新的一天 = 新的 dateKey = 一列全新的 progressBuffer
  current_count = 0
  target        = 設定值（藥局 = 動態計算，見 §3.3；其餘 = config 預設）
  targetMode    = 'auto'（藥局）/ 'manual'（若使用者昨天手動調過則沿用其值）
  granted       = false
```

- **舊的 `current_count` 絕不累積到新的一天**（需求明訂）。
- 舊資料列**不刪除**（保留歷史），但 30 天後由清理程序移除。
- 跨日判定時機：App 啟動、`visibilitychange` 回到前景、每分鐘 tick。

### 3.6 索引

| 索引名 | keyPath | 用途 |
|---|---|---|
| `by_date` | `dateKey` | 取某天全部類別的進度 |
| `by_type_date` | `['type', 'dateKey']` | 取某類別某天的進度 |

### 3.7 範例資料

```jsonc
// 今天的水源：喝 2 杯，還差 1 杯
{ "dateKey": "2026-11-26", "type": "water", "current_count": 2, "target": 3,
  "targetMode": "auto", "granted": false, "updatedAt": 1732560000000, "grantedAt": null }

// 今天的藥局：target 由「進行中藥品方案」動態算出（最大 dailyCount = 3）
{ "dateKey": "2026-11-26", "type": "medicine", "current_count": 2, "target": 3,
  "targetMode": "auto", "granted": false, "updatedAt": 1732560100000, "grantedAt": null }

// 今天的藥局：使用者手動微調成 2 次 → targetMode 轉為 'manual'
{ "dateKey": "2026-11-26", "type": "medicine", "current_count": 2, "target": 2,
  "targetMode": "manual", "granted": true, "updatedAt": 1732560100000, "grantedAt": 1732560100000 }
```

---

## 4. `grid` — 7×7 城市棋盤

> **需求指定表。** 49 格，每格最多一棟建築。

### 4.1 鍵結構

| 項目 | 值 |
|---|---|
| 主鍵 | **複合鍵 `['row', 'col']`**（0 ≤ row, col ≤ 6；★ 2026-11-30 土地擴張為 7×7 = 49 格，`DB_VERSION` 不變，舊資料 `0..4` 直接合法讀取） |
| 為什麼用複合鍵 | 放置 = `put`（冪等，天然避免重複放置）；移除 = `delete([row,col])` |

### 4.2 欄位

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `row` | number | ✔ | 主鍵 part 1，0–6（由上到下） |
| `col` | number | ✔ | 主鍵 part 2，0–6（由左到右） |
| `type` | string | ✔ | 大類別代碼（決定建築外觀） |
| `level` | number | ✔ | **等級 1–4**（決定外觀） |
| `placedAt` | number | ✔ | 放置時間（ms epoch）。★ 合併時「取較早/較晚兩棟」的依據 |
| `mergedCount` | number | ✔ | 此建築經歷過幾次合併（0 = 原始 Lv.1） |
| `sourceLogId` | number \| null | | 產生此建築的那筆 `logs.id`（可追溯） |

> ★ **外觀與資料徹底解耦（架構修訂 2）**
> 本表**只**存 `{ type, level }` 與位置／時間等結構性欄位，
> **嚴禁**儲存圖片路徑、建築中文名稱、Emoji 或任何主題相關的欄位。
> 外觀一律由 `js/config.js` 的 `THEMES` 註冊表在執行時推導：
> `getBuildingImagePath(activeTheme, type, level)` 與 `getBuildingName(activeTheme, type, level)`。
> 切換主題時整座棋盤、倉庫、收藏圖鑑會即時反映新主題，**不需要重整頁面**。

### 4.3 索引

| 索引名 | keyPath | 用途 |
|---|---|---|
| `by_type_level` | `['type', 'level']` | ★ 合併演算法：「找同類同級的兩棟」 |
| `by_level` | `level` | 找所有 Lv.4（判斷能否合併／可退休） |
| `by_placed` | `placedAt` | 合併時排序（取最早兩棟） |

### 4.4 空地規則

- 空地 = **該 (row,col) 沒有資料列**（不放「空」字串的列，保持表小）。
- 查詢空地：`getAll()` 後過濾掉已有的 (row,col) 集合。

### 4.5 ★ 搬家與互換（`moveOrSwapBuilding`）

> **Phase 2.5。** 零拖曳、點選式搬家；支援**互換（Swap）**。

```js
// js/storage.js —— 單一原子交易
moveOrSwapBuilding(fromPos, toPos) → { ok: boolean, mode: 'move' | 'swap' }
// fromPos / toPos = { row, col }
```

| 情形 | 行為 |
|---|---|
| `toPos` 是空地 | **move**：刪除 `fromPos`、寫入 `toPos`（`type` / `level` 不變） |
| `toPos` 有建築 | **swap**：兩棟的 `row` / `col` 互換，各自寫回 |
| `fromPos` 與 `toPos` 相同 | 不動作（`ok: false`） |

- **不做收回倉庫**（搬家只在棋盤內發生）。
- 全程在**同一個交易**內完成，避免搬一半的狀態。
- 表格內仍只存 `{ type, level }` 等結構欄位（見 §4.2 的解耦規定）。

### 4.6 合併規則（對應 `PLAN.md` §6.5）

1. 候選：同一 `type`、同一 `level`、`level < 4`、數量 ≥ 2。
2. 取 `placedAt` **最早的兩棟** → A（早）、B（晚）。
3. 結果：刪除 A；B 原地升級為 `level + 1`，`mergedCount += 1`。
4. 金幣：`mergeReward[level]`（Lv.1→2:20、Lv.2→3:60、Lv.3→4:150）。
5. 鏈式：合併後重新掃描，直到沒有可合併為止（上限 32 輪防呆）。

### 4.7 拆除與退休

| 操作 | 適用等級 | 效果 | 金幣 |
|---|---|---|---|
| 🧹 拆除 | Lv.1–Lv.4 | 刪除該列，格子變空地 | **0（不退費）** |
| 💰 退休 | **僅 Lv.4** | 刪除該列 → 寫入 `collection` 永久收藏 | **+500** |

> 需求原文：「點擊任何建築可選擇『🧹 拆除(不退費)』或『💰 退休(將 Lv.4 建築永久收藏…)』」。
> 依「退休 = Lv.4 永久收藏」的定義，本規格將退休限定於 Lv.4；Lv.1–3 只提供拆除。
> 若要放寬，改 `js/config.js` 的 `retireableLevels: [4]` 即可，邏輯不用動。

### 4.8 範例資料

```jsonc
{ "row": 0, "col": 0, "type": "water", "level": 1, "placedAt": 1732560000000, "mergedCount": 0, "sourceLogId": 12 }
{ "row": 2, "col": 3, "type": "medicine", "level": 3, "placedAt": 1732570000000, "mergedCount": 2, "sourceLogId": 31 }
```

---

## 5. `presets` — 歷史快捷項目

> **需求指定表。** 記錄「使用者最常輸入什麼」，供每類別顯示**前 3 名**快捷項目。

### 5.1 鍵結構

| 項目 | 值 |
|---|---|
| 主鍵 | `id`（autoIncrement） |
| 唯一性 | 以 `(type, normalizedName)` 為邏輯唯一鍵（用 `by_type_name` 索引查詢後決定 `put` 還是 `add`） |

### 5.2 欄位

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `id` | number | ✔ | 主鍵 |
| `type` | string | ✔ | 大類別代碼 |
| `itemName` | string | ✔ | 顯示用名稱（使用者當初輸入的字串） |
| `normalizedName` | string | ✔ | 比對用正規化名（`itemName` 去空白、全形轉半形、trim） |
| `count` | number | ✔ | ★ 被記錄的次數（**排序依據**） |
| `lastUsedAt` | number | ✔ | 最後一次使用的時間（**同分時的排序依據**） |
| `createdAt` | number | ✔ | 首次建立時間 |
| `dailyCount` | number \| null | | ★ **每日次數 1–4**（僅 `type='medicine'` 的藥品方案有值；其他類別為 `null`） |
| `courseDays` | number \| null | | ★ **療程天數 1–14**（短期藥）；**長期慢性藥／保健品為 `null`**＝無期限 |
| `startDate` | string \| null | | ★ **療程起始日**（Local `YYYY-MM-DD`） |
| `courseEndedAt` | number \| null | | ★ 療程結束時間（ms epoch）。由系統在**首次偵測到逾期**時自動標記（見 §5.7） |
| `reminderTimes` | string[] | | ★ **預設服藥時間**（格式 `"HH:MM"`）。Phase 2.5 新增；**向下相容**：讀取時若為 `null`／缺少此欄位，依 `dailyCount` 自動帶入預設值（見 §5.8） |

> `dailyCount` / `courseDays` / `startDate` 三欄為**需求修訂 2** 新增，
> 擴充於既有 `presets` 表（不另建新表，保持簡潔）。
> 非藥局類別一律為 `null`，不影響原有「前 3 名快捷」行為。

### 5.3 索引

| 索引名 | keyPath | 用途 |
|---|---|---|
| `by_type_name` | `['type', 'normalizedName']` | ★ 判斷是否已存在（決定 `put` 或 `add`） |
| `by_type_count` | `['type', 'count']` | ★ 取前 3 名：反向游標 `openCursor(range, 'prev')` 取 3 筆 |
| `by_type_dailyCount` | `['type', 'dailyCount']` | ★ 取「進行中藥品方案」（`type='medicine'` 且 `dailyCount != null`） |

### 5.4 前 3 名查詢

```js
// 需求：「前 3 頻繁紀錄項目」
getTopPresets(type, n = 3) → preset[]
// 實作：index('by_type_count').openCursor(
//         IDBKeyRange.bound([type, 0], [type, Infinity]), 'prev')
//       → 依 count 由大到小；count 相同時以 lastUsedAt 由大到小補排序
```

> 排序細節：`by_type_count` 只排序 `count`。若兩筆 `count` 相同，
> 索引順序等同 `normalizedName`，不符合「最近用過的優先」的直覺。
> 因此實作時取 **前 5 筆候選**，再用 `lastUsedAt` 在記憶體中做次排序取 3 筆。

### 5.5 正規化規則

```
normalizeName(s) = s.trim()
  .replace(/[！-～]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))  // 全形→半形
  .replace(/\s+/g, '')                                                        // 去掉所有空白
  .toLowerCase()
```

> 「降血壓藥」與「降血壓 藥」視為同一項，避免快捷列被同義項目塞滿。

### 5.6 範例資料

```jsonc
// 長期慢性藥／保健品：每日 1 次、無期限
{ "id": 1, "type": "medicine", "itemName": "降血壓藥", "normalizedName": "降血壓藥",
  "count": 12, "lastUsedAt": 1732560000000, "createdAt": 1730000000000,
  "dailyCount": 1, "courseDays": null, "startDate": "2026-01-05", "courseEndedAt": null }

// 短期處方：感冒藥，三餐 + 含睡前 = 4 次/日，3 日份
{ "id": 3, "type": "medicine", "itemName": "感冒藥", "normalizedName": "感冒藥",
  "count": 4, "lastUsedAt": 1732560000000, "createdAt": 1732550000000,
  "dailyCount": 4, "courseDays": 3, "startDate": "2026-11-25", "courseEndedAt": null }

// 一般類別的快捷項目（無藥品方案欄位）
{ "id": 2, "type": "medicine", "itemName": "維他命", "normalizedName": "維他命",
  "count": 7, "lastUsedAt": 1732500000000, "createdAt": 1730000000000,
  "dailyCount": null, "courseDays": null, "startDate": null, "courseEndedAt": null }
```

### 5.7 ★ 藥品方案規則（需求修訂 2）

#### 5.7.1 兩種初始設定模板

| 模板 | 適用 | 預設值 | 結束條件 |
|---|---|---|---|
| **短期處方** | 感冒藥等治幾天的藥 | `dailyCount = 3`（三餐）、`courseDays = 3`、`startDate = 今日` | `startDate + courseDays` 到期 |
| 　└ 「含睡前」開關 | 開啟後 | `dailyCount = 4`（三餐 + 睡前） | 同上 |
| **長期藥** | 慢性病藥、保健品 | `dailyCount` 自訂 1–4、`courseDays = null`（無期限） | 無 |

> `dailyCount` 合法範圍 **1–4**；`courseDays` 合法範圍 **1–14**（`null` = 無期限）。

#### 5.7.2 「進行中藥品方案」判定

```js
// 回傳目前進行中的藥品方案（供藥局 target 動態計算與藥品清單使用）
isRegimenActive(preset, todayKey) → boolean
  = preset.type === 'medicine'
    && preset.dailyCount != null
    && (preset.courseDays == null              // 長期藥：永遠進行中
        || addDays(preset.startDate, preset.courseDays) >= todayKey)
```

#### 5.7.3 療程結束處理

```
today > startDate + courseDays
  │
  ├─ 首次偵測到 → 寫入 courseEndedAt = Date.now()（★「自動標記為療程結束」）
  ├─ 從「進行中藥品方案」清單移除 → 不再計入今日藥局 target
  └─ ★ 歷史紀錄（logs）與 presets 該列一律保留，只是不再是活躍目標
```

> 判斷使用**本地日期字串比較**（`YYYY-MM-DD` 字串可直接字典序比較），
> 不受時區偏移影響。

#### 5.7.4 藥局 target 動態計算

```
activeDailyCounts = 進行中藥品方案.map(p => p.dailyCount)
target = activeDailyCounts.length ? Math.max(...activeDailyCounts) : 2
```

- 沒有任何進行中藥品方案 → `target = 2`（需求修訂 2 指定的預設值）。
- 使用者仍可手動微調 → 寫入 `targetMode = 'manual'`，之後 `auto` 不再覆蓋。

### 5.8 ★ 預設服藥時間（`reminderTimes`）

> **Phase 2.5。** 服藥時間可自訂，但「每段間隔 ≥ 4 小時」是醫療安全預設。

#### 5.8.1 依 `dailyCount` 自動帶入的預設值

| `dailyCount` | 預設 `reminderTimes` | 間隔 |
|---|---|---|
| 1 | `['08:30']` | — |
| 2 | `['08:30', '18:30']` | 10 小時 |
| 3 | `['08:30', '12:30', '18:30']` | 4 / 6 小時 |
| 4（含睡前） | `['08:00', '12:00', '17:30', '21:30']` | 4 / 5.5 / 4 小時 |

#### 5.8.2 向下相容規則

```js
// 讀取時（缺值時自動補）
getReminderTimes(preset) → string[]
  = preset.reminderTimes?.length
      ? preset.reminderTimes
      : deriveReminderTimes(preset.dailyCount ?? 1)
```

- 舊的 preset 資料（沒有 `reminderTimes`）**不需要遷移**，讀取時即時補齊。
- 切換 `dailyCount` 時**增減**時段數量，但**保留已手動調整的前幾格**。

#### 5.8.3 4 小時安全間隔與延後提醒

- 安全下次服藥時間：`nextSafeTs = lastMedTs + 240 分鐘`（`lastMedTs` = 最新一筆 `medicine` 紀錄的 `time_stamp`）。
- 延後提醒狀態存在 `meta['medicineSnooze']`：

```jsonc
// meta['medicineSnooze']
{
  "snoozeUntil": 1795000000000,   // epoch ms
  "message": "記得吃藥喔 💊",       // 提示字
  "createdAt": 1794998200000
}
```

- 延後時**同時**：產出單次 `.ics` 補提醒檔 ＋ 寫入 `meta['medicineSnooze']`。

---

## 6. `friends` — 朋友 NPC

> **需求指定表。** 透過【茶館】類別的紀錄解鎖與互動。

### 6.1 鍵結構

| 項目 | 值 |
|---|---|
| 主鍵 | `id`（字串，NPC 固定 id，例如 `'friend_wang'`，見 `js/config.js`） |

### 6.2 欄位

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `id` | string | ✔ | NPC 唯一 id |
| `name` | string | ✔ | 顯示名稱（「隔壁王阿姨」） |
| `avatar` | string | ✔ | 頭像 Emoji（美術未到位前用 Emoji；有圖則換 `assets/friends/{id}.png`） |
| `color` | string | | 頭像底色（`js/config.js` 的 `FRIEND_COLORS`；使用者可自行挑選） |
| `custom` | number | | `0` = 系統預設、`1` = 使用者自行新增或修改。★ `1` 的朋友**不會**被 `seedFriends()` 覆蓋名稱／頭像／顏色 |
| `unlockAtSocialCount` | number | ✔ | ★ 需要累積幾筆茶館紀錄才解鎖（`0` = 一開始就有） |
| `unlocked` | number | ✔ | 目前是否已解鎖：`0` = 未解鎖、`1` = 已解鎖。★ **用數字不用 boolean**：IndexedDB 的 key 不能是 boolean（會丟 DataError） |
| `unlockedAt` | number \| null | | 解鎖時間（ms epoch） |
| `interactCount` | number | ✔ | 互動次數（點擊對話） |
| `lastInteractAt` | number \| null | | 最後互動時間（ms epoch） |
| `greetings` | string[] | ✔ | 對話台詞陣列（輪替使用） |

### 6.3 解鎖階梯（`js/config.js` 的 `FRIENDS`）

> 解鎖依據為 **累積（跨日累加）的 `social`（茶館）紀錄筆數**，不是「今日」。

| 解鎖條件（累積茶館紀錄） | NPC | 頭像 | 角色 |
|---|---|---|---|
| 0（永遠有） | 隔壁王阿姨 | 👵 | 招呼最熱情 |
| 3 | 老陳伯伯 | 👴 | 分享養生 |
| 6 | 陳媽媽 | 👩 | 熱心志工 |
| 10 | 社區李伯 | 🧓 | 象棋高手 |
| 15 | 志工小助手 | 🤝 | 提醒量血壓 |
| 20 | 社區幹事 | 🏛️ | 提供在地資訊 |

> 解鎖判定：**累積**（跨日累加）的茶館紀錄筆數，不是「今日」。
> 因此長者長期使用會慢慢解鎖朋友，形成回訪動機。

### 6.4 索引

| 索引名 | keyPath | 用途 |
|---|---|---|
| `by_unlocked` | `unlocked` | 取已解鎖的 NPC 列表（`getAll(1)`） |

### 6.5 範例資料

```jsonc
{ "id": "friend_wang", "name": "隔壁王阿姨", "avatar": "👵",
  "unlockAtSocialCount": 0, "unlocked": true, "unlockedAt": 1730000000000,
  "interactCount": 5, "lastInteractAt": 1732560000000,
  "greetings": ["今天有喝水嗎？", "天氣涼了，多穿一件喔！"] }
```

---

## 7. `warehouse` — 待放置建築（擴充表）

> 用途：**保證建築不會遺失**。使用者獲得建築後可能不想立刻放（例如棋盤滿了、
> 拿到建築時在忙），建築先存這裡，日後從「📦 倉庫 (n)」再取出放置。

### 7.1 欄位

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `id` | number | ✔ | autoIncrement 主鍵 |
| `type` | string | ✔ | 大類別代碼 |
| `level` | number | ✔ | 等級 1–4（發放時為 1） |
| `grantedAt` | number | ✔ | 獲得時間（ms epoch） |
| `sourceLogId` | number \| null | | 產生它的 `logs.id` |
| `placed` | number | ✔ | `0` = 還在倉庫；`1` = 已放進棋盤（保留列作紀錄）。★ **用數字不用 boolean**：IndexedDB 的 key 不能是 boolean（會丟 DataError） |

### 7.2 索引

| 索引名 | keyPath | 用途 |
|---|---|---|
| `by_placed` | `placed` | 取所有待放置建築（`getAll(0)`） |

---

## 8. `collection` — 已退休建築永久收藏（擴充表）

> 用途：對應需求「💰 退休（將 Lv.4 建築永久收藏，獲得大量金幣並清空該格）」。

### 8.1 欄位

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `id` | number | ✔ | autoIncrement 主鍵 |
| `type` | string | ✔ | 大類別代碼 |
| `level` | number | ✔ | 固定為 4（只有 Lv.4 可退休） |
| `retiredAt` | number | ✔ | 退休時間（ms epoch） |
| `coinReward` | number | ✔ | 獲得的金幣數（500） |
| `sourceLogId` | number \| null | | 追溯用 |

---

## 9. `meta` — 金幣與設定（擴充表）

### 9.1 欄位

| 欄位 | 型別 | 必填 | 說明 |
|---|---|---|---|
| `key` | string | ✔ | 主鍵 |
| `value` | any | ✔ | 依 `key` 而異 |

### 9.2 固定鍵

| `key` | value 結構 | 說明 |
|---|---|---|
| `'profile'` | `{ coins, totalCoins, cityName, lastActiveDateKey, installedAt, schemaVersion }` | ★ **雙軌金幣**（可花費 / 累計）、跨日判定基準；`cityName` = 城鎮自訂名稱（選填，上限 12 字，留空 = 預設「我的城市」） |
| `'settings'` | `{ soundOn, voiceOn, reduceMotion, showTutorial }` | 使用者偏好 |
| `'schema'` | `{ version, migratedAt }` | schema 版本 |
| `'milestones'` | `{ unlockedIds: string[], notifiedIds: string[] }` | ★ **金幣里程碑**解鎖紀錄（依 `totalCoins` 判定） |
| `'activeTheme'` | `string` | ★ 目前使用的主題 id（預設 `'kinmen'`） |
| `'unlockedThemes'` | `string[]` | ★ 已解鎖（已購買或免費）的主題 id（預設 `['kinmen']`） |
| `'medicineSnooze'` | `{ snoozeUntil: number, message: string, createdAt: number }` | ★ **延後 30 分鐘補提醒**狀態（Phase 2.5） |

> ★ **雙軌金幣（架構修訂 1）**
>
> | 欄位 | 意義 | 會不會減少 |
> |---|---|---|
> | `coins` | **可花費**金幣（主題館餘額） | ★ 會（購買主題時扣） |
> | `totalCoins` | **歷史累計**金幣（只增不減） | ★ **永遠不會** |
>
> **里程碑（城市稱號 200 / 600 / 1500）一律依 `totalCoins` 判定**，
> 確保長者花金幣買主題時，既有稱號與成就**絕不倒退**。

### 9.3 金幣規則（`js/config.js` 的 `COIN_RULES` 為唯一來源）

| 事件 | 金幣 |
|---|---|
| 記錄一筆（未達標） | +3 |
| 記錄一筆（當日達標、發出建築） | +10 |
| 每日首次完成任一大類 | +5 |
| 合併 Lv.1 → Lv.2 | +20 |
| 合併 Lv.2 → Lv.3 | +60 |
| 合併 Lv.3 → Lv.4 | +150 |
| 退休 Lv.4 | +500 |
| 拆除 | 0（不退費） |

> 收入事件：`coins += gain`、`totalCoins += gain`。
> 購買主題：`coins -= cost`、**`totalCoins` 不變**。
> 里程碑判定基準：**`totalCoins`**（累計值，只增不減）。

### 9.4 ★ 金幣里程碑解鎖（需求修訂 3）

> **累計金幣里程碑自動解鎖**：給長期使用一個明確的階段性獎勵。
> 判定基準是**累計值 `totalCoins`**（只增不減）→ 長者花金幣買主題時，稱號**不會倒退**。
> **排入 Phase 2 實作**。

#### 9.4.1 里程碑設定（`js/config.js` 的 `MILESTONES`）

| `id` | 門檻 `totalCoins` | `kind` | 解鎖內容 |
|---|---|---|---|
| `island_dawn` | **200** | `'theme'` | 新島嶼背景主題「晨曦島」 |
| `island_sunset` | **600** | `'theme'` | 新島嶼背景主題「黃昏島」 |
| `title_silver_hair` | **1500** | `'title'` | 城市稱號「銀髮城市市長」 |

> 門檻依**累計金幣 `totalCoins`**（只增不減）判定，不是目前餘額 `coins`。

#### 9.4.2 資料結構

```jsonc
// meta['milestones']
{
  "unlockedIds": ["island_dawn"],          // 已解鎖（使用者可在設定頁切換啟用的主題／稱號）
  "notifiedIds": ["island_dawn"]           // 已彈出過解鎖提示（避免重複提示）
}
```

#### 9.4.3 判定流程

```
每次金幣收入事件後
  │
  ├─ coins += gain
  ├─ totalCoins += gain
  ├─ for each milestone in MILESTONES (依門檻升冪):
  │     ├─ totalCoins >= milestone.at
  │     │     └─ 若 milestone.id 不在 unlockedIds
  │     │           ├─ unlockedIds.push(id)      ← 解鎖
  │     │           └─ notifiedIds.push(id)      ← 標記待提示
  │     └─ 否 → break
  │
  └─ 若 notifiedIds 有新項目 → 顯示解鎖提示（Toast / 慶祝視窗）
```

- 解鎖判定為**冪等**：已解鎖的 id 不會重複加入，也不重複提示。
- 里程碑**不會**改變 `coins` 或 `totalCoins`（里程碑本身不發金幣），只解鎖稱號等裝飾性內容。
- 主題與稱號的實際渲染屬於 **Phase 2**（城市視覺），Phase 1 僅建立資料結構與 `meta` 讀寫。
- 稱號顯示於頂列（例如「銀髮城市市長」）與城市標題。

---

## 10. ★ 建築目錄（6 類 × 4 級 = 24 棟）

> 這是美術資產包《銀髮記帳與生活城市》的對接清單。
> 路徑規則：`assets/buildings/{type}_lv{level}.png`
> `js/config.js` 的 `BUILDINGS` 是**唯一**來源；本表為其鏡像。

### 10.1 水源 Water（`type: 'water'`）— 💧 喝水

| 等級 | 建築名 | 顯示格式 | 美術路徑 | Emoji 佔位 |
|---|---|---|---|---|
| Lv.1 | 小水塔 | 水源(Lv.1) | `assets/buildings/water_lv1.png` | 💧 |
| Lv.2 | 水井 | 水源(Lv.2) | `assets/buildings/water_lv2.png` | 🚰 |
| Lv.3 | 噴泉 | 水源(Lv.3) | `assets/buildings/water_lv3.png` | ⛲ |
| Lv.4 | 自來水塔 | 水源(Lv.4) | `assets/buildings/water_lv4.png` | 🌊 |

### 10.2 藥局 Medicine（`type: 'medicine'`）— 💊 吃藥

| 等級 | 建築名 | 顯示格式 | 美術路徑 | Emoji 佔位 |
|---|---|---|---|---|
| Lv.1 | 小藥房 | 藥局(Lv.1) | `assets/buildings/medicine_lv1.png` | 💊 |
| Lv.2 | 藥師館 | 藥局(Lv.2) | `assets/buildings/medicine_lv2.png` | 💉 |
| Lv.3 | 社區醫館 | 藥局(Lv.3) | `assets/buildings/medicine_lv3.png` | 🏪 |
| Lv.4 | 生命藥典 | 藥局(Lv.4) | `assets/buildings/medicine_lv4.png` | ⚕️ |

### 10.3 金庫 Vault（`type: 'vault'`）— 💰 記帳／花費

| 等級 | 建築名 | 顯示格式 | 美術路徑 | Emoji 佔位 |
|---|---|---|---|---|
| Lv.1 | 小錢包 | 金庫(Lv.1) | `assets/buildings/vault_lv1.png` | 👛 |
| Lv.2 | 錢莊 | 金庫(Lv.2) | `assets/buildings/vault_lv2.png` | 🏦 |
| Lv.3 | 銀行 | 金庫(Lv.3) | `assets/buildings/vault_lv3.png` | 💎 |
| Lv.4 | 國庫 | 金庫(Lv.4) | `assets/buildings/vault_lv4.png` | 👑 |

### 10.4 植物園 Garden（`type: 'garden'`）— 🌱 運動／園藝

| 等級 | 建築名 | 顯示格式 | 美術路徑 | Emoji 佔位 |
|---|---|---|---|---|
| Lv.1 | 小苗圃 | 植物園(Lv.1) | `assets/buildings/garden_lv1.png` | 🌱 |
| Lv.2 | 花圃 | 植物園(Lv.2) | `assets/buildings/garden_lv2.png` | 🌷 |
| Lv.3 | 大植物園 | 植物園(Lv.3) | `assets/buildings/garden_lv3.png` | 🌳 |
| Lv.4 | 空中花園 | 植物園(Lv.4) | `assets/buildings/garden_lv4.png` | 🏵️ |

### 10.5 茶館 Social（`type: 'social'`）— 🍵 朋友關心

| 等級 | 建築名 | 顯示格式 | 美術路徑 | Emoji 佔位 |
|---|---|---|---|---|
| Lv.1 | 小茶攤 | 茶館(Lv.1) | `assets/buildings/social_lv1.png` | 🍵 |
| Lv.2 | 街角茶館 | 茶館(Lv.2) | `assets/buildings/social_lv2.png` | 🫖 |
| Lv.3 | 茶藝館 | 茶館(Lv.3) | `assets/buildings/social_lv3.png` | 🏮 |
| Lv.4 | 長者茶藝館 | 茶館(Lv.4) | `assets/buildings/social_lv4.png` | 🎋 |

### 10.6 健康站 Wellness（`type: 'wellness'`）— 🏥 清潔與自我照顧

| 等級 | 建築名 | 顯示格式 | 美術路徑 | Emoji 佔位 |
|---|---|---|---|---|
| Lv.1 | 保健室 | 健康站(Lv.1) | `assets/buildings/wellness_lv1.png` | 🧼 |
| Lv.2 | 溫泉浴室 | 健康站(Lv.2) | `assets/buildings/wellness_lv2.png` | 🚿 |
| Lv.3 | 社區診所 | 健康站(Lv.3) | `assets/buildings/wellness_lv3.png` | 🏥 |
| Lv.4 | 長者照護中心 | 健康站(Lv.4) | `assets/buildings/wellness_lv4.png` | 🫀 |

### 10.7 美術規格

- 格式：去背 PNG、**透明背景**、建議 512×512。
- 內容佔畫布 ≤ 80%，四周留白（棋盤格會縮放顯示，避免切邊）。
- 命名：**嚴格** `{type}_lv{level}.png`，全小寫。
- 24 張的**視覺風格必須一致**（同一棟建築的 4 級要能看出成長感：愈高等級愈大、愈華麗）。
- 未到位前一律使用 Emoji Fallback（`PLAN.md` §5），**程式碼零修改**。

---

## 11. ★ 主題包（`THEMES`）註冊表

> **架構修訂 2：外觀與資料徹底解耦。**
> `js/config.js` 的 `THEMES` 是**唯一**來源；資料庫只存 `{ type, level }`，
> 外觀一律在執行時查表推導。

### 11.1 每套主題的欄位

| 欄位 | 型別 | 說明 |
|---|---|---|
| `id` | string | 主題 id（`'kinmen'` / `'classic'`） |
| `name` | string | 主題中文名 |
| `description` | string | 一句話介紹 |
| `assetDir` | string | 圖檔目錄（**相對路徑**，如 `'./assets/buildings/kinmen'`） |
| `cost` | number | 解鎖價（金幣）；`0` = 免費預設解鎖 |
| `boardPalette` | object | 棋盤底色的 CSS 變數覆寫 |
| `buildingNames` | object | 6 類 × 4 級 = 24 個**在地化**中文名稱 |

### 11.2 兩套內建主題

| 主題 | 售價 | 圖檔路徑 |
|---|---|---|
| `kinmen`（金門風華） | **0** | `./assets/buildings/kinmen/{type}_lv{N}.png` |
| `classic`（溫馨小鎮） | **150** | `./assets/buildings/classic/{type}_lv{N}.png` |

### 11.3 在地化建築名稱

| 類別 | `kinmen`（金門風華） | `classic`（溫馨小鎮） |
|---|---|---|
| `medicine` | 紅磚醫藥亭 / 閩南百草藥舖 / 模範街拱廊藥局 / 燕尾紅磚大醫館 | 醫藥小站 / 溫馨草本藥舖 / 社區綠棚藥局 / 典雅醫藥館 |
| `water` | 花崗岩古井 / 海島石座水塔 / 翟山水道抽水站 / 風獅爺太湖水庫 | 鄉村石頭古井 / 木架藍頂水塔 / 藍瓦抽水小屋 / 瀑布景觀水庫 |
| `vault` | 紅磚豬公與酒甕 / 金門老街名產攤 / 模範街紅磚商行 / 砲台洋樓金庫 | 小豬記帳桌 / 條紋果菜攤 / 巷口雜貨超市 / 黃金圓柱金庫 |
| `garden` | 風獅爺小花圃 / 金黃高粱田園 / 紅磚玻璃溫室 / 高粱太武山公園 | 長椅小花圃 / 社區香草菜園 / 拱頂玻璃溫室 / 涼亭池塘植物園 |
| `social` | 榕樹下石桌茶座 / 紅磚六角茶亭 / 古厝埕頭茶館 / 莒光樓大茶樓 | 大樹下茶桌 / 青瓦六角涼亭 / 庭院木窗茶館 / 雙層合院大茶樓 |
| `wellness` | 紅磚愛心資訊站 / 村里花崗岩關懷屋 / 水頭洋樓養生坊 / 陳景蘭銀髮會館 | 愛心健康小架 / 綠頂關懷木屋 / 暖陽有機小舖 / 現代銀髮健康館 |

### 11.4 執行期查表函式（`js/config.js`）

```js
getTheme(themeId) → theme
getBuildingName(themeId, type, level) → string
getBuildingImagePath(themeId, type, level) → string   // `${assetDir}/${type}_lv${level}.png`
```

> ★ `grid` / `warehouse` / `collection` **只存 `{ type, level }`**。
> 切換主題時只要換 `meta['activeTheme']`，
> 棋盤、待放置倉庫、收藏圖鑑、放大詳情視窗就會**即時**反映新圖與新名稱，**不重整頁面**。

---

## 12. 匯出 / 匯入 JSON 格式

### 12.1 匯出檔案結構

```jsonc
{
  "format": "silver-hair-city",     // 必填：格式識別碼
  "schemaVersion": 1,                // 必填：對應 DB_VERSION
  "exportedAt": 1732560000000,       // 必填：匯出時間
  "app": { "name": "銀髮生活城市", "version": "0.2.0" },
  "counts": { "logs": 128, "grid": 9, "presets": 14, "progressBuffer": 12, "friends": 6,
              "warehouse": 1, "collection": 2, "meta": 6 },
  "stores": {
    "logs":            [ /* ... */ ],
    "grid":            [ /* ... */ ],
    "presets":         [ /* ... */ ],
    "progressBuffer":  [ /* ... */ ],
    "friends":         [ /* ... */ ],
    "warehouse":       [ /* ... */ ],
    "collection":      [ /* ... */ ],
    "meta":            [ /* ... */ ]
  }
}
```

### 12.2 匯入規則

| 規則 | 內容 |
|---|---|
| 格式檢查 | 必須有 `format === 'silver-hair-city'` 且有 `stores` 物件，否則拒絕 |
| 版本檢查 | `schemaVersion > DB_VERSION` → 拒絕（新版備份無法匯入到舊版） |
| 模式 | 使用者選擇「**取代**」或「**合併**」 |
| 取代 | 清空全部 store 後寫入（單一交易） |
| 合併 | 以各 store 的主鍵去重後寫入；`logs.id` 衝突時重新編號 |
| 預覽 | 匯入前顯示摘要：「將匯入 N 筆紀錄、N 棟建築、N 個快捷項目」 |
| 二次確認 | 取代模式必須明確提示「這會覆蓋目前手機上的所有資料」 |
| 匯入後 | 重新渲染全部畫面、重新檢查跨日狀態 |

### 12.3 匯出觸發

- 設定頁 →「💾 匯出備份檔」→ 產生 `silver-city-backup-{YYYY-MM-DD}.json` 並觸發下載。
- **純前端**：用 `Blob` + `URL.createObjectURL` + `<a download>`，不需要後端。

---

## 13. 索引總表（`onupgradeneeded` 需完整建立）

| Store | 主鍵 | 索引 |
|---|---|---|
| `logs` | `id` (autoIncrement) | `by_date`, `by_type`, `by_type_date`, `by_time`, `by_type_time` |
| `grid` | `['row','col']` | `by_type_level`, `by_level`, `by_placed` |
| `presets` | `id` (autoIncrement) | `by_type_name`, `by_type_count`, `by_type_dailyCount` |
| `progressBuffer` | `['dateKey','type']` | `by_date`, `by_type_date` |
| `friends` | `id` | `by_unlocked` |
| `warehouse` | `id` (autoIncrement) | `by_placed` |
| `collection` | `id` (autoIncrement) | — |
| `meta` | `key` | — |

> `tools/verify.mjs` 的 V6 會比對「本表宣告的索引」與「`js/storage.js` 實際建立的索引」是否一致。

---

## 14. 遷移策略（`migrate()`）

```
DB_VERSION = 1  →  初版，無需遷移
未來版本範例：
  v1 → v2：logs 新增 'amount' 欄位 → 既有列補 0 或 null
  v2 → v3：grid 從 'x/y' 改為 'row/col' → 逐列換算
```

規則：
1. `onupgradeneeded` 中依 `oldVersion` 逐版套用轉換。
2. 轉換必須**冪等**且**不丟失既有資料**。
3. 轉換失敗 → 保留原資料、不刪 store，`console.warn` 記錄，不讓 App 崩潰。
4. 每次改 schema：`DATA_SCHEMA.md`（本檔）＋ `js/storage.js` ＋ `DB_VERSION` **三者同步**。

---

## 15. 資料清理策略

| 資料 | 保留期限 | 理由 |
|---|---|---|
| `logs` | **永久** | 這是使用者的生活回憶，不可刪（使用者可自行刪除單筆） |
| `progressBuffer` | 30 天 | 只需要「今天」的進度；舊的只留作除錯 |
| `presets` | 永久 | 歷史快捷是長期資產 |
| `grid` | 永久 | 城市本体 |
| `warehouse` | 永久（直到放置） | 建築不能遺失 |
| `collection` | 永久 | 退休收藏是成就 |
| `friends` | 永久 | 長期關係 |

---

*文件版本：v1.0（Phase 1 規劃階段）*
*同步對象：`js/storage.js`（實作）、`js/config.js`（類別與建築常數）*
