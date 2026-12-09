// v3: сбрасывает кэш, в котором накапливались файлы ТВ-версии со всех деплоев.
const CACHE_NAME = 'absolute-cinema-v3';
// ТВ-версия (/tv/) живёт отдельно: её не кэшируем и не подменяем index.html основного сайта.
const TV_SCOPE_URL = new URL('./tv/', self.location.href).href;
const APP_SHELL = ['./', './index.html', './manifest.json', './favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Skip cross-origin API & embed requests so live data and players are never stale
  if (url.origin !== self.location.origin) return;
  if (url.href.indexOf(TV_SCOPE_URL) === 0) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
  );
});
