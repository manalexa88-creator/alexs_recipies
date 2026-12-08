/* Keeps the app (and its fonts) on the phone so it opens without internet.
   The recipes themselves are NOT cached here: app.js fetches them fresh on every
   open and keeps the last good copy in localStorage. */
const CACHE = 'alex-recipes-v3';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'csv.js',
  'config.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'fonts/amatic-sc-700-hebrew.woff2',
  'fonts/amatic-sc-700-latin.woff2',
  'fonts/playpen-sans-hebrew-var-hebrew.woff2',
  'fonts/playpen-sans-hebrew-var-latin.woff2',
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameOrigin && !isFont) return; // the recipe sheet goes straight to the network

  // Stale-while-revalidate: answer from the phone at once, refresh the copy in the background.
  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: sameOrigin }).then(function (hit) {
      const net = fetch(req).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(function () { return hit; });
      if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
      return net.then(function (res) { return res || (req.mode === 'navigate' ? cache.match('index.html') : res); });
    });
  }));
});
