import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { checkAccessibility } from './accessibility';
import { FLEET_SESSION, MAINTENANCE_SESSION, photo } from './driver-fixtures';

const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';
// The Maintenance Officer requests; fleet.test approves. Both sessions come from role-sessions.setup.ts.
test.use({ storageState: MAINTENANCE_SESSION });

function manilaToday(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
}

async function csrfHeaders(api: APIRequestContext) {
  const me = await api.get(API + '/auth/me');
  expect(me.status()).toBe(200);
  const { data } = (await me.json()) as { data: { csrfToken: string } };
  return { 'X-CSRF-Token': data.csrfToken };
}

async function dataOf<T>(response: {
  status: () => number;
  json: () => Promise<unknown>;
}): Promise<T> {
  expect(response.status()).toBeLessThan(300);
  return ((await response.json()) as { data: T }).data;
}

/**
 * A Company vehicle (Fleet Officer, in the approver context) and a stocked part (Maintenance Officer).
 */
async function seed(page: Page, approver: Page) {
  const fleet = await csrfHeaders(approver.request);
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
  const maintenance = await csrfHeaders(page.request);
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
}) => {
  const context = await browser.newContext({ storageState: FLEET_SESSION });
  const approver = await context.newPage();
  const { vehicle, part } = await seed(page, approver);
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
    await expect(page.getByRole('listbox')).toBeHidden();
    await expect(line.getByLabel('Unit price (PHP)')).toHaveValue('450.00');
    await line.getByLabel('Quantity').fill('2');
    await expect(line.getByLabel('Line 1 total')).toHaveText('₱900.00');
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
    const waiting = approver.getByRole('link', { name: number });
    await expect(waiting).toBeVisible();
    await checkAccessibility(approver);
    await waiting.click();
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
    // On a phone the materials table scrolls, so the keyboard must reach it (TC-UI-11).
    await page.setViewportSize({ width: 390, height: 844 });
    await checkAccessibility(page);
  });
});
