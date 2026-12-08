/* 樂活在地通 App — 離線優先 Service Worker（純快取） */
const CACHE_NAME = "lohas-app-v1";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/app.css",
  "./css/reminders.css",
  "./js/core.js",
  "./js/sync.js",
  "./js/app.js",
  "./js/reminders.js",
  "../data/seed.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: "reload" })))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.pathname.includes('/town/')) return;
  if (url.origin !== self.location.origin) return;

  // Network-First：優先取最新資源，失敗時回退快取（離線可用）。
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type !== "opaque") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match("./index.html"))
      )
  );
});
