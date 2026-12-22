import { expect, test } from '@playwright/test';
import {
  OFFLINE_CACHE_TIMEOUT_MS,
  seedDriver,
  signInAsDriver,
} from './driver-fixtures';
import { traceOfflineCaching } from './offline-diagnostics';

traceOfflineCaching();

test('J10 the manifest installs the driver home without a session', async ({
  playwright,
  baseURL,
}) => {
  const anonymous = await playwright.request.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
  });
  const response = await anonymous.get('/manifest.webmanifest', {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({
    name: 'Ignition',
    start_url: '/m',
    display: 'standalone',
    icons: [{ src: '/icon-192.png' }, { src: '/icon-512.png' }],
  });
  const worker = await anonymous.get('/sw.js', { maxRedirects: 0 });
  expect(worker.status()).toBe(200);
  expect(worker.headers()['cache-control']).toBe('no-cache');
  await anonymous.dispose();
});

test('J10 a Driver reopens /m offline and office pages say signal is needed', async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Playwright supports service workers with offline mode on Chromium only',
  );
  test.skip(
    !process.env.PLAYWRIGHT_BASE_URL,
    'The service worker registers only in production builds',
  );
  test.slow();
  const driver = await seedDriver(baseURL, 'J10');
  await signInAsDriver(page, driver);

  await test.step('The service worker caches the /m it landed on after sign-in', async () => {
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const keys = await caches.keys();
            const pages = keys.find((key) => key.startsWith('ignition-pages-'));
            return pages
              ? !!(await (await caches.open(pages)).match('/m'))
              : false;
          }),
        { timeout: OFFLINE_CACHE_TIMEOUT_MS },
      )
      .toBe(true);
  });

  await test.step('Without signal, /m still loads', async () => {
    await context.setOffline(true);
    await page.reload();
    await expect(page).toHaveURL(/\/m$/);
    await expect(
      page.getByRole('link', { name: 'Wash', exact: true }),
    ).toBeVisible();
  });

  await test.step('Office and sign-in pages say signal is needed', async () => {
    await page.goto('/login');
    await expect(
      page.getByRole('heading', { name: "You're offline" }),
    ).toBeVisible();
    await expect(
      page.getByText('Signing in and office pages need signal.'),
    ).toBeVisible();
  });
  await context.setOffline(false);
});
