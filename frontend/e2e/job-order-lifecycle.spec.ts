import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { photo } from './driver-fixtures';

// The workflow seeds the role accounts with admin.test's password; fleet.test can approve.
const password = process.env.SEED_ADMIN_PASSWORD ?? '';
const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';

function manilaToday(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
}

async function login(
  api: APIRequestContext,
  baseURL: string | undefined,
  username: string,
) {
  const response = await api.post(API + '/auth/login', {
    headers: { Origin: new URL(baseURL ?? 'http://localhost:3000').origin },
    data: { username, password },
  });
  expect(response.status()).toBe(200);
  const { data } = (await response.json()) as { data: { csrfToken: string } };
  return { 'X-CSRF-Token': data.csrfToken };
}

async function dataOf<T>(response: {
  status: () => number;
  json: () => Promise<unknown>;
}): Promise<T> {
  expect(response.status()).toBeLessThan(300);
  return ((await response.json()) as { data: T }).data;
}

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map(({ id, impact }) => ({ id, impact }))).toEqual([]);
}

/**
 * A Company vehicle (Fleet Officer) and a stocked part (Maintenance Officer).
 * fleet.test signs in once, in the approver context, to stay under the
 * per-username login limit shared with the other seeded specs.
 */
async function seed(page: Page, approver: Page, baseURL: string | undefined) {
  const fleet = await login(approver.request, baseURL, 'fleet.test');
  const lookup = async (type: string) => {
    const rows = await dataOf<{ id: string }[]>(
      await approver.request.get(
        `${API}/lookups?type=${type}&isActive=true&pageSize=1`,
      ),
    );
    return rows[0].id;
  };
  const plateNumber = 'J3 ' + randomBytes(3).toString('hex').toUpperCase();
  const vehicle = await dataOf<{ id: string }>(
    await approver.request.post(API + '/vehicles', {
      headers: fleet,
      data: {
        ownership: 'COMPANY',
        plateNumber,
        brand: 'Isuzu',
        model: 'Elf',
        companyId: await lookup('VEHICLE_COMPANY'),
        categoryId: await lookup('VEHICLE_CATEGORY'),
      },
    }),
  );
  const maintenance = await login(page.request, baseURL, 'maintenance.test');
  const part = await dataOf<{ id: string; code: string; name: string }>(
    await page.request.post(API + '/spare-parts', {
      headers: maintenance,
      data: {
        name: 'J3 brake pad ' + randomBytes(3).toString('hex'),
        unit: 'SET',
        source: 'PURCHASED',
        condition: 'NEW',
      },
    }),
  );
  await dataOf(
    await page.request.post(API + '/stock-movements', {
      headers: maintenance,
      data: {
        type: 'RECEIVED',
        sparePartId: part.id,
        movementDate: manilaToday(),
        quantity: '5',
        unitPrice: '450.00',
      },
    }),
  );
  return { vehicle: { ...vehicle, plateNumber }, part };
}

test('J3 runs a job order from request to completion with stock, receipt, and PDF', async ({
  page,
  browser,
  baseURL,
}) => {
  const context = await browser.newContext();
  const approver = await context.newPage();
  const { vehicle, part } = await seed(page, approver, baseURL);
  let orderUrl = '';
  let number = '';

  await test.step('create with a stock part and submit', async () => {
    await page.goto(`/job-orders/new?vehicleId=${vehicle.id}`);
    await page.getByLabel('Complaint').fill('J3 brakes squeal');
    await page.getByRole('button', { name: 'Add material' }).click();
    const line = page.getByRole('group', { name: 'Material line 1' });
    await line.getByRole('button', { name: /^Spare part/ }).click();
    await page.getByPlaceholder('Search…').fill(part.name);
    await page
      .getByRole('option', { name: `${part.code} · ${part.name}` })
      .click();
    await expect(line.getByLabel('Unit price (PHP)')).toHaveValue('450.00');
    await line.getByLabel('Quantity').fill('2');
    await page.getByRole('button', { name: 'Create job order' }).click();
    await expect(page).toHaveURL(/\/job-orders\/[0-9a-f-]{36}$/);
    orderUrl = new URL(page.url()).pathname;
    number =
      (await page.getByRole('heading', { level: 1 }).textContent()) ?? '';
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page.locator('[aria-current="step"]')).toHaveText(
      'For approval',
    );
    await expect(page.getByRole('button', { name: 'Approve' })).toBeHidden();
  });

  await test.step('a second user approves', async () => {
    await approver.goto('/job-orders?awaitingMyApproval=true');
    await approver.getByRole('link', { name: number }).click();
    await expect(approver).toHaveURL((url) => url.pathname === orderUrl);
    await approver.getByRole('button', { name: 'Approve' }).click();
    await expect(approver.locator('[aria-current="step"]')).toHaveText(
      'Approved',
    );
    await context.close();
  });

  await test.step('start: the vehicle goes Under repair', async () => {
    await page.reload();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Start work' });
    await dialog.getByRole('button', { name: 'Start work' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('[aria-current="step"]')).toHaveText(
      'In progress',
    );
    const status = await dataOf<{ status: string }>(
      await page.request.get(`${API}/vehicles/${vehicle.id}`),
    );
    expect(status.status).toBe('UNDER_REPAIR');
  });

  await test.step('complete: parts are issued from stock', async () => {
    await page.getByRole('button', { name: 'Complete', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Complete job order' });
    await expect(dialog).toContainText(part.code);
    await dialog.getByRole('button', { name: 'Complete job order' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('[aria-current="step"]')).toHaveCount(0);
    const completed = await dataOf<{ status: string }>(
      await page.request.get(`${API}${orderUrl}`),
    );
    expect(completed.status).toBe('COMPLETED');
    await expect(page.getByRole('link', { name: 'Edit' })).toBeHidden();
    const stocked = await dataOf<{ currentStock: string }>(
      await page.request.get(`${API}/spare-parts/${part.id}`),
    );
    expect(stocked.currentStock).toBe('3.00');
    const after = await dataOf<{ status: string }>(
      await page.request.get(`${API}/vehicles/${vehicle.id}`),
    );
    expect(after.status).not.toBe('UNDER_REPAIR');
  });

  await test.step('preview and download a receipt, then verify the print PDF', async () => {
    await page
      .getByLabel('Receipt files')
      .setInputFiles(photo('j3-receipt.png'));
    await page.getByRole('button', { name: 'View receipt' }).click();
    // The upload field converts photos to JPEG before storing the attachment.
    const preview = page.getByRole('dialog', { name: 'j3-receipt.jpg' });
    const image = preview.getByRole('img', { name: 'j3-receipt.jpg' });
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => element.naturalWidth),
      )
      .toBeGreaterThan(0);
    await preview.getByRole('button', { name: 'Close' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Download', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('j3-receipt.jpg');
    const pdf = await page.request.get(`${API}${orderUrl}/pdf`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toContain('application/pdf');
    await checkAccessibility(page);
  });
});
