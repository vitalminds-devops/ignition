import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';
import {
  ADMIN_SESSION,
  API,
  OFFLINE_CACHE_TIMEOUT_MS,
  apiContext,
  photo,
  seedDriver,
  signInAsDriver,
} from './driver-fixtures';
import { writeFixture } from './fixture-database';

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
const OFFLINE_PAGES = [
  '/m',
  '/m/trips/new',
  '/m/trips/end',
  '/m/wash/new',
  '/m/outbox',
];

interface ChecklistSummary {
  id: string;
  status: 'OPEN' | 'COMPLETED';
  odometerIn: string;
  odometerOut: string | null;
}

async function waitForTripPages(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(async (paths) => {
          const key = (await caches.keys()).find((name) =>
            name.startsWith('ignition-pages-'),
          );
          if (!key) return false;
          const cache = await caches.open(key);
          return (
            await Promise.all(paths.map((path) => cache.match(path)))
          ).every(Boolean);
        }, OFFLINE_PAGES),
      { timeout: OFFLINE_CACHE_TIMEOUT_MS },
    )
    .toBe(true);
}

/** Home saves the form data apart from the pages; offline before that, Origin has no options (#346). */
async function waitForTripData(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string[]>((resolve, reject) => {
            const open = indexedDB.open('ignition-context');
            // Not created by the app yet: undo, or the app would find it without its store.
            open.onupgradeneeded = () => open.transaction?.abort();
            open.onerror = () =>
              open.error?.name === 'AbortError'
                ? resolve([])
                : reject(open.error);
            open.onsuccess = () => {
              const keys = open.result
                .transaction('copies')
                .objectStore('copies')
                .getAllKeys();
              keys.onsuccess = () => {
                open.result.close();
                resolve(keys.result.map((key) => String(key).split(':')[1]));
              };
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
async function finishTrip(
  page: Page,
  odometerIn: string,
  beforeSave?: () => Promise<void>,
) {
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
  await beforeSave?.();
  await page.getByRole('button', { name: 'Save trip' }).click();
}

test('retries a future Start Trip with its original capture, key, and upload', async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Offline service-worker coverage runs on Chromium.',
  );
  test.skip(
    !process.env.PLAYWRIGHT_BASE_URL,
    'The offline cache needs a production build.',
  );
  test.slow();
  const driver = await seedDriver(baseURL, 'J11');
  await signInAsDriver(page, driver);
  await waitForTripPages(page);
  await waitForTripData(page);
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Start trip' }).click();
  await choose(page, /^Origin/);
  await choose(page, /^Destination/);
  await next(page);
  let capturedAt = 0;
  const grace = 5 * 60_000;
  await finishTrip(page, '1200.5', async () => {
    capturedAt = Date.now() + grace + 30_000;
    await page.clock.setFixedTime(new Date(capturedAt));
  });
  await expect(
    page.getByRole('link', { name: '1 waiting to send' }),
  ).toBeVisible();

  const checklists = (url: string) => /\/api\/v1\/checklists$/.test(url);
  const attempt = () =>
    page.waitForResponse(
      (response) =>
        checklists(response.url()) && response.request().method() === 'POST',
    );
  const uploads: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/api\/v1\/files$/.test(request.url()))
      uploads.push(request.url());
  });
  const initial = attempt();
  await context.setOffline(false);
  const refused = await initial;
  expect(refused.status()).toBe(422);
  expect(await refused.json()).toMatchObject({
    error: {
      code: 'CAPTURED_AT_OUT_OF_RANGE',
      details: [{ field: 'capturedAt', code: 'FUTURE' }],
    },
  });
  const request = refused.request();
  const key = request.headers()['idempotency-key'];
  const body = request.postDataJSON();
  expect(body).toMatchObject({
    capturedAt: new Date(capturedAt).toISOString(),
    odometerInPhotoId: expect.any(String),
  });
  await page.getByRole('link', { name: '1 need attention' }).click();
  const retry = page.getByRole('button', { name: 'Retry' });
  const early = attempt();
  await retry.click();
  expect((await early).status()).toBe(422);
  await expect(retry).toBeVisible();
  expect(await listTrips(page)).toEqual([]);
  await expect
    .poll(() => Date.now(), { timeout: 40_000 })
    .toBeGreaterThanOrEqual(capturedAt - grace);
  const withinGrace = attempt();
  await retry.click();
  const success = await withinGrace;
  expect(success.status()).toBe(201);
  expect(success.request().headers()['idempotency-key']).toBe(key);
  expect(success.request().postDataJSON()).toEqual(body);
  expect(uploads).toHaveLength(1);
  await expect(page.getByText('Nothing waiting')).toBeVisible();
  expect(await listTrips(page)).toMatchObject([
    { status: 'OPEN', odometerIn: '1200.5' },
  ]);
});

