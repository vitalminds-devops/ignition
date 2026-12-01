import { AxeBuilder } from '@axe-core/playwright';
import { expect, request, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';

// The workflow seeds users.admin.test with admin.test's password; J1 changes only admin.test's.
const admin = process.env.SEED_USERS_ADMIN_USERNAME ?? 'users.admin.test';
const password = process.env.SEED_ADMIN_PASSWORD ?? '';
// CI serves the API on the same origin; local dev runs can point at the API directly.
const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';
// A 1×1 PNG, enough for license images and odometer photos.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const photo = (name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: PNG,
});

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    violations.map(({ id, impact, nodes }) => ({
      id,
      impact,
      targets: nodes.map(({ target }) => target),
    })),
  ).toEqual([]);
}

async function apiSession(api: APIRequestContext) {
  const login = await api.post(API + '/auth/login', {
    data: { username: admin, password },
  });
  expect(login.status(), 'the seeded Admin signs in').toBe(200);
  const { data } = (await login.json()) as { data: { csrfToken: string } };
  return { 'X-CSRF-Token': data.csrfToken };
}

/** A driver, a Company vehicle assigned to them, and their Driver login, created as the Admin. */
async function seedDriver(api: APIRequestContext) {
  const headers = await apiSession(api);
  const created = async (path: string, data: unknown) => {
    const response = await api.post(API + path, { headers, data });
    expect(response.status(), `POST ${path}`).toBe(201);
    return ((await response.json()) as { data: { id: string } }).data.id;
  };
  const upload = async () => {
    const response = await api.post(API + '/files', {
      headers,
      multipart: { category: 'LICENSE_IMAGE', file: photo('license.png') },
    });
    expect(response.status()).toBe(201);
    return ((await response.json()) as { data: { id: string } }).data.id;
  };
  const lookup = async (type: string) => {
    const response = await api.get(
      `${API}/lookups?type=${type}&isActive=true&pageSize=1`,
    );
    const { data } = (await response.json()) as { data: { id: string }[] };
    expect(data, `an active ${type} lookup is seeded`).toHaveLength(1);
    return data[0].id;
  };
  const id = randomBytes(3).toString('hex').toUpperCase();
  const plateNumber = 'J2 ' + id;
  const driverId = await created('/drivers', {
    firstName: 'Andres',
    lastName: 'Trip ' + id,
    birthdate: '1990-06-19',
    contactNumber: '09171234567',
    licenseNumber: 'J2-' + id,
    licenseType: 'PROFESSIONAL',
    licenseIssuedOn: '2024-01-10',
    licenseExpiresOn: '2034-01-10',
    licenseFrontFileId: await upload(),
    licenseBackFileId: await upload(),
  });
  const vehicleId = await created('/vehicles', {
    ownership: 'COMPANY',
    plateNumber,
    brand: 'Toyota',
    model: 'Hilux',
    companyId: await lookup('VEHICLE_COMPANY'),
    categoryId: await lookup('VEHICLE_CATEGORY'),
  });
  await created('/assignments', {
    driverId,
    vehicleId,
    expectedDriverAssignmentId: null,
    expectedVehicleAssignmentId: null,
    note: null,
  });
  const username = 'j2.' + id.toLowerCase();
  const temporaryPassword = randomBytes(8).toString('hex');
  await created('/users', {
    username,
    firstName: 'Andres',
    lastName: 'Trip',
    role: 'DRIVER',
    driverId,
    temporaryPassword,
  });
  return { username, temporaryPassword, plateNumber };
}

async function signInAsDriver(
  page: Page,
  {
    username,
    temporaryPassword,
  }: { username: string; temporaryPassword: string },
) {
  await page.goto('/login');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(temporaryPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/change-password/);
  const newPassword = randomBytes(24).toString('hex');
  await page
    .getByLabel('Current password', { exact: true })
    .fill(temporaryPassword);
  await page.getByLabel('New password', { exact: true }).fill(newPassword);
  await page
    .getByLabel('Confirm new password', { exact: true })
    .fill(newPassword);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page).toHaveURL(/\/m$/);
}

