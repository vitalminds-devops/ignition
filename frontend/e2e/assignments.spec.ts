import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { checkAccessibility } from './accessibility';
import { FLEET_SESSION } from './driver-fixtures';

// Signed in once by role-sessions.setup.ts, to stay under the API's sign-in limits.
test.use({ storageState: FLEET_SESSION });
// CI serves the API on the same origin; local dev runs can point at the API directly.
const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';
// A 1×1 PNG, enough for a license image upload.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function suffix(): string {
  return randomBytes(3).toString('hex').toUpperCase();
}

/** One driver and two free Company vehicles, created through the API as the Fleet Officer. */
async function seed(api: APIRequestContext, csrf: string) {
  const headers = { 'X-CSRF-Token': csrf };
  const lookup = async (type: string) => {
    const response = await api.get(
      `${API}/lookups?type=${type}&isActive=true&pageSize=1`,
    );
    const { data } = (await response.json()) as { data: { id: string }[] };
    expect(data, `an active ${type} lookup is seeded`).toHaveLength(1);
    return data[0].id;
  };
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
  const id = suffix();
  const driver = await api.post(API + '/drivers', {
    headers,
    data: {
      firstName: 'Jose',
      lastName: 'Rizal ' + id,
      birthdate: '1990-06-19',
      contactNumber: '09171234567',
      licenseNumber: 'J7-' + id,
      licenseType: 'PROFESSIONAL',
      licenseIssuedOn: '2024-01-10',
      licenseExpiresOn: '2034-01-10',
      licenseFrontFileId: await image(),
      licenseBackFileId: await image(),
    },
  });
  expect(driver.status()).toBe(201);
  const [companyId, categoryId] = [
    await lookup('VEHICLE_COMPANY'),
    await lookup('VEHICLE_CATEGORY'),
  ];
  const vehicle = async () => {
    const plateNumber = 'J7 ' + suffix();
    const response = await api.post(API + '/vehicles', {
      headers,
      data: {
        ownership: 'COMPANY',
        plateNumber,
        brand: 'Toyota',
        model: 'Hilux',
        companyId,
        categoryId,
      },
    });
    expect(response.status()).toBe(201);
    const { data } = (await response.json()) as { data: { id: string } };
    return { id: data.id, plateNumber };
  };
  const { data } = (await driver.json()) as { data: { id: string } };
  return { driverId: data.id, first: await vehicle(), second: await vehicle() };
}

async function pickVehicle(page: Page, title: string, plateNumber: string) {
  const dialog = page.getByRole('dialog', { name: title });
  await dialog.getByRole('button', { name: /^Vehicle/ }).click();
  await page.getByPlaceholder(/search/i).fill(plateNumber);
  await page.getByRole('option', { name: new RegExp(plateNumber) }).click();
  return dialog;
}

async function expectStatus(page: Page, vehicleId: string, status: string) {
  await page.goto('/vehicles/' + vehicleId);
  await expect(
    page.getByRole('main').getByText(status, { exact: true }).first(),
  ).toBeVisible();
}

const rejectedNote = 'Correct this note and try again.';

async function rejectNextNote(page: Page, path: RegExp) {
  await page.route(
    path,
    async (route) => {
      await route.fulfill({
        status: 400,
        json: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Validation failed.',
            requestId: 'assignment-note-e2e',
            details: [{ field: 'note', message: rejectedNote }],
          },
        },
      });
    },
    { times: 1 },
  );
}

