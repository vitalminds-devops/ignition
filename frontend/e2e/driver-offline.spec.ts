import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  ADMIN_SESSION,
  API,
  OFFLINE_CACHE_TIMEOUT_MS,
  apiContext,
  photo,
  seedDriver,
  signInAsDriver,
} from './driver-fixtures';

const INSPECTION = [
  'Brakes',
  'Lights',
  'Oil',
  'Water',
  'Battery',
  'Air',
  'Gas',
  'Engine',
  'Tires',
  'Tools',
  'Self',
];
const OFFLINE_PAGES = ['/m', '/m/trips/new', '/m/trips/end', '/m/outbox'];

interface ChecklistSummary {
  status: 'OPEN' | 'COMPLETED';
  odometerIn: string;
  odometerOut: string | null;
}

async function choose(page: Page, label: RegExp) {
  await page.getByRole('button', { name: label }).click();
  await page.getByRole('option').first().click();
  await expect(page.getByRole('listbox')).toBeHidden();
}

function next(page: Page) {
  return page.getByRole('button', { name: 'Continue' }).click();
}

/** Steps 2 to 6 of the trip form, from the odometer to Save trip. */
async function finishTrip(page: Page, odometerIn: string) {
  await page.getByLabel(/^Odometer in/).fill(odometerIn);
  await page
    .getByLabel('Photo of the odometer')
    .setInputFiles(photo('odometer-in.png'));
  await expect(page.getByText('Saved on this phone')).toBeVisible();
  await next(page);
  for (const item of INSPECTION)
    await page.getByRole('radio', { name: `${item}: Good` }).click();
  await next(page);
  await next(page);
  await page.getByLabel('Remarks').fill('Filed without signal');
  await next(page);
  await page.getByRole('button', { name: 'Save trip' }).click();
}

async function listTrips(page: Page): Promise<ChecklistSummary[]> {
  const response = await page.request.get(API + '/checklists');
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: ChecklistSummary[] }).data;
}

/** The office files a longer trip for the same vehicle while the driver has no signal. */
async function fileOfficeTrip(
  baseURL: string | undefined,
  { driverId, vehicleId }: { driverId: string; vehicleId: string },
) {
  const api = await apiContext(baseURL, ADMIN_SESSION);
  const me = (await (await api.get(API + '/auth/me')).json()) as {
    data: { csrfToken: string };
  };
  const headers = { 'X-CSRF-Token': me.data.csrfToken };
  const upload = async () => {
    const response = await api.post(API + '/files', {
      headers,
      multipart: { category: 'ODOMETER_PHOTO', file: photo('office.png') },
    });
    expect(response.status()).toBe(201);
    return ((await response.json()) as { data: { id: string } }).data.id;
  };
  const sites = await api.get(
    `${API}/lookups?type=SITE_AREA&isActive=true&pageSize=1`,
  );
  const [site] = ((await sites.json()) as { data: { id: string }[] }).data;
  const created = await api.post(API + '/checklists', {
    headers,
    data: {
      vehicleId,
      driverId,
      startedAt: new Date().toISOString(),
      originSiteId: site.id,
      destinationSiteId: site.id,
      odometerIn: '1300.0',
      odometerInPhotoId: await upload(),
      inspection: Object.fromEntries(
        INSPECTION.map((item) => [item.toLowerCase(), 'GOOD']),
      ),
      remarks: 'Office trip',
    },
  });
  expect(created.status()).toBe(201);
  const { id } = ((await created.json()) as { data: { id: string } }).data;
  const completed = await api.post(`${API}/checklists/${id}/complete`, {
    headers,
    data: { odometerOut: '2000.0', odometerOutPhotoId: await upload() },
  });
  expect(completed.status()).toBe(200);
  await api.dispose();
}

