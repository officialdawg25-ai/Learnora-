// Learnora service worker: makes the app shell load offline and on poor
// connections. It deliberately caches ONLY Learnora's own static files.
// Account data from Supabase is never cached here, so nothing personal is
// left on shared or borrowed devices.
const VERSION = 'learnora-shell-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/brand/learnora-mark.svg'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch API or third-party traffic
  if (req.mode === 'navigate') {
    // Network first so users always get the latest release; cached shell when offline.
    event.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put('/', copy)); return res; })
      .catch(() => caches.match('/')));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/brand/')) {
    // Hashed build assets never change: cache first.
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; })));
  }
});
