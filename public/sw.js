const CACHE_NAME = 'voloradar-pwa-v3';
const APP_SHELL = [
  '/voloradar/',
  '/voloradar/index.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.searchParams.has('code')
  ) {
    return;
  }

  const shouldBypassHttpCache =
    event.request.mode === 'navigate' || url.pathname.endsWith('/env.js') || url.pathname.endsWith('/index.html');

  event.respondWith(
    fetch(event.request, shouldBypassHttpCache ? { cache: 'no-cache' } : undefined)
      .then((res) => {
        if (res.ok && url.pathname.startsWith('/voloradar/')) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
