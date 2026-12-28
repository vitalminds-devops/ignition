import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { checkAccessibility } from './accessibility';
import { FLEET_SESSION } from './driver-fixtures';

// Signed in once by role-sessions.setup.ts, to stay under the API's sign-in limits.
test.use({ storageState: FLEET_SESSION });
// CI serves the API on the same origin; local dev runs can point at the API directly.
const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';
const DAY_MS = 86_400_000;

function manilaDay(offsetDays: number): string {
  const manila = new Date(Date.now() + 8 * 3_600_000 + offsetDays * DAY_MS);
  return manila.toISOString().slice(0, 10);
}

/** A Company vehicle with one fill-up at 1,000 km yesterday, created as the Fleet Officer. */
async function seedVehicle(api: APIRequestContext, csrf: string) {
  const headers = { 'X-CSRF-Token': csrf };
  const lookup = async (type: string) => {
    const response = await api.get(
      `${API}/lookups?type=${type}&isActive=true&pageSize=1`,
    );
    const { data } = (await response.json()) as { data: { id: string }[] };
    expect(data, `an active ${type} lookup is seeded`).toHaveLength(1);
    return data[0].id;
  };
  const plateNumber = 'J4 ' + randomBytes(3).toString('hex').toUpperCase();
  const vehicle = await api.post(API + '/vehicles', {
    headers,
    data: {
      ownership: 'COMPANY',
      plateNumber,
      brand: 'Toyota',
      model: 'Hilux',
      companyId: await lookup('VEHICLE_COMPANY'),
      categoryId: await lookup('VEHICLE_CATEGORY'),
    },
  });
  expect(vehicle.status()).toBe(201);
  const { data } = (await vehicle.json()) as { data: { id: string } };
  const fill = await api.post(API + '/fuel-entries', {
    headers,
    data: {
      purchaseDate: manilaDay(-1),
      consumerType: 'VEHICLE',
      vehicleId: data.id,
      odometer: '1000.0',
      poNumber: 'PO-J4-FIRST',
      poAmount: '1000.00',
      actualAmount: '1000.00',
      liters: '20.000',
      fuelStationId: await lookup('FUEL_STATION'),
      departmentId: await lookup('DEPARTMENT'),
      siteAreaId: await lookup('SITE_AREA'),
    },
  });
  expect(fill.status()).toBe(201);
  return { id: data.id, plateNumber };
}

async function choose(page: Page, label: RegExp, option?: string) {
  const dialog = page.getByRole('dialog', { name: 'New fuel entry' });
  const trigger = dialog.getByRole('button', { name: label });
  // Pickers stay disabled until their options load.
  await expect(trigger).toBeEnabled();
  await trigger.click();
  const search = page.getByPlaceholder('Search…');
  if (option) await search.fill(option);
  const first = page
    .getByRole('option', option ? { name: new RegExp(option) } : undefined)
    .first();
  // Wait until the wanted option is highlighted, then choose it with Enter so a
  // re-rendering list can't swallow a pointer click.
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await search.press('Enter');
  await expect(search).toBeHidden();
}

test('J4 records fuel with an odometer jump confirmation, then adds the invoice', async ({
  page,
}) => {
  const me = await page.request.get(API + '/auth/me');
  const { csrfToken } = ((await me.json()) as { data: { csrfToken: string } })
    .data;
  const { id: vehicleId, plateNumber: plate } = await seedVehicle(
    page.request,
    csrfToken,
  );
  const poNumber = 'PO-J4-' + randomBytes(3).toString('hex').toUpperCase();

  await test.step('fill the New fuel entry Dialog for the vehicle', async () => {
    await page.goto('/fuel');
    await page.getByRole('button', { name: 'New entry' }).click();
    const dialog = page.getByRole('dialog', { name: 'New fuel entry' });
    await choose(page, /^Vehicle/, plate);
    await expect(
      dialog.getByText('Last fuel odometer: 1,000 km'),
    ).toBeVisible();
    await dialog.getByLabel('Odometer (km)').fill('3500');
    await dialog.getByLabel('PO number').fill(poNumber);
    const poAmount = dialog.getByRole('textbox', { name: 'PO amount (PHP)' });
    await poAmount.fill('10000000000000000.00');
    await dialog
      .getByRole('textbox', { name: 'Actual amount (PHP)' })
      .fill('1985.40');
    await dialog.getByRole('textbox', { name: 'Liters' }).fill('38.25');
    await expect(dialog.getByText('₱51.91 per liter')).toBeVisible();
    await dialog.getByRole('combobox', { name: 'Fuel station' }).click();
    await page.getByRole('option').first().click();
    await choose(page, /^Department/);
    await choose(page, /^Site area/);
    const save = dialog.getByRole('button', { name: 'Record fuel' });
    await save.click();
    await expect(poAmount).toBeFocused();
    await expect(poAmount).toHaveAttribute('aria-invalid', 'true');
    await expect(poAmount).toHaveValue('10000000000000000.00');
    await expect(dialog.getByLabel('PO number')).toHaveValue(poNumber);
    await poAmount.fill('9999999999999999.99');
    await checkAccessibility(page);
    await save.click();
  });

  await test.step('confirm the 2,500 km jump and save once', async () => {
    const review = page.getByRole('alertdialog', { name: 'Review warnings' });
    await expect(review).toContainText('more than 2,000 km');
    await checkAccessibility(page);
    const accepted = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.endsWith('/fuel-entries'),
    );
    await review.getByRole('button', { name: 'Confirm and save' }).click();
    const saved = await accepted;
    expect(saved.status()).toBe(201);
    expect(saved.request().postDataJSON()).toMatchObject({
      poAmount: '9999999999999999.99',
      confirmWarnings: expect.arrayContaining(['ODOMETER_JUMP']),
    });
    await expect(
      page.getByRole('dialog', { name: 'New fuel entry' }),
    ).toBeHidden();
    const row = page.getByRole('row').filter({ hasText: poNumber });
    await expect(row).toHaveCount(1);
    await expect(row.getByText('Missing')).toBeVisible();
    await expect(row.getByText('₱51.91')).toBeVisible();
  });

  await test.step('add the sales invoice from the row menu', async () => {
    await page.getByRole('switch', { name: 'Missing invoice' }).click();
    // Let the filtered list finish loading so the menu isn't closed by a re-render.
    await expect(page).toHaveURL(
      (url) => url.searchParams.get('missingInvoice') === 'true',
    );
    await expect(page.locator('table[aria-busy="true"]')).toHaveCount(0);
    const row = page.getByRole('row').filter({ hasText: poNumber });
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: /^Actions for / }).click();
    const addInvoice = page.getByRole('menuitem', { name: 'Add invoice' });
    await expect(addInvoice).toBeVisible();
    await addInvoice.click();
    const dialog = page.getByRole('dialog', { name: 'Add invoice' });
    await dialog.getByLabel('Sales invoice').fill('SI-J4-001');
    await checkAccessibility(page);
    await dialog.getByRole('button', { name: 'Add invoice' }).click();
    await expect(dialog).toBeHidden();
    // It leaves the Missing invoice filter (AC-15.1).
    await expect(
      page.getByRole('row').filter({ hasText: poNumber }),
    ).toHaveCount(0);
  });

  await test.step('the vehicle page and its fuel chart are accessible (TC-UI-11)', async () => {
    await page.goto('/vehicles/' + vehicleId);
    await expect(page.locator('figure svg.recharts-surface')).toBeVisible();
    await checkAccessibility(page);
  });
});
