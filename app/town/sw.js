/**
 * sw.js — Service Worker（離線快取）
 * ---------------------------------------------------------------------------
 * 策略：
 *   · 安裝時預先快取 App Shell（HTML / CSS / JS / manifest / icons）
 *   · 導覽請求：network-first（優先取線上最新，離線時退回快取）
 *   · 其他同源靜態資源：cache-first（快取優先，背景更新）
 *   · 舊版本快取在 activate 階段清除
 *
 * ★ 建築美術（assets/buildings/*.png）採「用到才快取」，
 *   避免初次安裝時下載 24 張圖；Emoji Fallback 保證未快取時也不會破圖。
 * ========================================================================= */

const CACHE_VERSION = 'silver-city-v24';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/city.css',
  './css/board-iso.css',
  './css/backgrounds.css',
  './css/embed.css',
  './js/main.js',
  './js/config.js',
  './js/date.js',
  './js/storage.js',
  './js/buffer.js',
  './js/main-app-bridge.js',
  './js/dedupe.js',
  './js/presets.js',
  './js/grid.js',
  './js/theme.js',
  './js/backgrounds.js',
  './js/friends.js',
  './js/milestones.js',
  './js/ics.js',
  './js/audio.js',
  './js/voice.js',
  './js/postcard.js',
  './js/backup.js',
  './js/onboarding.js',
  './js/extras.js',
  './js/ui.js',
  './js/board-iso.js',
  './assets/icons/favicon-32.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-1024.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/backgrounds/bg-paper.jpg',
];

/**
 * ★ 主題美術資產（assets/buildings/<theme>/*.png）：**按需 Lazy Cache**
 *   嚴禁加入 CORE_ASSETS —— 未來擴充多縣市／節慶主題時，
 *   預快取全部 PNG 會撐爆首次載入流量。
 */
const ASSET_PATTERN = /\/assets\/buildings\/[^/]+\/[^/]+\.png$/;

/**
 * ★ 城市場景背景（assets/backgrounds/*.jpg）：**按需 Lazy Cache**
 *   預設底圖 bg-paper.jpg 已在 CORE_ASSETS；其餘解鎖圖用到才下載。
 */
const BG_ASSET_PATTERN = /\/assets\/backgrounds\/[^/]+\.jpg$/;

/**
 * ★ 兄弟專案子路徑：**一律不攔截**（避免把別人的頁面存成自己的 App Shell，
 *   造成「點進去卻停留在首頁」）。
 */
const SIBLING_PATHS = ['/life-garden/', '/warm-home/', '/home/'];
function isSiblingPath(pathname) {
  return SIBLING_PATHS.some((p) => pathname.includes(p));
}

// 安裝：預先快取核心資源
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      // 逐個 add，避免單一 404 導致整個安裝失敗
      .then((cache) => Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

// 啟用：清除舊快取
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

// 攔截請求
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // 只處理 GET
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 跨域資源不攔截
  if (url.origin !== self.location.origin) return;

  // ★ 兄弟專案一律放行
  if (isSiblingPath(url.pathname)) return;

  // 導覽請求：network-first
  if (request.mode === 'navigate') {
    // ★ 只快取「本專案自己的頁面」當 App Shell
    const isOwnPage = url.pathname.startsWith(self.registration.scope);
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isOwnPage) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./'))),
    );
    return;
  }

  // 美術資產：cache-first（用到才下載，之後离线可用）
  if (ASSET_PATTERN.test(url.pathname) || BG_ASSET_PATTERN.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
    return;
  }

  // 其他同源資源：cache-first + 背景更新
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || network;
    }),
  );
});

// 讓頁面可以主動要求立即啟用新版本
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
