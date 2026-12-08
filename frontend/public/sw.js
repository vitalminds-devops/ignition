// Driver app service worker (ADR-0010). Caches the app shell and static assets only:
// never API responses or files. Registered as /sw.js?v={buildId}, so each deploy gets
// its own caches and the old ones are deleted when the new worker activates.
const VERSION = new URL(self.location.href).searchParams.get('v') ?? 'dev';
const STATIC_CACHE = `ignition-static-${VERSION}`;
// Keep the prefix in sync with PAGES_CACHE_PREFIX in src/features/pwa/service-worker.ts.
const PAGES_CACHE = `ignition-pages-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== PAGES_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const isDriverPage = (url) => url.pathname === '/m' || url.pathname.startsWith('/m/');
const isStaticAsset = (url) => url.pathname.startsWith('/_next/static/');

// The page sends the static files it loaded before this worker controlled it.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_URLS' || !Array.isArray(event.data.urls)) return;
  const urls = event.data.urls
    .map((href) => new URL(href, self.location.origin))
    .filter((url) => url.origin === self.location.origin && isStaticAsset(url));
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.all(
        urls.map((url) =>
          cache.match(url).then((hit) => hit ?? cache.add(url).catch(() => undefined)),
        ),
      ),
    ),
  );
});

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(STATIC_CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

async function navigate(request, url) {
  try {
    const response = await fetch(request);
    // Redirects (e.g. an expired session sent to /login) are never cached.
    if (isDriverPage(url) && response.ok && !response.redirected) {
      const cache = await caches.open(PAGES_CACHE);
      await cache.put(url.pathname, response.clone());
    }
    return response;
  } catch {
    const cached = isDriverPage(url) ? await caches.match(url.pathname) : undefined;
    return cached ?? (await caches.match(OFFLINE_URL)) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request, url));
    return;
  }
  if (isStaticAsset(url)) event.respondWith(cacheFirst(request));
});
