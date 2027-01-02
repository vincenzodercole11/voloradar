// Rete prima di tutto (sempre rivalidata, così i moduli JS sono della stessa versione); cache solo offline.
const CACHE = 'ourtrip-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && /^(voloradar|ourtrip)-/.test(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.searchParams.has('code')) return;
  event.respondWith(
    fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE).then((c) => c.put(request.url, copy)));
        }
        return res;
      })
      .catch(async () => (await caches.match(request.url, { ignoreSearch: true })) || Response.error())
  );
});
