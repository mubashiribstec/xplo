/*
 * Xplosale service worker.
 *
 * It caches only what is the same for every visitor and never changes under
 * its URL: Next's hashed build output (/_next/static), fonts, icons and a
 * plain offline page. It never stores HTML, RSC payloads or API responses —
 * the previous worker cached every page, including /me, /admin and /chat, and
 * served them to whoever used the device next, even after sign-out.
 *
 * Bump VERSION when this file changes; old caches are deleted on activate.
 */
const VERSION = 'v2';
const STATIC_CACHE = `xplosale-static-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const STATIC_PREFIXES = ['/_next/static/', '/fonts/', '/icons/'];
const MAX_STATIC_ENTRIES = 300;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload', credentials: 'omit' }))),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Every cache but the current static one goes, including the old
  // 'xplosale-v1' cache that held private pages.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_STATIC_ENTRIES;
  for (let i = 0; i < excess; i++) {
    if (!keys[i].url.endsWith(OFFLINE_URL)) await cache.delete(keys[i]);
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
    trim(cache).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Pages: always the network. Offline, a plain page that holds nothing
  // personal — never a stored copy of what somebody else saw.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match(OFFLINE_URL).then((r) => r ?? new Response('Offline', { status: 503 })),
      ),
    );
  }
  // Everything else (RSC payloads, API calls, images) goes straight to the
  // network with the browser's normal caching.
});
