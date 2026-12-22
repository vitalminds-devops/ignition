import { devices, expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { checkAccessibility } from './accessibility';
import { chooseDate } from './date-picker';
import { ADMIN_SESSION } from './driver-fixtures';
import { tutorialDialog } from './tutorials';

// The Admin is signed in once by role-sessions.setup.ts; only the new driver signs in here.
test.use({ storageState: ADMIN_SESSION });
// CI serves the API on the same origin; local dev runs can point at the API directly.
const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';
// A 1×1 PNG, enough for a license image upload.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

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
  const created = (await response.json()) as { data: { id: string } };
  return {
    id: created.data.id,
    lastName,
    username: 'j9.' + id.toLowerCase(),
  };
}

test('J9 Admin renews a license and creates a Driver login from the driver record; the driver signs in on a phone and lands on /m', async ({
  page,
  browser,
  baseURL,
}) => {
  const me = await page.request.get(API + '/auth/me');
  const { csrfToken } = ((await me.json()) as { data: { csrfToken: string } })
    .data;
  const driver = await createDriverRecord(page.request, csrfToken);
  let temporaryPassword = '';

  await test.step('add a renewed license from the License history (US-47)', async () => {
    await page.goto('/drivers/' + driver.id);
    await page.getByRole('button', { name: 'Add renewed license' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add renewed license' });
    // The renewal tutorial opens on first use; its own unit tests cover the steps.
    await tutorialDialog(page)
      .getByRole('button', { name: 'Close tutorial' })
      .click();
    await chooseDate(page, 'Expires on', '2039-01-10');
    for (const side of ['front', 'back'] as const)
      await dialog
        .getByLabel('License ' + side, { exact: true })
        .setInputFiles({
          name: side + '.png',
          mimeType: 'image/png',
          buffer: PNG,
        });
    await expect(dialog.getByText('back.png')).toBeVisible();
    await checkAccessibility(page);
    await dialog.getByRole('button', { name: 'Add license' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Valid to 10 Jan 2039')).toBeVisible();
    await expect(
      page.getByRole('listitem', { name: /^License expiring/ }),
    ).toHaveCount(2);
  });

  await test.step('create the Driver login from the driver record (AC-25.6, AC-03.8)', async () => {
    await page.goto('/drivers/' + driver.id);
    await expect(page.getByText('No login')).toBeVisible();
    await page.getByRole('button', { name: 'Create login' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add user' });
    await expect(dialog.getByRole('combobox', { name: 'Role' })).toHaveText(
      'Driver',
    );
    await expect(
      dialog.getByRole('button', { name: /^Driver record/ }),
    ).toContainText(driver.lastName);
    await expect(dialog.getByLabel('First name')).toHaveValue('Andres');
    await expect(dialog.getByLabel('Last name')).toHaveValue(driver.lastName);
    await expect(
      dialog.getByRole('switch', { name: 'Can approve job orders' }),
    ).toBeDisabled();
    await dialog.getByLabel('Username').fill(driver.username);
    await dialog.getByRole('button', { name: 'Generate' }).click();
    await checkAccessibility(page);
    await dialog.getByRole('button', { name: 'Create user' }).click();

    const created = page.getByRole('dialog', { name: 'User created' });
    temporaryPassword = await created
      .getByLabel('Temporary password')
      .inputValue();
    expect(temporaryPassword).not.toBe('');
    await created.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText('Has login')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Create login' }),
    ).toHaveCount(0);
  });

  const phoneProfile = {
    chromium: devices['Pixel 7'],
    firefox: { viewport: devices['Pixel 7'].viewport },
    webkit: devices['iPhone 14'],
  }[browser.browserType().name()];
  const phone = await browser.newContext({
    ...phoneProfile,
    // Otherwise the phone inherits the Admin session from test.use.
    storageState: { cookies: [], origins: [] },
    baseURL,
    ignoreHTTPSErrors: baseURL === 'https://127.0.0.1:3443',
  });
  // On the iPhone profile, the install card's tip can open before Home's (#312); its unit tests cover it.
  await phone.addInitScript(() => {
    localStorage.setItem('ignition:ios-install-dismissed', '1');
  });
  const driverPage = await phone.newPage();

  await test.step('the driver changes the temporary password and lands on /m', async () => {
    await signIn(driverPage, driver.username, temporaryPassword);
    await expect(driverPage).toHaveURL(/\/change-password/);
    // TC-44.6: the required change shows its tutorial, which closes to the form.
    await expect(
      driverPage.getByRole('dialog', { name: 'Enter your current password' }),
    ).toContainText('Step 1 of 3');
    await driverPage.getByRole('button', { name: 'Close tutorial' }).click();
    await driverPage.getByRole('button', { name: 'Take a tour' }).click();
    await expect(
      driverPage.getByRole('dialog', { name: 'Enter your current password' }),
    ).toContainText('Step 1 of 3');
    await driverPage.keyboard.press('Escape');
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
    // TC-44.3: a new driver's first Home shows its tutorial; its blur hides the page until closed.
    await expect(
      driverPage.getByRole('dialog', { name: 'See your assigned vehicle' }),
    ).toBeVisible();
    await driverPage.getByRole('button', { name: 'Close tutorial' }).click();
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
