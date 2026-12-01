import { AxeBuilder } from '@axe-core/playwright';
import { devices, expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';

// The workflow seeds users.admin.test with admin.test's password; J1 changes only admin.test's.
const admin = process.env.SEED_USERS_ADMIN_USERNAME ?? 'users.admin.test';
const password = process.env.SEED_ADMIN_PASSWORD ?? '';
// CI serves the API on the same origin; local dev runs can point at the API directly.
const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';
// A 1×1 PNG, enough for a license image upload.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map(({ id, impact }) => ({ id, impact }))).toEqual([]);
}

async function signIn(page: Page, username: string, secret: string) {
  await page.goto('/login');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(secret);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** A driver record with no login yet, created through the API as the Admin. */
async function createDriverRecord(api: APIRequestContext, csrf: string) {
  const headers = { 'X-CSRF-Token': csrf };
  const image = async () => {
    const upload = await api.post(API + '/files', {
      headers,
      multipart: {
        category: 'LICENSE_IMAGE',
        file: { name: 'license.png', mimeType: 'image/png', buffer: PNG },
      },
    });
    expect(upload.status()).toBe(201);
    return ((await upload.json()) as { data: { id: string } }).data.id;
  };
  const id = randomBytes(3).toString('hex').toUpperCase();
  const lastName = 'Bonifacio ' + id;
  const response = await api.post(API + '/drivers', {
    headers,
    data: {
      firstName: 'Andres',
      lastName,
      birthdate: '1991-11-30',
      contactNumber: '09171234567',
      licenseNumber: 'J9-' + id,
      licenseType: 'PROFESSIONAL',
      licenseIssuedOn: '2024-01-10',
      licenseExpiresOn: '2034-01-10',
      licenseFrontFileId: await image(),
      licenseBackFileId: await image(),
    },
  });
  expect(response.status()).toBe(201);
  return { name: 'Andres ' + lastName, username: 'j9.' + id.toLowerCase() };
}

test('J9 Admin creates a Driver login; the driver signs in on a phone and lands on /m', async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, admin, password);
  await expect(page).not.toHaveURL(/\/login/);
  const me = await page.request.get(API + '/auth/me');
  const { csrfToken } = ((await me.json()) as { data: { csrfToken: string } })
    .data;
  const driver = await createDriverRecord(page.request, csrfToken);
  let temporaryPassword = '';

  await test.step('create the Driver login linked to the driver record', async () => {
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Add user' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add user' });
    await dialog.getByLabel('First name').fill('Andres');
    await dialog.getByLabel('Last name').fill('Bonifacio');
    await dialog.getByLabel('Username').fill(driver.username);
    await dialog.getByRole('combobox', { name: 'Role' }).click();
    await page.getByRole('option', { name: 'Driver' }).click();
    await expect(
      dialog.getByRole('switch', { name: 'Can approve job orders' }),
    ).toBeDisabled();
    await dialog.getByRole('button', { name: /^Linked driver/ }).click();
    await page
      .getByRole('combobox', { name: 'Linked driver', exact: true })
      .fill(driver.name);
    await page.getByRole('option', { name: driver.name }).click();
    await dialog.getByRole('button', { name: 'Generate' }).click();
    await checkAccessibility(page);
    await dialog.getByRole('button', { name: 'Create user' }).click();

    const created = page.getByRole('dialog', { name: 'User created' });
    temporaryPassword = await created
      .getByLabel('Temporary password')
      .inputValue();
    expect(temporaryPassword).not.toBe('');
    await created.getByRole('button', { name: 'Done' }).click();
  });

  const phone = await browser.newContext({
    ...devices['Pixel 7'],
    baseURL,
    ignoreHTTPSErrors: baseURL === 'https://127.0.0.1:3443',
  });
  const driverPage = await phone.newPage();

  await test.step('the driver changes the temporary password and lands on /m', async () => {
    await signIn(driverPage, driver.username, temporaryPassword);
    await expect(driverPage).toHaveURL(/\/change-password/);
    const newPassword = randomBytes(24).toString('hex');
    await driverPage
      .getByLabel('Current password', { exact: true })
      .fill(temporaryPassword);
    await driverPage
      .getByLabel('New password', { exact: true })
      .fill(newPassword);
    await driverPage
      .getByLabel('Confirm new password', { exact: true })
      .fill(newPassword);
    await driverPage.getByRole('button', { name: 'Save password' }).click();
    await expect(driverPage).toHaveURL(/\/m$/);
    await expect(
      driverPage.getByRole('heading', { name: 'Home' }),
    ).toBeVisible();
    await checkAccessibility(driverPage);
  });

  await test.step('office pages send the driver back to /m', async () => {
    await driverPage.goto('/dashboard');
    await expect(driverPage).toHaveURL(/\/m$/);
    await driverPage.goto('/admin/users');
    await expect(driverPage).toHaveURL(/\/m$/);
  });

  await phone.close();
});
