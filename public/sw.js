// Learnora service worker: makes the app shell load offline and on poor
// connections. It deliberately caches ONLY Learnora's own static files.
// Account data from Supabase is never cached here, so nothing personal is
// left on shared or borrowed devices.
const VERSION = 'learnora-shell-v3';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/brand/learnora-mark.svg'];

self.addEventListener('install', event => {
  // Also save the screens that work offline (listed at build time). If the
  // list cannot be fetched, the shell still installs.
  event.waitUntil(caches.open(VERSION).then(async cache => {
    await cache.addAll(SHELL);
    try {
      const res = await fetch('/offline-manifest.json', { cache: 'no-store' });
      if (res.ok) { const { files } = await res.json(); await cache.addAll(files.filter(f => f.startsWith('/assets/'))); }
    } catch (_) { /* offline screens are cached on first use instead */ }
  }).then(() => self.skipWaiting()));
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
    event.respondWith(caches.match(req, { ignoreVary: true }).then(hit => hit || fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; })));
  }
});
