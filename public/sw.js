/* PrintBazaar service worker: offline app shell, cached browsing, notifications. */
const VERSION = 'pb-v1';
const SHELL = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;
const API = `${VERSION}-api`;

const SHELL_FILES = [
  '/',
  '/index.html',
  '/css/app.css',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/js/app.js',
  '/js/lib.js',
  '/js/store.js',
  '/js/components.js',
  '/js/views/home.js',
  '/js/views/search.js',
  '/js/views/gig.js',
  '/js/views/printer.js',
  '/js/views/auth.js',
  '/js/views/inbox.js',
  '/js/views/orders.js',
  '/js/views/dashboard.js',
  '/js/views/gig-editor.js',
  '/js/views/settings.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'clear-api-cache') caches.delete(API);
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req);
    if (hit) return hit;
    return new Response(JSON.stringify({ error: 'You are offline and this page has not been saved yet.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req, { ignoreSearch: false });
  const net = fetch(req)
    .then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    })
    .catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache the live event stream or private attachments.
  if (url.pathname === '/api/events' || url.pathname.startsWith('/api/attachments/')) return;

  // Personal data (me, inbox, orders) is fresh-first; public catalogue too, with offline fallback.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(req, API));
    return;
  }
  // Single-page app navigations → cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/index.html')));
    return;
  }
  if (url.pathname.startsWith('/media/')) {
    event.respondWith(caches.match(req).then((hit) => hit || staleWhileRevalidate(req)));
    return;
  }
  // App code & styles: network-first so deploys show up immediately, cache when offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(RUNTIME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ('focus' in w) {
          w.navigate(target);
          return w.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
