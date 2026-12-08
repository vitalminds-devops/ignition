// Keep in sync with PAGES_CACHE in public/sw.js.
const PAGES_CACHE_PREFIX = 'ignition-pages-';

/** Registers the driver app's service worker, versioned per build so a deploy replaces it (AC-41.3). */
export async function registerServiceWorker(buildId: string): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register(
    `/sw.js?v=${encodeURIComponent(buildId)}`,
  );
  const registration = await navigator.serviceWorker.ready;
  // Files loaded before the worker took control aren't in its cache yet.
  const urls = performance
    .getEntriesByType('resource')
    .map((entry) => entry.name);
  registration.active?.postMessage({ type: 'CACHE_URLS', urls });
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
