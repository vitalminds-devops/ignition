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

const isDriverPage = (url) =>
  url.pathname === '/m' || url.pathname.startsWith('/m/');
const isStaticAsset = (url) => url.pathname.startsWith('/_next/static/');

async function cacheDriverPage(url, response) {
  // Redirects (e.g. an expired session sent to /login) are never cached.
  if (!isDriverPage(url) || !response.ok || response.redirected) return false;
  // Pages are stored without their query, so this one would open settings offline, too.
  if (url.searchParams.has('settings')) return false;
  // Next answers a redirect inside a Suspense boundary with a 200 and this marker.
  const html = await response.clone().text();
  if (html.includes('__next-page-redirect')) return false;
  const cache = await caches.open(PAGES_CACHE);
  await cache.put(url.pathname, response);
  return true;
}

async function cacheStaticUrls(urls) {
  const cache = await caches.open(STATIC_CACHE);
  await Promise.all(
    urls.map(async (url) => {
      if (await cache.match(url)) return;
      // A file that fails now is fetched again on its next request.
      await cache.add(url).catch(() => undefined);
    }),
  );
}

// The offline driver forms (BR-36) and the pages around them, cached even if the
// driver never opened them online. Keep in sync with the routes under app/(authenticated)/m.
const OFFLINE_PAGES = [
  '/m',
  '/m/trips/new',
  '/m/trips/end',
  '/m/wash/new',
  '/m/outbox',
];
const STATIC_IN_HTML = /\/_next\/static\/[^"'\s\\)]+/g;

// Caches a driver page with the scripts and styles it references, so it hydrates offline.
async function cachePageWithFiles(url) {
  const response = await fetch(url.pathname);
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  const files = [...new Set(html.match(STATIC_IN_HTML) ?? [])];
  await cacheStaticUrls(files);
  // A cached page whose scripts aren't cached would open offline dead, and a
  // cached page isn't fetched again, so skip it until every file is in (#304).
  const cache = await caches.open(STATIC_CACHE);
  const cached = await Promise.all(files.map((file) => cache.match(file)));
  if (!cached.every(Boolean)) return;
  await cacheDriverPage(url, response);
}

async function cacheOfflinePages() {
  const cache = await caches.open(PAGES_CACHE);
  await Promise.all(
    OFFLINE_PAGES.map(async (path) => {
      if (await cache.match(path)) return;
      const url = new URL(path, self.location.origin);
      // A page request can briefly fail while the production app is coming up.
      // Retry cache misses so one transient response does not leave that route
      // unavailable for the rest of the driver's session.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await cachePageWithFiles(url).catch(() => false);
        if (await cache.match(path)) return;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }),
  );
}

// A page that loaded while this worker activated missed the claim above and asks again.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'CLAIM') event.waitUntil(self.clients.claim());
});

// The page sends what it loaded before this worker controlled it: its static files and itself.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_URLS' || !Array.isArray(event.data.urls))
    return;
  const urls = event.data.urls
    .map((href) => new URL(href, self.location.origin))
    .filter((url) => url.origin === self.location.origin && isStaticAsset(url));
  const page = new URL(String(event.data.page ?? ''), self.location.origin);
  if (!isDriverPage(page)) {
    event.waitUntil(cacheStaticUrls(urls).catch(() => undefined));
    return;
  }
  event.waitUntil(
    Promise.all([cacheStaticUrls(urls), cacheOfflinePages()]).catch(
      () => undefined,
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

async function navigate(event, url) {
  try {
    const response = await fetch(event.request);
    event.waitUntil(
      cacheDriverPage(url, response.clone()).catch(() => undefined),
    );
    return response;
  } catch {
    const cached = isDriverPage(url)
      ? await caches.match(url.pathname)
      : undefined;
    return cached ?? (await caches.match(OFFLINE_URL)) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigate(event, url));
    return;
  }
  if (isStaticAsset(url)) event.respondWith(cacheFirst(request));
});