test('J11 a Driver files a trip offline, sends it, and fixes a refused entry', async ({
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
  const driver = await seedDriver(baseURL, 'J11');
  await signInAsDriver(page, driver);

  await test.step('Online, the app keeps the offline pages and trip context', async () => {
    await expect(page.getByText(driver.plateNumber).first()).toBeVisible();
    await expect
      .poll(
        () =>
          page.evaluate(async (paths) => {
            const keys = await caches.keys();
            const name = keys.find((key) => key.startsWith('ignition-pages-'));
            if (!name) return false;
            const cache = await caches.open(name);
            const hits = await Promise.all(
              paths.map((path) => cache.match(path)),
            );
            return hits.every(Boolean);
          }, OFFLINE_PAGES),
        { timeout: OFFLINE_CACHE_TIMEOUT_MS },
      )
      .toBe(true);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            new Promise<string[]>((resolve, reject) => {
              const open = indexedDB.open('ignition-context');
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const keys = open.result
                  .transaction('copies')
                  .objectStore('copies')
                  .getAllKeys();
                keys.onsuccess = () =>
                  resolve(keys.result.map((key) => String(key).split(':')[1]));
              };
            }),
        ),
      )
      .toEqual(
        expect.arrayContaining([
          'new-trip-context',
          'site-areas',
          'wash-vehicles',
        ]),
      );
  });

  await test.step('Offline, start a trip by tapping through the app', async () => {
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Start trip' }).click();
    await expect(page).toHaveURL(/\/m\/trips\/new$/);
    await expect(page.getByText(driver.plateNumber)).toBeVisible();
    await choose(page, /^Origin/);
    await choose(page, /^Destination/);
    await next(page);
    await finishTrip(page, '1200.5');
    await expect(page).toHaveURL(/\/m$/);
    await expect(
      page.getByRole('link', { name: '1 waiting to send' }),
    ).toBeVisible();
  });

  await test.step('Offline, end the same trip', async () => {
    await page.getByRole('link', { name: /End trip/ }).click();
    await expect(page).toHaveURL(/\/m\/trips\/end\?start=/);
    await page.getByLabel(/^Odometer out/).fill('1250.5');
    await expect(page.getByText('50 km')).toBeVisible();
    await page
      .getByLabel('Photo of the odometer')
      .setInputFiles(photo('odometer-out.png'));
    await expect(page.getByText('Saved on this phone')).toBeVisible();
    await page.getByRole('button', { name: 'End trip' }).click();
    await expect(page).toHaveURL(/\/m$/);
    await expect(
      page.getByRole('link', { name: '2 waiting to send' }),
    ).toBeVisible();
  });

  await test.step('Back online, both are sent as one Completed trip', async () => {
    await context.setOffline(false);
    await expect(page.getByText(/waiting to send/)).toHaveCount(0);
    expect(await listTrips(page)).toMatchObject([
      { status: 'COMPLETED', odometerIn: '1200.5', odometerOut: '1250.5' },
    ]);
  });

  await test.step('A start the server refuses moves to Needs attention', async () => {
    await expect(page.getByRole('link', { name: 'Start trip' })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Start trip' }).click();
    await choose(page, /^Origin/);
    await choose(page, /^Destination/);
    await next(page);
    await finishTrip(page, '1260.0');
    await expect(
      page.getByRole('link', { name: '1 waiting to send' }),
    ).toBeVisible();
    await fileOfficeTrip(baseURL, driver);
    await context.setOffline(false);
    await expect(
      page.getByRole('link', { name: '1 need attention' }),
    ).toBeVisible();
  });

  await test.step('The driver fixes it from the Outbox and it is sent', async () => {
    await page.getByRole('link', { name: '1 need attention' }).click();
    await expect(page).toHaveURL(/\/m\/outbox$/);
    const attention = page.getByRole('region', {
      name: 'Needs attention · 1',
    });
    await expect(attention).toBeVisible();
    await attention.getByRole('link', { name: 'Edit' }).click();
    await expect(page).toHaveURL(/\/m\/trips\/new\?entry=/);
    await next(page);
    await page.getByLabel(/^Odometer in/).fill('2100.5');
    await expect(page.getByText('Uploaded', { exact: true })).toBeVisible();
    await next(page); // to the inspection, kept from the entry
    await next(page); // to the tools
    await next(page); // to the remarks, kept from the entry
    await next(page); // to the review
    await page.getByRole('button', { name: 'Save trip' }).click();
    await expect(page).toHaveURL(/\/m\/outbox$/);
    await expect(page.getByText('Nothing waiting')).toBeVisible();
    const trips = await listTrips(page);
    expect(trips).toHaveLength(3);
    expect(trips.filter(({ status }) => status === 'OPEN')).toMatchObject([
      { odometerIn: '2100.5' },
    ]);
  });
});
