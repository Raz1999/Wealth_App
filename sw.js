/* MyWealth service worker — offline support.
   Same-origin files: network first (so updates arrive), cache as offline fallback.
   Cross-origin requests (market data proxies) are never cached here. */
const CACHE = 'mywealth-v5';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/styles.css', './css/fonts.css',
  './fonts/plex-hebrew-hebrew-400.woff2', './fonts/plex-hebrew-hebrew-500.woff2', './fonts/plex-hebrew-hebrew-600.woff2', './fonts/plex-hebrew-hebrew-700.woff2',
  './fonts/plex-hebrew-latin-400.woff2', './fonts/plex-hebrew-latin-500.woff2', './fonts/plex-hebrew-latin-600.woff2', './fonts/plex-hebrew-latin-700.woff2', './vendor/chart.umd.min.js',
  './js/app.js', './js/assets.js', './js/calculations.js', './js/charts.js', './js/demo.js', './js/i18n.js',
  './js/insights.js', './js/liabilities.js', './js/market.js', './js/reviews.js', './js/simulator.js', './js/storage.js', './js/utils.js',
  './templates/dashboard.js', './templates/liability.js', './templates/planning.js', './templates/product.js',
  './templates/settings.js', './templates/simulator.js', './templates/type-picker.js', './templates/ui.js', './templates/update.js',
  './data/securities.json', './data/catalog-auto.json', './icons/icon.svg', './icons/icon-192.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
