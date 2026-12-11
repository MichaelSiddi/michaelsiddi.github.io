const prefix = 'GestioneMedicinali.' + self.registration.scope + '.';
const cacheName = prefix + '1.2.0';
const shell = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/themes.css',
  './css/base.css',
  './css/components.css',
  './css/layout.css',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/gestionemedicinali.svg',
  './assets/icons/stock-shelf.svg',
  './assets/vendor/dejavu-sans.js',
  './assets/vendor/jspdf-4.2.1.umd.min.js',
  './js/app.js',
  './js/data/aifa-catalog.js',
  './js/data/medication-catalog.js',
  './js/data/database.js',
  './js/data/migrations.js',
  './js/data/repositories.js',
  './js/domain/calendar-engine.js',
  './js/domain/prescription-engine.js',
  './js/domain/schedule-engine.js',
  './js/domain/stock-engine.js',
  './js/router.js',
  './js/services/backup-service.js',
  './js/services/pdf-service.js',
  './js/services/share-service.js',
  './js/utils/dates.js',
  './js/utils/quantities.js',
  './js/utils/validation.js',
  './js/views/dashboard.js',
  './js/views/history.js',
  './js/views/medication-detail.js',
  './js/views/medications.js',
  './js/views/prescriptions.js',
  './js/views/settings.js',
  './js/views/ui.js',
];
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(shell.map((path) => new Request(path, { cache: 'reload' })))),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (
          (key.startsWith(prefix) && key !== cacheName) ||
          key === 'MedStock.' + self.registration.scope + '.1.0.0'
        )
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('message', (e) => {
  if (e.data === 'activate') self.skipWaiting();
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || fetch(req);
      return (await cache.match(req)) || fetch(req);
    })(),
  );
});
