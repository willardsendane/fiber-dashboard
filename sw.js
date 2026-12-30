// Opens the app with no signal: newest files when online, the last copy when not.
const CACHE = 'app-1', FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'style.css', ...['app', 'word', 'logic', 'content', 'sync', 'api', 'config', 'vendor/preact-htm'].map((f) => `js/${f}.js`)])));
});
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), mine = url.origin === location.origin;
  if (e.request.method !== 'GET' || !(mine || FONTS.includes(url.hostname)) || url.pathname.includes('manager')) return;
  const key = mine ? url.origin + url.pathname : e.request; // leaves the rep's link out of the cache
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), old = await cache.match(key);
    const fresh = fetch(e.request).then((r) => { if (r.ok) e.waitUntil(cache.put(key, r.clone())); return r; });
    if (!old) return fresh;
    if (!mine) { fresh.catch(() => {}); return old; }
    return Promise.race([fresh.catch(() => old), new Promise((done) => setTimeout(done, 3000, old))]);
  })());
});
