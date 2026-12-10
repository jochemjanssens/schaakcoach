/*
 * Service worker: maakt Schaakcoach offline bruikbaar.
 * Eigen bestanden: eerst het netwerk (zodat updates meteen binnenkomen), bij geen verbinding de cache.
 * Lettertypen van Google: eerst de cache.
 * Verhoog VERSION als de lijst met bestanden verandert.
 */
const VERSION = 'schaakcoach-v5';
const FILES = [
  './', 'index.html', 'app.html', 'favicon.svg', 'manifest.webmanifest',
  'css/style.css', 'css/landing.css',
  'js/config.js', 'js/sync.js', 'js/notation.js', 'js/chess.js', 'js/engine.js', 'js/coach.js', 'js/brain.js', 'js/roadmap.js', 'js/puzzles.js', 'js/app.js', 'js/landing.js',
  'img/icon.svg', 'img/icon-192.png', 'img/icon-512.png', 'img/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com' || url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;

  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    try {
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await c.match('app.html')) || Response.error();
      return Response.error();
    }
  })());
});
