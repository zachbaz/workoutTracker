// Network-first service worker: always try the live files, fall back to cache offline.
const CACHE = 'rebuild-v2';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'program.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    // 'no-cache' makes the browser revalidate with the server every time, so a new deploy shows up on the next open
    // instead of waiting out GitHub Pages' 10 minute HTTP cache.
    fetch(new Request(req, { cache: 'no-cache' })).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req).then((m) => m || caches.match('index.html')))
  );
});