async function listTrips(page: Page): Promise<ChecklistSummary[]> {
  const response = await page.request.get(API + '/checklists');
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: ChecklistSummary[] }).data;
}

test('replays the original early End Trip after an uncertain online save', async ({
  page,
  baseURL,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium' || !process.env.PLAYWRIGHT_BASE_URL,
    'Requires the built Chromium driver app.',
  );
  test.slow();
  const driver = await seedDriver(baseURL, 'J11');
  await signInAsDriver(page, driver);
  const session = await page.request.get(`${API}/auth/me`);
  const {
    data: { csrfToken },
  } = (await session.json()) as { data: { csrfToken: string } };
  const headers = {
    Origin: new URL(page.url()).origin,
    'X-CSRF-Token': csrfToken,
  };
  const lookups = await page.request.get(
    `${API}/lookups?type=SITE_AREA&isActive=true&pageSize=1`,
  );
  const [{ id: siteId }] = (await lookups.json()).data as { id: string }[];

  for (const committed of [true, false]) {
    await test.step(
      committed
        ? 'server commits before the reply is lost'
        : 'request is lost before the server receives it',
      async () => {
        const upload = await page.request.post(`${API}/files`, {
          headers,
          multipart: { category: 'ODOMETER_PHOTO', file: photo('start.png') },
        });
        expect(upload.status()).toBe(201);
        const {
          data: { id: odometerInPhotoId },
        } = (await upload.json()) as { data: { id: string } };
        const current = await page.request.post(`${API}/checklists`, {
          headers,
          data: {
            vehicleId: driver.vehicleId,
            startedAt: new Date().toISOString(),
            originSiteId: siteId,
            destinationSiteId: siteId,
            odometerIn: committed ? '1200.5' : '1300.5',
            odometerInPhotoId,
            remarks: 'Online start before the connection drops',
            inspection: Object.fromEntries(
              INSPECTION.map((item) => [item.toLowerCase(), 'GOOD']),
            ),
          },
        });
        expect(current.status()).toBe(201);
        const {
          data: { id, startedAt },
        } = (await current.json()) as {
          data: { id: string; startedAt: string };
        };
        await page.goto(`/m/trips/${id}/end`);
        const reading = committed ? '1250.5' : '1350.5';
        await page.getByLabel(/^Odometer out/).fill(reading);
        await page
          .getByLabel('Photo of the odometer')
          .setInputFiles(photo('end.png'));
        await expect(page.getByText('Uploaded')).toBeVisible();
        const capture = new Date(Date.parse(startedAt) - 30_000);
        await page.clock.setFixedTime(capture);

        const complete = new RegExp(`/api/v1/checklists/${id}/complete$`);
        const first = Promise.withResolvers<{
          key: string;
          body: Record<string, unknown>;
        }>();
        await context.route(
          complete,
          async (route) => {
            const request = route.request();
            try {
              if (committed) expect((await route.fetch()).status()).toBe(200);
              const stored = (await listTrips(page)).find(
                (trip) => trip.id === id,
              );
              expect(stored?.status).toBe(committed ? 'COMPLETED' : 'OPEN');
              first.resolve({
                key: request.headers()['idempotency-key'],
                body: request.postDataJSON(),
              });
            } catch (error) {
              first.reject(error);
            } finally {
              await route.abort();
            }
          },
          { times: 1 },
        );
        const replay = page.waitForResponse((response) =>
          complete.test(response.url()),
        );
        await page.getByRole('button', { name: 'End trip' }).click();
        const original = await first.promise;
        const result = await replay;
        expect(result.request().headers()['idempotency-key']).toBe(
          original.key,
        );
        expect(result.request().postDataJSON()).toEqual({
          ...original.body,
          capturedAt: capture.toISOString(),
        });
        expect(original.body).toMatchObject({
          odometerOut: reading,
          odometerOutPhotoId: expect.any(String),
        });
        if (committed) {
          expect(result.status()).toBe(200);
          await page.goto('/m/outbox');
          await expect(page.getByText('Nothing waiting')).toBeVisible();
        } else {
          expect(result.status()).toBe(422);
          expect(await result.json()).toMatchObject({
            error: {
              code: 'CAPTURED_AT_OUT_OF_RANGE',
              details: [{ field: 'capturedAt', code: 'BEFORE_START' }],
            },
          });
          await page.goto('/m/outbox');
          await expect(
            page.getByText(/Contact the office to correct the record/),
          ).toBeVisible();
        }
        const trips = (await listTrips(page)).filter((trip) => trip.id === id);
        expect(trips).toMatchObject([
          {
            status: committed ? 'COMPLETED' : 'OPEN',
            odometerOut: committed ? reading : null,
          },
        ]);
      },
    );
  }
});

