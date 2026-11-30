import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { randomBytes } from 'node:crypto';

async function choose(dialog: Locator, label: string, option: string) {
  await dialog.getByRole('combobox', { name: label }).click();
  await dialog
    .page()
    .getByRole('option', { name: option, exact: true })
    .click();
}

test('creates a spare part, records stock, and shows vehicle movements', async ({
  page,
  baseURL,
}) => {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { Origin: new URL(baseURL ?? 'http://localhost:3000').origin },
    data: {
      username: 'maintenance.test',
      password: process.env.SEED_ADMIN_PASSWORD ?? '',
    },
  });
  expect(login.status()).toBe(200);
  const {
    data: { csrfToken },
  } = (await login.json()) as { data: { csrfToken: string } };
  const name = 'Stock test ' + randomBytes(4).toString('hex');
  await page.goto('/spare-parts/new');
  await expect(page).toHaveURL('/spare-parts');
  await expect(
    page
      .locator('table:not([aria-busy="true"])')
      .or(page.getByText('No records found')),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New spare part' }).click();
  const create = page.getByRole('dialog', { name: 'New spare part' });
  await create.getByLabel('Name', { exact: true }).fill(name);
  await choose(create, 'Unit', 'Liter');
  await choose(create, 'Source', 'Purchased');
  await choose(create, 'Condition', 'New');
  await create.getByLabel('Minimum stock').fill('1.00');
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/v1/spare-parts',
  );
  await create.getByRole('button', { name: 'Add spare part' }).click();
  expect((await created).status()).toBe(201);
  await expect(create).toBeHidden();
  await page.getByRole('switch', { name: 'Low stock' }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('lowStock') === 'true',
  );
  await page
    .getByRole('row')
    .filter({ hasText: name })
    .getByRole('link')
    .click();
  await page.getByRole('button', { name: 'Edit details' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit spare part' });
  await edit.getByLabel(/^Remarks/).fill('Browser test part');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByText('Browser test part')).toBeVisible();

  const openMovement = async (tab: string) => {
    await page.getByRole('button', { name: 'Record movement' }).click();
    const dialog = page.getByRole('dialog', { name: 'Record movement' });
    await dialog.getByRole('tab', { name: tab, exact: true }).click();
    return { dialog, panel: dialog.getByRole('tabpanel', { name: tab }) };
  };
  const saveMovement = async (dialog: Locator, kind: string) => {
    await dialog.getByRole('button', { name: 'Save movement' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('row').filter({ hasText: kind })).toBeVisible();
  };
  const receive = await openMovement('Receive');
  await receive.panel.getByLabel('Quantity', { exact: true }).fill('4.25');
  await receive.panel.getByLabel('Unit price').fill('10.00');
  await saveMovement(receive.dialog, 'Received');

  const listing = await page.request.get('/api/v1/vehicles?q=TEST%20STOCK');
  expect(listing.ok()).toBe(true);
  const { data } = (await listing.json()) as {
    data: { id: string; plateNumber: string }[];
  };
  const vehicle = data.find(({ plateNumber }) => plateNumber === 'TEST STOCK');
  if (!vehicle) throw new Error('Missing CI vehicle fixture.');
  const order = await page.request.post('/api/v1/job-orders', {
    headers: {
      Origin: new URL(baseURL ?? 'http://localhost:3000').origin,
      'X-CSRF-Token': csrfToken,
    },
    data: {
      vehicleId: vehicle.id,
      serviceType: 'REPAIR',
      dateRequested: '2026-11-30',
      complaint: name,
    },
  });
  expect(order.status()).toBe(201);
  const {
    data: { number },
  } = (await order.json()) as { data: { number: string } };
  const issue = await openMovement('Issue');
  await issue.panel.getByLabel('Quantity', { exact: true }).fill('1.25');
  await issue.panel.getByRole('button', { name: 'Company vehicle' }).click();
  await page.getByRole('option', { name: 'TEST STOCK', exact: true }).click();
  await issue.panel
    .getByRole('button', { name: 'Job order (optional)' })
    .click();
  await page.getByRole('option', { name: number, exact: true }).click();
  await saveMovement(issue.dialog, 'Issued');
  await expect(
    page.getByRole('row').filter({ hasText: 'Issued' }),
  ).toContainText(number);

  const returned = await openMovement('Return');
  await returned.panel
    .getByRole('button', { name: 'Vehicle', exact: true })
    .click();
  await page
    .getByRole('option', { name: 'TEST STOCK · 1.25', exact: true })
    .click();
  await returned.panel.getByLabel('Quantity', { exact: true }).fill('0.50');
  await saveMovement(returned.dialog, 'Returned');

  const adjust = await openMovement('Adjust');
  await adjust.panel.getByLabel('Quantity change').fill('-0.25');
  await adjust.panel.getByLabel('Reason').fill('Test count correction');
  await saveMovement(adjust.dialog, 'Adjusted');

  await page.goto('/vehicles/' + vehicle.id + '?tab=parts');
  const ledger = page.getByRole('region', {
    name: 'Issued and returned parts',
  });
  const partRows = ledger.getByRole('row').filter({ hasText: name });
  await expect(partRows).toHaveCount(2);
  await expect(partRows.filter({ hasText: 'Issued' })).toBeVisible();
  await expect(partRows.filter({ hasText: 'Returned' })).toBeVisible();
});
