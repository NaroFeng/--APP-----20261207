# 美術資產包《銀髮記帳與生活城市》

> 這是「主題包（Theme Pack）」的放置位置與規格說明。
> 每套主題 = 6 大類別 × 4 個等級 = **24 張**建築圖。
> 詳細的註冊表格式見 [`DATA_SCHEMA.md`](../../DATA_SCHEMA.md) §11。

---

## 1. 目錄結構

```
assets/buildings/
├── kinmen/                 主題：金門風華（免費預設解鎖，cost 0）
│   ├── medicine_lv1.png … medicine_lv4.png
│   ├── water_lv1.png    … water_lv4.png
│   ├── vault_lv1.png    … vault_lv4.png
│   ├── garden_lv1.png   … garden_lv4.png
│   ├── social_lv1.png   … social_lv4.png
│   └── wellness_lv1.png … wellness_lv4.png
└── classic/                主題：溫馨小鎮（150 金幣）
    └── （同上 24 張）
```

> ★ 檔名**嚴格**是 `{type}_lv{level}.png`，`level` 為 `1`～`4`（不補零）。

---

## 2. 技術規格

| 項目 | 規格 |
|---|---|
| 格式 | PNG、**透明背景**、去背 |
| 尺寸 | 512 × 512 px |
| 內容占比 | 畫布的 **≤ 80%**，四周留白 |
| 透視 | 等距（isometric）、底部對齊 |
| 色彩 | sRGB |

**為什麼要留白？** 建築會被放進 5×5 棋盤格並縮放顯示，滿版貼齊邊會讓不同尺寸的建築看起來大小不一。

---

## 3. 視覺風格要求

1. **同一棟建築的 4 級必須看得出成長感**：尺寸愈大愈華麗（Lv.1 小 → Lv.4 氣派）。
2. **同一類別的 4 級配色一致**，只改細節與規模，不要換色系。
3. **不同主題之間風格可不同**（金門＝紅磚古厝風、溫馨小鎮＝木屋田園風），
   但**同一主題內 6 類別必須統一**（同樣的描邊、陰影、透視角度）。
4. **高辨識度、低細碎度**：長者看的是手機螢幕，細節太多會糊成一片。
5. **不依賴顏色分辨**（配合 Emoji 佔位一起看；色彩障礙者也要能分辨）。
6. 建議加上**柔和的接地陰影**（橢圓、透明度 15–25%），建築才不會像浮在空中。

---

## 4. 新增一套主題的流程

1. 建立 `assets/buildings/{themeId}/` 資料夾，放入 24 張 PNG。
2. 在 [`js/config.js`](../../js/config.js) 的 `THEMES` 註冊表新增一筆：
   ```js
   newtheme: {
     id: 'newtheme',
     name: '主題中文名',
     description: '一句話介紹',
     assetDir: './assets/buildings/newtheme',   // ★ 相對路徑
     cost: 200,                                // 金幣售價（0 = 免費）
     boardPalette: { '--board-bg': '#…', '--board-cell': '#…', '--board-cell-alt': '#…', '--board-line': '#…' },
     buildingNames: { medicine: [...4個], water: [...], vault: [...], garden: [...], social: [...], wellness: [...] },
   }
   ```
3. 跑 `node tools/verify.mjs` → V17 會檢查 24 個檔案與 24 個名稱是否齊全。

**程式碼零修改**（`config.js` 是唯一來源，切換主題由 `js/theme.js` 即時處理）。

---

## 5. 美術未到位前怎麼辦？

**不用做任何事。** 系統已內建三層 Emoji Fallback（見 `PLAN.md` §5）：

| 層 | 行為 |
|---|---|
| L1 | PNG 載入成功 → 顯示美術 |
| L2 | PNG 載入失敗 → 自動退回對應等級的 **Emoji**（💧 🚰 ⛲ 🌊 …） |
| L3 | 連 Emoji 都拿不到 → 顯示文字徽章 |

---

## 6. PWA 快取邊界

> ★ 主題 PNG **一律按需 Lazy Cache**，**嚴禁**加入 `sw.js` 的 `CORE_ASSETS`。
> 理由：未來擴充多縣市／節慶主題時，預快取全部 PNG 會撐爆首次載入流量。

`sw.js` 已內建對應規則：

```js
const ASSET_PATTERN = /\/assets\/buildings\/[^/]+\/[^/]+\.png$/;
```

---

*對應檢查：`tools/verify.mjs` V17（主題包完整性）、V20（SW 不預快取主題 PNG）*
