// Works offline. On install it stores the whole app; after that, for each file it tries the
// network (to get the newest) and if it takes more than 3 s or there's no network, uses the copy.
const VERSION = '1.0.0'; // the same as js/version.js: changing it makes devices download the new app
const PREFIX = 'guitar-coach-';
const CACHE = PREFIX + VERSION;
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-maskable.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'css/app.css',
  ...['app', 'audio', 'chords', 'cleanup', 'config', 'i18n', 'icons', 'listen', 'packs', 'seed', 'sheet', 'store', 'strum', 'tabs', 'tempo', 'theme', 'ui', 'voice', 'welcome', 'sync', 'version', 'whisper-worker', 'youtube', 'lang/en'].map(f => `js/${f}.js`),
  ...['chords', 'ear', 'game', 'home', 'songs', 'tuner'].map(f => `js/views/${f}.js`),
];
self.addEventListener('install', e => {
  self.skipWaiting();
  // one by one: if a file is missing, the others are still stored
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => fetch(u, { cache: 'no-cache' }).then(r => r.ok && c.put(u, r))))));
});
// Only this app's old caches are deleted: other apps on the same site (like Habla) keep theirs.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  const scope = new URL('./', location.href).pathname;
  if (!url.pathname.startsWith(scope)) return; // another app on the same site
  const nav = req.mode === 'navigate';
  // the main page is stored without "?url=…" (sharing from YouTube), so the cache doesn't fill up
  const key = nav ? new URL('./', location.href).href : url.origin + url.pathname;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(req, { cache: 'no-cache' }).then(r => {
      if (r.ok) cache.put(key, r.clone()); // a server error never replaces the good copy
      return r;
    });
    const timeout = new Promise(res => setTimeout(res, 3000, null));
    const fromNet = await Promise.race([net.catch(() => null), timeout]);
    if (fromNet) return fromNet;
    const cached = await cache.match(key, { ignoreSearch: true });
    return cached || net; // no copy: wait for the network
  })());
});
