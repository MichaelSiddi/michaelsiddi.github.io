const prefix = 'tombola:' + self.registration.scope + ':';
const cacheName = prefix + 'workspace-version-10';
const shell = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './game.js',
  './ledger.js',
  './settlement.js',
  './room.js',
  './smorfia.js',
  './manifest.webmanifest',
  './vendor/peerjs-1.5.5.min.js',
  './assets/dm-sans.ttf',
  './assets/dm-serif.ttf',
  './assets/sacchetto.webp',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
];
self.addEventListener('install', (e) => e.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shell))));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith(prefix) && k !== cacheName) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(e.request.mode === 'navigate' ? './index.html' : e.request)) || fetch(e.request);
    })(),
  );
});
