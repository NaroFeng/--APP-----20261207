/**
 * main.js — 啟動流程
 * ---------------------------------------------------------------------------
 * 銀髮生活城市：純本地、離線優先、零建置。
 * 啟動順序：
 *   1. 開啟 IndexedDB（storage.js 內部處理升級）
 *   2. 請求持久化儲存權限
 *   3. 跨日重置 + 藥品療程到期檢查
 *   4. 渲染畫面、綁定事件
 *   5. 註冊 Service Worker（離線可用）
 * ========================================================================= */

import { init, renderAll } from './ui.js';
import { getDB, requestPersistence } from './storage.js';
import { initMainAppBridge, markTownReady } from './main-app-bridge.js';

/**
 * ★ 嵌入模式偵測：iframe 內（window.self !== window.top）或 URL 帶 ?embed=1
 *   → 加上 .is-embed → 啟用「可垂直捲動」的嵌入版面（見 css/embed.css）。
 *   獨立開啟時不會加上 → 維持長者友善的「主畫面零捲動」預設。
 */
function detectEmbedMode() {
  try {
    if (window.self !== window.top) return true;
    return new URLSearchParams(location.search).get('embed') === '1';
  } catch (_) {
    return false;
  }
}

async function boot() {
  try {
    await getDB();
  } catch (err) {
    console.error('[silver-city] 資料庫開啟失敗：', err);
    const bootText = document.getElementById('boot-text');
    if (bootText) {
      bootText.textContent = '資料庫開不起來，請重新整理看看。';
    }
    return;
  }

  // 請求持久化（避免瀏覽器空間不足時自動清除資料）
  requestPersistence().catch(() => {});

  // ★ 嵌入模式（iframe / ?embed=1）→ 套用嵌入版面
  try {
    document.documentElement.classList.toggle('is-embed', detectEmbedMode());
  } catch (_) { /* noop */ }

  // ★ 主 App 每日事件連動（讀同源本機儲存；失敗一律降級為 0）
  try {
    initMainAppBridge();
  } catch (err) {
    console.warn('[silver-city] 主 App 連動初始化失敗（不影響主流程）：', err);
  }

  try {
    await init();
  } catch (err) {
    console.error('[silver-city] 啟動失敗：', err);
    const bootText = document.getElementById('boot-text');
    if (bootText) bootText.textContent = '啟動時出了點問題，請重新整理。';
    return;
  }

  // ★ 小鎮畫面就緒 → 觸發第一次「主 App → 小鎮」自動增量同步
  //   （達標的新建築會留在待蓋背包，並跳高對比通知橫幅）
  try {
    await markTownReady();
  } catch (err) {
    console.warn('[silver-city] 主 App 自動同步失敗（不影響主流程）：', err);
  }

  // 回到前景時重新檢查跨日（ui.js 內也有 visibilitychange 處理，這裡是備援）
  window.addEventListener('focus', () => {
    renderAll().catch(() => {});
  });
}

/* -------------------------------------------------------------------------
   Service Worker（離線快取）
   ------------------------------------------------------------------------- */
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (!location.protocol.startsWith('http')) return;   // file:// 不能註冊
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[silver-city] Service Worker 註冊失敗：', err);
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

registerSW();
