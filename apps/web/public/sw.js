/* CarMarket service worker: offline shell, saved vehicles offline, web push. */
const VERSION = 'cm-v1';
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const MEDIA = `${VERSION}-media`;
const DATA = `${VERSION}-data`;
const PRECACHE = ['/offline', '/icon.svg', '/manifest.webmanifest'];
// API responses kept for offline use (saved vehicles, recently viewed, my enquiries).
const OFFLINE_API = [/^\/api\/v1\/me\/favourites/, /^\/api\/v1\/me\/recently-viewed/, /^\/api\/v1\/leads\/mine/, /^\/api\/v1\/auth\/me$/];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

async function networkFirst(req, cacheName, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req);
    if (hit) return hit;
    if (fallback) return (await caches.match(fallback)) || Response.error();
    return Response.error();
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (url.pathname.startsWith('/media/')) e.respondWith(cacheFirst(req, MEDIA));
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/media/')) {
    e.respondWith(cacheFirst(req, url.pathname.startsWith('/media/') ? MEDIA : SHELL));
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    if (OFFLINE_API.some((r) => r.test(url.pathname))) e.respondWith(networkFirst(req, DATA));
    return;
  }
  if (req.mode === 'navigate') {
    // Never cache admin or dealer pages.
    if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/dealer/')) return;
    e.respondWith(networkFirst(req, PAGES, '/offline'));
  }
});

self.addEventListener('push', (e) => {
  let data = { title: 'CarMarket', body: '', url: '/' };
  try {
    data = { ...data, ...e.data.json() };
  } catch {
    if (e.data) data.body = e.data.text();
  }
  e.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: '/icon.svg', badge: '/icon.svg', data: { url: data.url } }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((list) => {
      for (const c of list) if ('focus' in c) return c.navigate(url).then((w) => w && w.focus());
      return self.clients.openWindow(url);
    }),
  );
});
