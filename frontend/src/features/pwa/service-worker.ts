// Keep in sync with PAGES_CACHE in public/sw.js.
const PAGES_CACHE_PREFIX = 'ignition-pages-';

function isBuild(worker: ServiceWorker | null, buildId: string): boolean {
  return (
    worker !== null &&
    new URL(worker.scriptURL).searchParams.get('v') === buildId
  );
}

/** Resolves once this build's worker controls the page; after a deploy, `ready` can still be the old one. */
function waitForController(buildId: string): Promise<ServiceWorker> {
  const { serviceWorker } = navigator;
  return new Promise((resolve) => {
    const check = () => {
      const { controller } = serviceWorker;
      if (!controller || !isBuild(controller, buildId)) return;
      serviceWorker.removeEventListener('controllerchange', check);
      resolve(controller);
    };
    serviceWorker.addEventListener('controllerchange', check);
    check();
  });
}

/** Registers the driver app's service worker, versioned per build so a deploy replaces it (AC-41.3). */
export async function registerServiceWorker(buildId: string): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.register(
    `/sw.js?v=${encodeURIComponent(buildId)}`,
  );
  const controlled = waitForController(buildId);
  // A page that loads while the worker activates misses its clients.claim(), so ask again (#296).
  const { active } = registration;
  if (!navigator.serviceWorker.controller && isBuild(active, buildId))
    active?.postMessage({ type: 'CLAIM' });
  const controller = await controlled;
  // The page and its files loaded before this worker took control, so it hasn't cached them.
  const urls = performance
    .getEntriesByType('resource')
    .map((entry) => entry.name);
  controller.postMessage({
    type: 'CACHE_URLS',
    urls,
    page: window.location.pathname,
  });
}

/** Deletes the cached driver page shells, so the next user never sees them (sign out). */
export async function clearCachedPages(): Promise<void> {
  if (!('caches' in window)) return;
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith(PAGES_CACHE_PREFIX))
      .map((key) => caches.delete(key)),
  );
}
