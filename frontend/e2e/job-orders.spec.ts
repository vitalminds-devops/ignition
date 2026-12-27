import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { checkAccessibility } from './accessibility';
import { FLEET_SESSION, MAINTENANCE_SESSION } from './driver-fixtures';

const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';
// Signed in once by role-sessions.setup.ts, to stay under the API's sign-in limits.
test.use({ storageState: MAINTENANCE_SESSION });

test('creates a job order with materials, edits it, and finds it in the list', async ({
  page,
}) => {
  // The workflow seeds TEST STOCK; using it keeps fleet.test under its login limit.
  const listing = await page.request.get(API + '/vehicles?pageSize=100');
  const { data } = (await listing.json()) as {
    data: { id: string; plateNumber: string }[];
  };
  const vehicle = data.find(({ plateNumber }) => plateNumber === 'TEST STOCK');
  if (!vehicle)
    throw new Error('The TEST STOCK vehicle is seeded by the workflow.');
  const complaint = 'Brake noise ' + randomBytes(4).toString('hex');

  await page.goto(`/job-orders/new?vehicleId=${vehicle.id}`);
  await expect(page.getByRole('button', { name: /^Vehicle/ })).toContainText(
    vehicle.plateNumber,
  );
  await page.getByLabel('Complaint').fill(complaint);
  await page.getByRole('button', { name: 'Add material' }).click();
  const line = page.getByRole('group', { name: 'Material line 1' });
  await line.getByLabel('Material').fill('Brake pads');
  await line.getByLabel('Quantity').fill('2');
  await line.getByLabel('Unit', { exact: true }).fill('Set');
  await line.getByLabel('Unit price (PHP)').fill('1250.50');
  await expect(line.getByLabel('Line 1 total')).toHaveText('₱2,501.00');
  const create = page.getByRole('button', { name: 'Create job order' });
  const draftOtherCost = page.getByLabel(/^Other cost/);
  await draftOtherCost.fill('9999999999997499.00');
  await create.click();
  await expect(
    page.getByLabel('Materials and cost', { exact: true }),
  ).toBeFocused();
  await expect(
    page.getByText('Order total exceeds ₱9,999,999,999,999,999.99.'),
  ).toBeVisible();
  await expect(draftOtherCost).toHaveValue('9999999999997499.00');
  await expect(line.getByLabel('Material')).toHaveValue('Brake pads');
  await draftOtherCost.fill('9999999999997498.99');
  await checkAccessibility(page);
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname.endsWith('/job-orders'),
  );
  await create.click();
  const saved = await created;
  expect(saved.status()).toBe(201);
  expect(await saved.json()).toMatchObject({
    data: { totalCost: { amount: '9999999999999999.99' } },
  });
  await expect(page).toHaveURL(/\/job-orders\/[0-9a-f-]{36}$/);
  await expect(page.locator('[aria-current="step"]')).toHaveText('Draft');
  const number =
    (await page.getByRole('heading', { level: 1 }).textContent()) ?? '';
  expect(number).toMatch(/^JO-\d{4}-\d{4}$/);

  await page.getByRole('link', { name: 'Edit' }).click();
  const otherCost = page.getByLabel(/^Other cost/);
  await otherCost.fill('100');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL(/\/job-orders\/[0-9a-f-]{36}$/);
  await expect(page.getByText('₱2,601.00').first()).toBeVisible();

  await page.goto('/job-orders');
  await page.getByLabel('Search number or complaint').fill(number);
  await page.getByLabel('Search number or complaint').press('Enter');
  const row = page.getByRole('row').filter({ hasText: number });
  await expect(row).toContainText(vehicle.plateNumber);
  await expect(row).toContainText('₱2,601.00');
  await page.getByRole('button', { name: 'Draft', exact: true }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('status') === 'DRAFT',
  );
  await expect(row).toBeVisible();
  await checkAccessibility(page);
});

test('saves an open job order only for the person who opened it (TC-CSRF-02)', async ({
  page,
  context,
}) => {
  const listing = await page.request.get(API + '/vehicles?pageSize=100');
  const { data } = (await listing.json()) as {
    data: { id: string; plateNumber: string }[];
  };
  const vehicle = data.find(({ plateNumber }) => plateNumber === 'TEST STOCK');
  if (!vehicle)
    throw new Error('The TEST STOCK vehicle is seeded by the workflow.');
  const complaint = 'New sign-in ' + randomBytes(4).toString('hex');
  await page.goto(`/job-orders/new?vehicleId=${vehicle.id}`);
  await expect(page.getByRole('button', { name: /^Vehicle/ })).toContainText(
    vehicle.plateNumber,
  );
  await page.getByLabel('Complaint').fill(complaint);
  const create = page.getByRole('button', { name: 'Create job order' });
  const orders = async () => {
    const found = await page.request.get(
      API + '/job-orders?q=' + encodeURIComponent(complaint),
    );
    return ((await found.json()) as { data: unknown[] }).data;
  };

  await test.step('someone else signs in: nothing is saved and the text stays', async () => {
    const { cookies } = JSON.parse(readFileSync(FLEET_SESSION, 'utf8')) as {
      cookies: Parameters<typeof context.addCookies>[0];
    };
    await context.addCookies(cookies);
    await create.click();
    await expect(
      page.getByText(/Someone else is signed in now/).first(),
    ).toBeVisible();
    await expect(page.getByLabel('Complaint')).toHaveValue(complaint);
  });

  await test.step('the same person signs in again in another tab: it saves once', async () => {
    await context.clearCookies();
    const tab = await context.newPage();
    await tab.goto('/login');
    await tab.getByLabel('Username').fill('maintenance.test');
    await tab
      .getByLabel('Password', { exact: true })
      .fill(process.env.SEED_ADMIN_PASSWORD ?? '');
    await tab.getByRole('button', { name: 'Sign in' }).click();
    await expect(tab).toHaveURL('/dashboard');
    await tab.close();
    expect(await orders()).toHaveLength(0);
    await create.click();
    await expect(page).toHaveURL(/\/job-orders\/[0-9a-f-]{36}$/);
    await expect(page.getByText(complaint).first()).toBeVisible();
    expect(await orders()).toHaveLength(1);
  });
});
