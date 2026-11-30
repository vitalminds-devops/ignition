import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';

// The workflow seeds the role accounts with the same password as admin.test.
const password = process.env.SEED_ADMIN_PASSWORD ?? '';
const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';

async function login(
  page: Page,
  baseURL: string | undefined,
  username: string,
) {
  const response = await page.request.post(API + '/auth/login', {
    headers: { Origin: new URL(baseURL ?? 'http://localhost:3000').origin },
    data: { username, password },
  });
  expect(response.status()).toBe(200);
  const { data } = (await response.json()) as { data: { csrfToken: string } };
  return data.csrfToken;
}

/** A Company vehicle created as the Fleet Officer. */
async function seedVehicle(api: APIRequestContext, csrf: string) {
  const lookup = async (type: string) => {
    const response = await api.get(
      `${API}/lookups?type=${type}&isActive=true&pageSize=1`,
    );
    const { data } = (await response.json()) as { data: { id: string }[] };
    expect(data, `an active ${type} lookup is seeded`).toHaveLength(1);
    return data[0].id;
  };
  const plateNumber = 'JO ' + randomBytes(3).toString('hex').toUpperCase();
  const vehicle = await api.post(API + '/vehicles', {
    headers: { 'X-CSRF-Token': csrf },
    data: {
      ownership: 'COMPANY',
      plateNumber,
      brand: 'Isuzu',
      model: 'Elf',
      companyId: await lookup('VEHICLE_COMPANY'),
      categoryId: await lookup('VEHICLE_CATEGORY'),
    },
  });
  expect(vehicle.status()).toBe(201);
  const { data } = (await vehicle.json()) as { data: { id: string } };
  return { id: data.id, plateNumber };
}

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map(({ id, impact }) => ({ id, impact }))).toEqual([]);
}

test('creates a job order with materials, edits it, and finds it in the list', async ({
  page,
  baseURL,
}) => {
  const fleetCsrf = await login(page, baseURL, 'fleet.test');
  const vehicle = await seedVehicle(page.request, fleetCsrf);
  await login(page, baseURL, 'maintenance.test');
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
  await checkAccessibility(page);
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname.endsWith('/job-orders'),
  );
  await page.getByRole('button', { name: 'Create job order' }).click();
  expect((await created).status()).toBe(201);
  await expect(page).toHaveURL(/\/job-orders\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Draft', { exact: true })).toBeVisible();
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
