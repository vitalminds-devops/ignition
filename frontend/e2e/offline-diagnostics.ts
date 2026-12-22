import { test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

// Temporary evidence for #296: which step of the service worker's page caching fails in CI.
// shortcut: remove once #296's root cause is fixed.

const isWorkerTraffic = (path: string) =>
  path === '/m' || path.startsWith('/m/') || path.startsWith('/sw.js');

function recordWorkerTraffic(context: BrowserContext): string[] {
  const started = Date.now();
  const lines: string[] = [];
  const at = () => `+${Date.now() - started}ms`;
  context.on('serviceworker', (worker) => {
    lines.push(`${at()} worker started ${new URL(worker.url()).search}`);
    worker.on('close', () => lines.push(`${at()} worker closed`));
  });
  context.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (!isWorkerTraffic(pathname)) return;
    const from = response.request().serviceWorker() ? 'worker' : 'page';
    lines.push(`${at()} ${from} ${response.status()} ${pathname}`);
  });
  context.on('requestfailed', (request) => {
    const { pathname } = new URL(request.url());
    if (!isWorkerTraffic(pathname)) return;
    const from = request.serviceWorker() ? 'worker' : 'page';
    lines.push(
      `${at()} ${from} FAILED ${pathname}: ${request.failure()?.errorText}`,
    );
  });
  return lines;
}

function readWorkerState(page: Page): Promise<unknown> {
  return page.evaluate(async () => {
    const describe = (worker: ServiceWorker | null | undefined) =>
      worker ? `${worker.state} ${new URL(worker.scriptURL).search}` : null;
    const registration = await navigator.serviceWorker.getRegistration();
    const cacheNames = await caches.keys();
    const cached = await Promise.all(
      cacheNames.map(async (name) => {
        const requests = await (await caches.open(name)).keys();
        const paths = requests.map((request) => new URL(request.url).pathname);
        return {
          name,
          count: paths.length,
          pages: paths.filter((path) => !path.startsWith('/_next/')),
        };
      }),
    );
    return {
      page: window.location.pathname,
      controller: describe(navigator.serviceWorker.controller),
      installing: describe(registration?.installing),
      waiting: describe(registration?.waiting),
      active: describe(registration?.active),
      cached,
    };
  });
}

/** On a failed test, prints the service worker's state and its /m traffic to the CI log. */
export function traceOfflineCaching(): void {
  const traffic = new Map<string, string[]>();
  test.beforeEach(({ context }, testInfo) => {
    traffic.set(testInfo.testId, recordWorkerTraffic(context));
  });
  test.afterEach(async ({ page }, testInfo) => {
    const lines = traffic.get(testInfo.testId) ?? [];
    traffic.delete(testInfo.testId);
    if (testInfo.status === testInfo.expectedStatus) return;
    const state = await readWorkerState(page).catch(
      (error: unknown) => `unreadable: ${String(error)}`,
    );
    const report = [
      `#296 diagnostics for "${testInfo.title}" [${testInfo.project.name}]`,
      `state: ${JSON.stringify(state, null, 2)}`,
      'traffic:',
      ...lines,
    ].join('\n');
    console.log(report);
    await testInfo.attach('offline-diagnostics', {
      body: report,
      contentType: 'text/plain',
    });
  });
}
