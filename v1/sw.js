'use strict';

// Keep caches isolated from the personal site and other games on this host.
const root = self.registration.scope;
const prefix = 'danaiwa:' + root + ':';
const revision = self.location.search;
const cacheName = prefix + (revision || 'local-1');
const scripts = [
  'style.css', 'game.js', 'progress.js', 'shop.js', 'pwa.js',
  'assets/fruits/parts.js', 'assets/fruits/blur.js', 'leaderboard.min.js', 'sponsor.js'
];
const sprites = [
  '01-grape', '02-cherry', '03-orange', '04-lemon', '05-kiwi', '06-tomato',
  '07-peach', '08-pineapple', '09-coconut', '10-halfmelon', '11-watermelon'
];
const files = [
  './', 'manifest.webmanifest', 'assets/sponsor-qr.jpg', 'assets/fruits/01-grape.png',
  ...[32, 180, 192, 512].map(size => 'assets/icons/' + size + '.png'),
  ...scripts.map(file => file + revision),
  ...sprites.map(file => 'assets/fruits/' + file + '.webp')
].map(file => new URL(file, root).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== cacheName).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(root)) return;

  // A fresh document points to the next release's versioned assets and worker.
  // Never intercept submissions, leaderboard data or unrelated site content.
  if (request.mode === 'navigate') {
    const url = request.url.split('?')[0];
    if (url !== root && url !== root + 'index.html') return;
    event.respondWith(fetch(request, { cache: 'no-cache' }).catch(() => caches.match(root, { cacheName })));
  } else if (files.includes(request.url)) {
    event.respondWith(caches.match(request, { cacheName }).then(hit => hit || fetch(request)));
  }
});