async function choose(page: Page, label: RegExp) {
  await page.getByRole('button', { name: label }).click();
  await page.getByRole('option').first().click();
  // axe would measure the list mid-fade, at a contrast it never rests at.
  await expect(page.getByRole('listbox')).toBeHidden();
}

async function attachPhoto(page: Page, name: string) {
  await page.getByLabel('Photo of the odometer').setInputFiles(photo(name));
  await expect(page.getByText('Uploaded')).toBeVisible();
}

function next(page: Page) {
  return page.getByRole('button', { name: 'Continue' }).click();
}

test('J2 Driver starts a trip with a photo and 11 items, then ends it', async ({
  page,
  baseURL,
}) => {
  // The longest journey: sign-in, password change, six steps, two uploads, and axe on each.
  test.slow();
  const api = await request.newContext({
    baseURL,
    ignoreHTTPSErrors: baseURL === 'https://127.0.0.1:3443',
    // The API accepts sign-ins and changes only from the app's origin.
    extraHTTPHeaders: {
      Origin: new URL(baseURL ?? 'http://localhost:3000').origin,
    },
  });
  const driver = await seedDriver(api);
  await api.dispose();
  await signInAsDriver(page, driver);

  await test.step('Home offers Start trip for the assigned vehicle', async () => {
    await expect(page.getByText(driver.plateNumber).first()).toBeVisible();
    await checkAccessibility(page);
    await page.getByRole('link', { name: 'Start trip' }).click();
    await expect(page).toHaveURL(/\/m\/trips\/new$/);
  });

  await test.step('vehicle, time, and route', async () => {
    await expect(page.getByText(driver.plateNumber)).toBeVisible();
    await choose(page, /^Origin/);
    await choose(page, /^Destination/);
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('odometer in with a photo', async () => {
    await page.getByLabel(/^Odometer in/).fill('1200.5');
    await attachPhoto(page, 'odometer-in.png');
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('all 11 inspection items, one for repair', async () => {
    for (const item of [
      'Brakes',
      'Lights',
      'Oil',
      'Water',
      'Battery',
      'Air',
      'Gas',
      'Engine',
      'Tools',
      'Self',
    ])
      await page.getByRole('radio', { name: `${item}: Good` }).click();
    await page.getByRole('radio', { name: 'Tires: For repair' }).click();
    await expect(page.getByText('11 of 11 answered')).toBeVisible();
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('a tool and the remarks', async () => {
    await page.getByRole('button', { name: 'Add tool' }).click();
    await page.getByLabel('Tool', { exact: true }).fill('Tire wrench');
    await next(page);
    await page.getByLabel('Remarks').fill('Ready to go');
    await next(page);
  });

  await test.step('review and save', async () => {
    await expect(page.getByText('Maintenance will be notified')).toBeVisible();
    await checkAccessibility(page);
    await page.getByRole('button', { name: 'Save trip' }).click();
    await expect(page).toHaveURL(/\/m$/);
    await expect(page.getByRole('link', { name: /End trip/ })).toBeVisible();
  });

  await test.step('end the trip and see the distance', async () => {
    await page.getByRole('link', { name: /End trip/ }).click();
    await expect(page).toHaveURL(/\/end$/);
    await page.getByLabel(/^Odometer out/).fill('1250.5');
    await expect(page.getByText('50 km')).toBeVisible();
    await attachPhoto(page, 'odometer-out.png');
    await checkAccessibility(page);
    await page.getByRole('button', { name: 'End trip' }).click();
    await expect(page.getByText('Completed').first()).toBeVisible();
    await expect(page.getByText('50 km').first()).toBeVisible();
    await checkAccessibility(page);
  });
});