async function queuedEntries(page: Page) {
  return page.evaluate(
    () =>
      new Promise<
        {
          localId: string;
          revision: string;
          capturedAt: string;
          idempotencyKey: string;
          payload: Record<string, unknown>;
          photos: { fileId: string | null }[];
        }[]
      >((resolve, reject) => {
        const open = indexedDB.open('ignition-outbox');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const read = database
            .transaction('entries')
            .objectStore('entries')
            .getAll();
          read.onsuccess = () => {
            database.close();
            resolve(
              read.result.map(
                ({
                  localId,
                  revision,
                  capturedAt,
                  idempotencyKey,
                  payload,
                  photos,
                }) => ({
                  localId,
                  revision,
                  capturedAt,
                  idempotencyKey,
                  payload,
                  photos: photos.map(
                    ({ fileId }: { fileId: string | null }) => ({ fileId }),
                  ),
                }),
              ),
            );
          };
          read.onerror = () => reject(read.error);
        };
      }),
  );
}

test('replays a corrected queued wash and retains the drafts with removed and attached uploads', async ({
  page,
  baseURL,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium' || !process.env.PLAYWRIGHT_BASE_URL,
    'Requires the built Chromium driver app.',
  );
  test.slow();
  const driver = await seedDriver(baseURL, 'J11');
  const { userId } = await signInAsDriver(page, driver);
  const day = new Date(Date.now() + (8 - 24) * 3_600_000)
    .toISOString()
    .slice(0, 10);
  const capture = new Date(`${day}T00:02:00+08:00`);
  await page.clock.setFixedTime(capture);
  await page.goto('/m/wash/new');
  const location = page.getByLabel('Location', { exact: true });
  await expect(location).toBeVisible();
  // Offline too early, the outbox opens without its scripts and never enables Send now (#304).
  await waitForTripPages(page);
  await context.setOffline(true);
  await location.fill('Off-site wash');
  await page.getByLabel('Wash photo').setInputFiles(photo('offline-wash.png'));
  await expect(page.getByText('Saved on this phone')).toBeVisible();
  await page.getByRole('button', { name: 'Record car wash' }).click();
  await expect(page).toHaveURL(/\/m$/);

  const route = /\/api\/v1\/car-washes$/;
  const refused = page.waitForResponse(
    (response) =>
      route.test(response.url()) && response.request().method() === 'POST',
  );
  const uploads: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/api\/v1\/files$/.test(request.url()))
      uploads.push(request.url());
  });
  await context.route(route, async (intercepted) => {
    if (intercepted.request().method() !== 'POST')
      return intercepted.fallback();
    await intercepted.fulfill({
      status: 422,
      json: {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Correct the wash location.',
          requestId: 'wash-location-e2e',
          details: [{ field: 'location', message: 'Enter the full location.' }],
        },
      },
    });
  });
  await page.goto('/m/outbox');
  await expect(page.getByRole('button', { name: 'Send now' })).toBeEnabled();
  await context.setOffline(false);
  const first = (await refused).request();
  await page.goto('/m');
  await page.getByRole('link', { name: '1 need attention' }).click();
  const [stored] = await queuedEntries(page);
  expect(stored).toMatchObject({
    capturedAt: capture.toISOString(),
    idempotencyKey: first.headers()['idempotency-key'],
  });
  expect(stored.photos[0].fileId).toBeTruthy();
  await context.unroute(route);

  await page.clock.setFixedTime(new Date());
  await page.getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByText('Captured wash date (Manila)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Wash date' })).toHaveCount(0);
  await expect(location).toHaveValue('Off-site wash');
  await location.fill('Calapan off-site wash bay');
  const serverClock = new Date(capture.getTime() - 4 * 60_000).toISOString();
  const sendWithServerClock = async (intercepted: Route) => {
    if (intercepted.request().method() !== 'POST')
      return intercepted.fallback();
    const response = await intercepted.fetch({
      headers: {
        ...(await intercepted.request().allHeaders()),
        'x-ignition-test-wash-clock': serverClock,
      },
    });
    await intercepted.fulfill({ response });
  };
  await context.route(route, sendWithServerClock);
  const replay = page.waitForResponse(
    (response) =>
      route.test(response.url()) && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Record car wash' }).click();
  const saved = await replay;
  expect(saved.status()).toBe(201);
  expect(saved.headers()['x-ignition-test-wash-clock']).toBe(serverClock);
  await context.unroute(route, sendWithServerClock);
  expect(saved.request().headers()['idempotency-key']).toBe(
    stored.idempotencyKey,
  );
  expect(saved.request().postDataJSON()).toMatchObject({
    capturedAt: capture.toISOString(),
    photoFileId: stored.photos[0].fileId,
    location: 'Calapan off-site wash bay',
  });
  expect(await saved.json()).toMatchObject({
    data: { washDate: day, photo: { id: stored.photos[0].fileId } },
  });
  expect(uploads).toHaveLength(1);
  await expect(page.getByText('Nothing waiting')).toBeVisible();

  const session = await page.request.get(`${API}/auth/me`);
  const {
    data: { csrfToken },
  } = (await session.json()) as { data: { csrfToken: string } };
  const orphanUpload = await page.request.post(`${API}/files`, {
    headers: { Origin: new URL(page.url()).origin, 'X-CSRF-Token': csrfToken },
    multipart: { category: 'CAR_WASH_PHOTO', file: photo('orphan.png') },
  });
  expect(orphanUpload.status()).toBe(201);
  const {
    data: { id: orphanId },
  } = (await orphanUpload.json()) as { data: { id: string } };
  expect(
    await writeFixture(
      `DELETE FROM files WHERE id = $1 AND category = 'CAR_WASH_PHOTO'
       AND NOT EXISTS (SELECT 1 FROM car_washes WHERE photo_file_id = $1)`,
      [orphanId],
    ),
  ).toBe(1);

  for (const [state, fileId] of [
    ['removed', orphanId],
    ['attached', stored.photos[0].fileId],
  ] as const) {
    await test.step(`replay an upload that was ${state}`, async () => {
      const response = Promise.withResolvers<{
        status: number;
        body: unknown;
      }>();
      const captureRefusal = async (intercepted: Route) => {
        const request = intercepted.request();
        if (
          request.method() !== 'POST' ||
          request.postDataJSON().photoFileId !== fileId
        )
          return intercepted.fallback();
        try {
          const result = await intercepted.fetch();
          response.resolve({
            status: result.status(),
            body: await result.json(),
          });
          await intercepted.fulfill({ response: result });
        } catch (error) {
          response.reject(error);
          await intercepted.abort().catch(() => {});
        }
      };
      await context.route(route, captureRefusal);
      // An open driver page could send the entry itself, just before it unloads (#412).
      await page.goto('/offline.html');
      await page.evaluate(
        ({ fileId, userId, driver, day, capture, bytes }) =>
          new Promise<void>((resolve, reject) => {
            const open = indexedDB.open('ignition-outbox');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const transaction = db.transaction('entries', 'readwrite');
              transaction.oncomplete = () => {
                db.close();
                resolve();
              };
              transaction.onerror = () => reject(transaction.error);
              transaction.objectStore('entries').add({
                localId: crypto.randomUUID(),
                userId,
                kind: 'CAR_WASH',
                revision: crypto.randomUUID(),
                idempotencyKey: crypto.randomUUID(),
                capturedAt: capture,
                status: 'WAITING',
                error: null,
                startLocalId: null,
                checklistId: null,
                confirmWarnings: [],
                payload: {
                  vehicleId: driver.vehicleId,
                  washDate: day,
                  location: 'Local wash draft',
                },
                summary: {
                  vehicle: {
                    id: driver.vehicleId,
                    plateNumber: driver.plateNumber,
                    brand: 'Toyota',
                    model: 'Hilux',
                  },
                  odometerIn: null,
                },
                photos: [
                  {
                    field: 'photoFileId',
                    category: 'CAR_WASH_PHOTO',
                    fileId,
                    file: new File([new Uint8Array(bytes)], 'local.png', {
                      type: 'image/png',
                    }),
                  },
                ],
              });
            };
          }),
        {
          fileId,
          userId,
          driver: {
            vehicleId: driver.vehicleId,
            plateNumber: driver.plateNumber,
          },
          day,
          capture: capture.toISOString(),
          bytes: Array.from(photo('local.png').buffer),
        },
      );
      const original = (await queuedEntries(page)).find(
        (entry) => entry.photos[0]?.fileId === fileId,
      );
      expect(original).toBeTruthy();
      await page.goto('/m/outbox');
      const card = page.getByRole('listitem').filter({
        has: page.locator(`a[href="/m/wash/new?entry=${original?.localId}"]`),
      });
      await expect(
        card.getByText(/Contact the office to correct the record/),
      ).toBeVisible();
      expect(await response.promise).toMatchObject({
        status: 422,
        body: { error: { code: 'FILE_CATEGORY_MISMATCH' } },
      });
      await context.unroute(route, captureRefusal);
      expect(
        (await queuedEntries(page)).find(
          ({ localId }) => localId === original?.localId,
        ),
      ).toEqual({ ...original, revision: expect.any(String) });
      await card.getByRole('link', { name: 'View', exact: true }).click();
      await expect(
        page.getByRole('img', { name: 'Photo kept on this phone' }),
      ).toBeVisible();
      await expect(location).toHaveValue('Local wash draft');
    });
  }
  expect(uploads).toHaveLength(1);
  const washes = await page.request.get(`${API}/car-washes`);
  expect(washes.status()).toBe(200);
  expect(await washes.json()).toMatchObject({
    data: [{ washDate: day, photo: { id: stored.photos[0].fileId } }],
  });
});

