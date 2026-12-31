const CACHE_NAME = 'naam-jaap-v26';
const ASSETS = [
  './',
  './index.html',
  './naam-jaap-counter-web.manifest.json',
  './assets/icons/om-icon.svg?v=2',
  './assets/icons/om-icon-180.png?v=2',
  './assets/icons/om-icon-192.png?v=2',
  './assets/icons/om-icon-512.png?v=2'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isHtml = req.headers.get('accept')?.includes('text/html');

  if (isSameOrigin && (isHtml || url.pathname === '/' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('naam-jaap-counter-web.manifest.json'))) {
    // Network-first for HTML/manifest so updates arrive quickly
    event.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // Cache-first for other static assets
  event.respondWith(
    caches.match(req).then(cached => cached || fetch(req))
  );
});