test('J7 assigns, transfers, and releases a driver; vehicle status follows', async ({
  page,
}) => {
  const me = await page.request.get(API + '/auth/me');
  const { csrfToken } = ((await me.json()) as { data: { csrfToken: string } })
    .data;
  const { driverId, first, second } = await seed(page.request, csrfToken);

  await test.step('preview and download the driver license from the driver page', async () => {
    await page.goto('/drivers/' + driverId);
    await page.getByRole('button', { name: 'View front' }).click();
    const preview = page.getByRole('dialog', { name: 'license.png' });
    const image = preview.getByRole('img', { name: 'license.png' });
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => element.naturalWidth),
      )
      .toBeGreaterThan(0);
    await preview.getByRole('button', { name: 'Close' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Download front' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('license.png');
  });

  await test.step('assign the driver to the first vehicle from the driver page', async () => {
    await page.goto('/drivers/' + driverId);
    await page.getByRole('button', { name: 'Assign vehicle' }).click();
    const dialog = await pickVehicle(page, 'Assign vehicle', first.plateNumber);
    const note = dialog.getByLabel(/Note/);
    await expect(note).toHaveAccessibleDescription(
      'Use 500 characters or fewer.',
    );
    const draft = 'First assignment '.padEnd(500, 'x');
    await note.focus();
    await page.keyboard.insertText(`${draft}z`);
    await expect(note).toHaveValue(draft);
    await rejectNextNote(page, /\/api\/v1\/assignments$/);
    await dialog.getByRole('button', { name: 'Assign driver' }).click();
    await expect(note).toBeFocused();
    await expect(note).toHaveAccessibleDescription(rejectedNote);
    await expect(note).toHaveValue(draft);
    await checkAccessibility(page);
    await dialog.getByRole('button', { name: 'Assign driver' }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole('link', { name: first.plateNumber }).first(),
    ).toBeVisible();
    await expectStatus(page, first.id, 'Assigned');
  });

  await test.step('transfer the driver to the second vehicle', async () => {
    await page.goto('/drivers/' + driverId);
    await page.getByRole('button', { name: 'Transfer' }).click();
    const dialog = await pickVehicle(
      page,
      'Transfer driver',
      second.plateNumber,
    );
    await expect(
      dialog.getByText(`from ${first.plateNumber}.`, { exact: false }),
    ).toBeVisible();
    const note = dialog.getByLabel(/Note/);
    await expect(note).toHaveAccessibleDescription(
      'Use 500 characters or fewer.',
    );
    await expect(note).toHaveAttribute('maxlength', '500');
    const fullNote = 'Transfer to the afternoon route. '.padEnd(500, 'x');
    await note.fill(fullNote);
    await note.press('End');
    await note.press('z');
    await expect(note).toHaveValue(fullNote);
    await dialog.getByRole('button', { name: 'Transfer driver' }).click();
    await expect(dialog).toBeHidden();
    await expectStatus(page, first.id, 'Available');
    await expectStatus(page, second.id, 'Assigned');
  });

  await test.step('release the driver from the vehicle Assignments tab', async () => {
    await page.goto(`/vehicles/${second.id}?tab=assignments`);
    const current = page.getByRole('row').filter({ hasText: 'Current' });
    await current.getByRole('button', { name: /^Actions for / }).click();
    await page.getByRole('menuitem', { name: 'Release' }).click();
    const dialog = page.getByRole('alertdialog');
    const note = dialog.getByLabel(/Note/);
    await expect(note).toHaveAccessibleDescription(
      'Use 500 characters or fewer.',
    );
    await expect(note).toHaveAttribute('maxlength', '500');
    const draft = 'Back to the motorpool'.padEnd(500, 'x');
    await note.focus();
    await page.keyboard.insertText(`${draft}z`);
    await expect(note).toHaveValue(draft);
    await rejectNextNote(page, /\/api\/v1\/assignments\/[^/]+\/end$/);
    await dialog.getByRole('button', { name: 'Release driver' }).click();
    await expect(note).toBeFocused();
    await expect(note).toHaveAccessibleDescription(rejectedNote);
    await expect(note).toHaveValue(draft);
    await checkAccessibility(page);
    await dialog.getByRole('button', { name: 'Release driver' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Back to the motorpool')).toBeVisible();
    await expectStatus(page, second.id, 'Available');
  });

  await test.step('the history page lists both assignments with who ended them', async () => {
    await page.goto('/assignments?driverId=' + driverId);
    await expect(
      page.getByText(`Transferred to ${second.plateNumber}`),
    ).toBeVisible();
    await expect(page.getByText('Back to the motorpool')).toBeVisible();
    await checkAccessibility(page);
  });
});