test('Outbox editors retain their drafts when another tab retries, discards, or settles an entry', async ({
  page,
  baseURL,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Run with the Chromium Outbox coverage.',
  );
  test.slow();
  const driver = await seedDriver(baseURL, 'J11');
  const { userId } = await signInAsDriver(page, driver);
  const response = await page.request.get(
    API + '/lookups?type=SITE_AREA&isActive=true&pageSize=1',
  );
  const [{ id: siteId }] = (await response.json()).data as { id: string }[];
  await page.goto('/m/outbox');
  await expect(page.getByText('Nothing waiting')).toBeVisible();
  const entries = [
    {
      kind: 'START_TRIP',
      path: '/m/trips/new',
      field: 'odometerInPhotoId',
      submit: 'Save trip',
      photo: 'Photo of the odometer',
      payload: {
        vehicleId: driver.vehicleId,
        originSiteId: siteId,
        destinationSiteId: siteId,
        odometerIn: '1200.5',
        inspection: Object.fromEntries(
          INSPECTION.map((item) => [item.toLowerCase(), 'GOOD']),
        ),
        tools: [],
        remarks: 'Original start draft',
      },
    },
    {
      kind: 'END_TRIP',
      path: '/m/trips/end',
      field: 'odometerOutPhotoId',
      submit: 'End trip',
      photo: 'Photo of the odometer',
      payload: { odometerOut: '1250.5' },
    },
    {
      kind: 'CAR_WASH',
      path: '/m/wash/new',
      field: 'photoFileId',
      submit: 'Record car wash',
      photo: 'Wash photo',
      payload: {
        vehicleId: driver.vehicleId,
        location: 'Original wash draft',
      },
    },
  ];
  const seedEntries = (selected: typeof entries, isViewOnly = false) =>
    page.evaluate(
      ({ selected, bytes, driver, userId, isViewOnly }) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('ignition-outbox');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const database = open.result;
            const transaction = database.transaction('entries', 'readwrite');
            transaction.oncomplete = () => {
              database.close();
              resolve();
            };
            transaction.onerror = () => reject(transaction.error);
            const store = transaction.objectStore('entries');
            for (const { kind, payload, field } of selected) {
              store.add({
                localId: kind,
                revision: crypto.randomUUID(),
                userId,
                kind,
                payload,
                photos: [
                  {
                    field,
                    category:
                      kind === 'CAR_WASH' ? 'CAR_WASH_PHOTO' : 'ODOMETER_PHOTO',
                    file: new File([new Uint8Array(bytes)], 'kept.png', {
                      type: 'image/png',
                    }),
                    fileId: crypto.randomUUID(),
                  },
                ],
                capturedAt: new Date().toISOString(),
                idempotencyKey: crypto.randomUUID(),
                confirmWarnings: [],
                checklistId: kind === 'END_TRIP' ? crypto.randomUUID() : null,
                startLocalId: null,
                summary: {
                  vehicle: {
                    id: driver.vehicleId,
                    plateNumber: driver.plateNumber,
                    brand: 'Toyota',
                    model: 'Hilux',
                  },
                  odometerIn: kind === 'CAR_WASH' ? null : '1200.5',
                },
                status: 'NEEDS_ATTENTION',
                error: {
                  code: isViewOnly
                    ? 'FILE_CATEGORY_MISMATCH'
                    : 'VALIDATION_FAILED',
                  message: isViewOnly
                    ? 'Choose an unused file of the required category.'
                    : 'Correct the draft.',
                  details: [],
                },
              });
            }
          };
        }),
      {
        selected,
        isViewOnly,
        bytes: Array.from(photo('kept.png').buffer),
        driver: {
          vehicleId: driver.vehicleId,
          plateNumber: driver.plateNumber,
        },
        userId,
      },
    );
  await seedEntries(entries, true);
  const original = await queuedEntries(page);
  const writes: string[] = [];
  context.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      /\/api\/v1\/(files|checklists|car-washes)(\/|$)/.test(request.url())
    )
      writes.push(request.url());
  });
  for (const entry of entries) {
    await page.goto('/m/outbox');
    const link = page
      .getByRole('link', { name: 'View', exact: true })
      .and(page.locator(`a[href="${entry.path}?entry=${entry.kind}"]`));
    await link.click();
    await expect(page).toHaveURL(
      new RegExp(`${entry.path}\\?entry=${entry.kind}$`),
    );
    await expect(
      page
        .getByRole('alert')
        .getByText(/Contact the office to correct the record/),
    ).toBeVisible();
    await page.goto(`${entry.path}?entry=${entry.kind}`);
    await expect(
      page.getByRole('img', { name: 'Photo kept on this phone' }),
    ).toBeVisible();
    if (entry.kind === 'START_TRIP') {
      await next(page);
      await expect(page.getByLabel(/^Odometer in/)).toHaveValue('1200.5');
      await expect(page.getByLabel(entry.photo)).toBeDisabled();
      for (let step = 0; step < 4; step += 1) await next(page);
    } else {
      await expect(page.getByLabel(entry.photo)).toBeDisabled();
    }
    await expect(
      page.getByRole('button', { name: entry.submit }),
    ).toBeDisabled();
    expect(await queuedEntries(page)).toEqual(original);
  }
  expect(writes).toEqual([]);

  const changeEntry = (
    tab: Page,
    localId: string,
    transition: 'retry' | 'settle',
  ) =>
    tab.evaluate(
      ({ localId, transition }) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('ignition-outbox');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const database = open.result;
            const transaction = database.transaction('entries', 'readwrite');
            transaction.oncomplete = () => {
              database.close();
              resolve();
            };
            transaction.onerror = () => reject(transaction.error);
            const cursor = transaction.objectStore('entries').openCursor();
            cursor.onsuccess = () => {
              const next = cursor.result;
              if (!next) return;
              if (next.value.localId !== localId) return next.continue();
              // Keep the initial revision until the actual Retry or sender write.
              next.update(
                transition === 'retry'
                  ? {
                      ...next.value,
                      error: {
                        code: 'CAPTURED_AT_OUT_OF_RANGE',
                        message: 'Capture is ahead of the server.',
                        details: [
                          {
                            field: 'capturedAt',
                            code: 'FUTURE',
                            message: 'Try again.',
                          },
                        ],
                      },
                    }
                  : { ...next.value, status: 'WAITING', error: null },
              );
            };
          };
        }),
      { localId, transition },
    );
  const otherTab = await context.newPage();
  await otherTab.goto('/m/outbox');
  const discard = otherTab.getByRole('button', {
    name: 'Discard',
    exact: true,
  });
  for (let remaining = entries.length; remaining > 0; remaining -= 1) {
    await expect(discard).toHaveCount(remaining);
    await discard.first().click();
    await otherTab
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Discard', exact: true })
      .click();
  }
  await expect(otherTab.getByText('Nothing waiting')).toBeVisible();

  for (const entry of entries) {
    for (const transition of ['discard', 'retry', 'settle'] as const) {
      await test.step(`${entry.kind}: ${transition} from the other tab`, async () => {
        await seedEntries([entry]);
        const [queued] = await queuedEntries(otherTab);
        const href = `${entry.path}?entry=${entry.kind}`;
        await page.goto(href);
        const isStart = entry.kind === 'START_TRIP';
        if (isStart) for (let step = 0; step < 4; step += 1) await next(page);
        const field = page.getByLabel(
          isStart
            ? /^Remarks/
            : entry.kind === 'END_TRIP'
              ? /^Odometer out/
              : /^Location/,
        );
        const draft =
          entry.kind === 'END_TRIP' ? '1260.5' : `Typed before ${transition}`;
        await field.fill(draft);
        if (isStart) await next(page);
        const save = page.getByRole('button', { name: entry.submit });
        await expect(save).toBeEnabled();
        const before = writes.length;
        const retained = async () => {
          await expect(
            page.getByText(/This entry changed in the Outbox/),
          ).toBeVisible();
          await expect(
            page.getByRole('img', { name: 'Photo kept on this phone' }),
          ).toBeVisible();
          await expect(save).toBeDisabled();
          if (isStart)
            await expect(page.getByText(draft, { exact: true })).toBeVisible();
          else await expect(field).toHaveValue(draft);
        };
        if (transition === 'discard') {
          await otherTab.reload();
          await otherTab
            .getByRole('button', { name: 'Discard', exact: true })
            .click();
          await otherTab
            .getByRole('alertdialog')
            .getByRole('button', { name: 'Discard', exact: true })
            .click();
          await retained();
          expect(writes).toHaveLength(before);
        } else {
          const path =
            entry.kind === 'CAR_WASH'
              ? /\/api\/v1\/car-washes$/
              : isStart
                ? /\/api\/v1\/checklists$/
                : /\/api\/v1\/checklists\/[^/]+\/complete$/;
          const attempted = Promise.withResolvers<string>();
          const finish = Promise.withResolvers<void>();
          await otherTab.route(path, async (route) => {
            if (route.request().method() !== 'POST') return route.fallback();
            attempted.resolve(route.request().headers()['idempotency-key']);
            await finish.promise;
            await route.fulfill({
              status: isStart || entry.kind === 'CAR_WASH' ? 201 : 200,
              json: { data: { id: 'settled-fixture' } },
            });
          });
          try {
            await changeEntry(otherTab, entry.kind, transition);
            await otherTab.reload();
            if (transition === 'retry')
              await otherTab
                .getByRole('button', { name: 'Retry', exact: true })
                .click();
            await expect(otherTab.getByText('Submitting record')).toBeVisible();
            expect(await attempted.promise).toBe(queued.idempotencyKey);
            await expect(
              otherTab.getByRole('button', { name: 'Discard', exact: true }),
            ).toHaveCount(0);
            await retained();
            finish.resolve();
            await expect(otherTab.getByText('Nothing waiting')).toBeVisible();
            await retained();
            expect(writes).toHaveLength(before + 1);
          } finally {
            finish.resolve();
            await otherTab.unroute(path);
          }
        }
        await expect.poll(() => queuedEntries(page)).toEqual([]);
      });
    }
  }
});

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
  const browserWarnings: string[] = [];
  page.on('dialog', (dialog) => {
    browserWarnings.push(dialog.type());
    void dialog.accept();
  });

  await test.step('Online, the app keeps the offline pages and trip context', async () => {
    await expect(page.getByText(driver.plateNumber).first()).toBeVisible();
    await waitForTripPages(page);
    await waitForTripData(page);
  });

  await test.step('Offline, start a trip by tapping through the app', async () => {
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Start trip' }).click();
    await expect(page).toHaveURL(/\/m\/trips\/new$/);
    await expect(page.getByText(driver.plateNumber)).toBeVisible();
    await choose(page, /^Origin/);
    // Leaving asks once, then goes Home without the browser's own warning (TC-UI-12).
    await page.getByRole('link', { name: 'Cancel trip' }).click();
    await page.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page).toHaveURL(/\/m$/);
    await page.getByRole('link', { name: 'Start trip' }).click();
    await expect(page).toHaveURL(/\/m\/trips\/new$/);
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
    // Queued entries leave the form without a warning (TC-UI-12).
    expect(browserWarnings).toEqual([]);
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

for (const committed of [false, true]) {
  test(`reopens a frozen Start Trip ${committed ? 'after server commit' : 'before server receipt'} and settles its dependent End Trip`, async ({
    page,
    context,
    baseURL,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'Offline service-worker coverage runs on Chromium.',
    );
    test.skip(
      !process.env.PLAYWRIGHT_BASE_URL,
      'The offline cache needs a production build.',
    );
    test.slow();
    const driver = await seedDriver(baseURL, 'J11');
    await signInAsDriver(page, driver);
    // This test covers frozen outbox replay, not service-worker pre-caching.
    // Warm the forms through normal navigation so a slow background cache fill
    // cannot make the offline replay setup time out in CI.
    await page.goto('/m/trips/new');
    await page.goto('/m/trips/end');
    await page.goto('/m/outbox');
    await page.goto('/m');
    await waitForTripPages(page);
    await waitForTripData(page);
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Start trip' }).click();
    await choose(page, /^Origin/);
    await choose(page, /^Destination/);
    await next(page);
    await finishTrip(page, '1200.5');
    await page.getByRole('link', { name: /End trip/ }).click();
    await page.getByLabel(/^Odometer out/).fill('1250.5');
    await page
      .getByLabel('Photo of the odometer')
      .setInputFiles(photo('odometer-out.png'));
    const queueEnd = async () => {
      await page.getByRole('button', { name: 'End trip' }).click();
      await expect(
        page.getByRole('link', { name: '2 waiting to send' }),
      ).toBeVisible();
    };
    if (committed) await queueEnd();

    const first = Promise.withResolvers<{ key: string; body: unknown }>();
    const release = Promise.withResolvers<void>();
    const isStart = /\/api\/v1\/checklists$/;
    let startAttempts = 0;
    await context.route(isStart, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      startAttempts += 1;
      try {
        if (committed) expect((await route.fetch()).status()).toBe(201);
        first.resolve({
          key: route.request().headers()['idempotency-key'],
          body: route.request().postDataJSON(),
        });
        await release.promise;
        await route.abort().catch(() => {});
      } catch (error) {
        first.reject(error);
        await route.abort().catch(() => {});
      }
    });
    try {
      await context.setOffline(false);
      const original = await first.promise;
      const storedBeforeClose = await listTrips(page);
      expect(storedBeforeClose).toHaveLength(committed ? 1 : 0);
      if (committed)
        expect(storedBeforeClose[0]).toMatchObject({ status: 'OPEN' });
      expect(original.key).toBeTruthy();
      expect(original.body).toMatchObject({
        capturedAt: expect.any(String),
        odometerInPhotoId: expect.any(String),
      });
      if (!committed) await queueEnd();
      const observer = await context.newPage();
      await observer.goto('/m/outbox');
      const submitting = observer
        .getByRole('listitem')
        .filter({ hasText: 'Submitting record' });
      await expect(submitting).toBeVisible();
      await expect(
        submitting.getByRole('button', { name: 'Discard' }),
      ).toHaveCount(0);
      expect(startAttempts).toBe(1);
      await observer.close();
      await page.close();
      release.resolve();
      await context.unroute(isStart);
      const reopened = await context.newPage();
      const replay = reopened.waitForRequest(
        (request) => request.method() === 'POST' && isStart.test(request.url()),
      );
      const completion = reopened.waitForRequest(
        (request) =>
          request.method() === 'POST' &&
          /\/checklists\/[^/]+\/complete$/.test(request.url()),
      );
      await reopened.goto('/m/outbox');
      const resumed = await replay;
      expect(resumed.headers()['idempotency-key']).toBe(original.key);
      expect(resumed.postDataJSON()).toEqual(original.body);
      const completed = await completion;
      await expect(reopened.getByText('Nothing waiting')).toBeVisible();
      const trips = await listTrips(reopened);
      expect(trips).toHaveLength(1);
      expect(trips[0]).toMatchObject({
        status: 'COMPLETED',
        odometerIn: '1200.5',
        odometerOut: '1250.5',
      });
      expect(completed.url()).toContain(`/checklists/${trips[0].id}/complete`);
      if (committed) {
        expect(trips[0].id).toBe(storedBeforeClose[0].id);
        const editor = await context.newPage();
        await editor.goto('/m');
        await waitForTripPages(editor);
        const prepareDraft = async (
          startReading: string,
          endReading: string,
        ) => {
          await context.setOffline(true);
          await editor.getByRole('link', { name: 'Start trip' }).click();
          await choose(editor, /^Origin/);
          await choose(editor, /^Destination/);
          await next(editor);
          await finishTrip(editor, startReading);
          await editor.getByRole('link', { name: /End trip/ }).click();
          await editor.getByLabel(/^Odometer out/).fill(endReading);
          await editor
            .getByLabel('Photo of the odometer')
            .setInputFiles(photo('late-end.png'));
          await expect(editor.getByText('Saved on this phone')).toBeVisible();
        };
        await test.step('an already open end form uses the start that settled while it was open', async () => {
          await prepareDraft('1300.5', '1350.5');
          await expect(
            reopened.getByRole('button', { name: 'Discard', exact: true }),
          ).toBeVisible();
          await context.setOffline(false);
          await expect(reopened.getByText('Nothing waiting')).toBeVisible();
          const [start] = (await listTrips(reopened)).filter(
            ({ status }) => status === 'OPEN',
          );
          expect(start.odometerIn).toBe('1300.5');
          const end = editor.waitForResponse(
            (response) =>
              response.request().method() === 'POST' &&
              response.url().endsWith(`/checklists/${start.id}/complete`),
          );
          await editor.getByRole('button', { name: 'End trip' }).click();
          expect((await end).status()).toBe(200);
          await expect(reopened.getByText('Nothing waiting')).toBeVisible();
          expect(
            (await listTrips(reopened)).find(({ id }) => id === start.id),
          ).toMatchObject({ status: 'COMPLETED', odometerOut: '1350.5' });
        });
        await test.step('a discarded start leaves the open end draft available for office recovery', async () => {
          await editor.goto('/m');
          await prepareDraft('1400.5', '1450.5');
          await reopened
            .getByRole('button', { name: 'Discard', exact: true })
            .click();
          await reopened
            .getByRole('alertdialog')
            .getByRole('button', { name: 'Discard', exact: true })
            .click();
          await expect(reopened.getByText('Nothing waiting')).toBeVisible();
          await editor.getByRole('button', { name: 'End trip' }).click();
          await expect(
            editor.getByText(/The start was removed from the Outbox/),
          ).toBeVisible();
          await expect(editor.getByLabel(/^Odometer out/)).toHaveValue(
            '1450.5',
          );
          await expect(editor.getByText('Saved on this phone')).toBeVisible();
          expect(await queuedEntries(reopened)).toEqual([]);
          await context.setOffline(false);
          expect(await listTrips(reopened)).toHaveLength(2);
        });
      }
    } finally {
      release.resolve();
      await context.unroute(isStart);
    }
  });
}
