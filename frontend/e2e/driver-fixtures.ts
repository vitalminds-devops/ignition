import { expect } from '@playwright/test';
import { request } from '@playwright/test';
import type { Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { seenTutorialEntries } from './tutorials';

// CI serves the API on the same origin; local dev runs can point at the API directly.
export const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';
// Written by role-sessions.setup.ts, which every project depends on.
export const ADMIN_SESSION = 'playwright/.auth/admin.json';
export const FLEET_SESSION = 'playwright/.auth/fleet.json';
export const MAINTENANCE_SESSION = 'playwright/.auth/maintenance.json';
// Service worker installation and page caching can take longer than 5 s in CI.
export const OFFLINE_CACHE_TIMEOUT_MS = 60_000;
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

export function apiContext(
  baseURL = 'http://localhost:3000',
  storageState?: string,
) {
  const origin = new URL(baseURL).origin;
  return request.newContext({
    baseURL,
    ignoreHTTPSErrors: origin === 'https://127.0.0.1:3443',
    // The API accepts sign-ins and changes only from the app's origin.
    extraHTTPHeaders: { Origin: origin },
    storageState,
  });
}

/** A driver, a Company vehicle assigned to them, and their Driver login, created as the Admin. */
export async function seedDriver(
  baseURL: string | undefined,
  journey: 'J2' | 'J6' | 'J10' | 'J11' | 'T3' | 'T7' | 'T8' | 'T14',
) {
  const api = await apiContext(baseURL, ADMIN_SESSION);
  const me = await api.get(API + '/auth/me');
  expect(me.status(), 'the shared Admin session is valid').toBe(200);
  const { data } = (await me.json()) as { data: { csrfToken: string } };
  const headers = { 'X-CSRF-Token': data.csrfToken };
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
  await api.dispose();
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
  // A new account gets the Change password tutorial first; its blur would block Save.
  await page.getByRole('button', { name: 'Close tutorial' }).click();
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
  const me = await page.request.get(API + '/auth/me');
  const { data } = (await me.json()) as { data: { user: { id: string } } };
  // Driver page tutorials would cover other specs' taps; tutorial specs clear their own entry.
  await page.evaluate((entries) => {
    for (const { name, value } of entries) localStorage.setItem(name, value);
  }, seenTutorialEntries(data.user.id));
  // Home's tips (the iPhone install card) can open before the entries land; reload so they stay closed.
  await page.reload();
  return { userId: data.user.id };
}
