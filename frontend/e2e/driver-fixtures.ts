import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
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
export const photo = (name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: PNG,
});

export async function checkAccessibility(page: Page) {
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
export async function seedDriver(api: APIRequestContext, journey: 'J2' | 'J6') {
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
  const plateNumber = journey + ' ' + id;
  const driverId = await created('/drivers', {
    firstName: 'Andres',
    lastName: 'Trip ' + id,
    birthdate: '1990-06-19',
    contactNumber: '09171234567',
    licenseNumber: journey + '-' + id,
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
  const username = journey.toLowerCase() + '.' + id.toLowerCase();
  const temporaryPassword = randomBytes(8).toString('hex');
  await created('/users', {
    username,
    firstName: 'Andres',
    lastName: 'Trip',
    role: 'DRIVER',
    driverId,
    temporaryPassword,
  });
  return { username, temporaryPassword, plateNumber, driverId, vehicleId };
}

export async function signInAsDriver(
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
