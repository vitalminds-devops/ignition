import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { checkAccessibility } from './accessibility';
import { FLEET_SESSION } from './driver-fixtures';

// Signed in once by role-sessions.setup.ts, to stay under the API's sign-in limits.
test.use({ storageState: FLEET_SESSION });
const PDF = (() => {
  const stream = '0 0 0 rg 20 20 80 80 re f\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 420] /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 420] /Contents 5 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let source = '%PDF-1.4\n';
  const entries = objects.map((object, index) => {
    const offset = String(source.length).padStart(10, '0');
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${offset} 00000 n \n`;
  });
  const xref = source.length;
  source += `xref\n0 6\n0000000000 65535 f \n${entries.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(source);
})();
const DAY_MS = 86_400_000;
// CI serves the API on the same origin; local dev runs can point at the API directly.
const API = process.env.PLAYWRIGHT_API_URL ?? '/api/v1';

function manilaDay(offsetDays: number): string {
  const manila = new Date(Date.now() + 8 * 3_600_000 + offsetDays * DAY_MS);
  return manila.toISOString().slice(0, 10);
}

/**
 * Seeds a Company vehicle whose insurance is long valid and whose registration
 * expires in 10 days, or later when given; optionally marked Has top load.
 */
async function seedExpiringVehicle(
  api: APIRequestContext,
  csrf: string,
  { registrationEnds = manilaDay(10), hasTopLoad = false } = {},
) {
  const headers = { 'X-CSRF-Token': csrf };
  // A Fleet Officer can't add lookups, so the run needs seeded values (CI seeds a test company).
  const lookup = async (type: string) => {
    const existing = await api.get(
      `${API}/lookups?type=${type}&isActive=true&pageSize=1`,
    );
    const { data } = (await existing.json()) as { data: { id: string }[] };
    expect(data, `an active ${type} lookup is seeded`).toHaveLength(1);
    return data[0].id;
  };
  const document = async (complianceType: string, name: string) => {
    const upload = await api.post(API + '/files', {
      headers,
      multipart: {
        category: 'COMPLIANCE_DOCUMENT',
        complianceType,
        file: { name, mimeType: 'application/pdf', buffer: PDF },
      },
    });
    expect(upload.status()).toBe(201);
    return ((await upload.json()) as { data: { id: string } }).data.id;
  };
  const plateNumber = 'J5 ' + randomBytes(3).toString('hex').toUpperCase();
  const period = async (type: string, startDate: string, endDate: string) => ({
    type,
    referenceNumber: type.slice(0, 3) + '-' + plateNumber.slice(3),
    startDate,
    endDate,
    documentFileId: await document(
      type,
      type === 'REGISTRATION' ? 'or.pdf' : 'policy.pdf',
    ),
    ...(type === 'REGISTRATION' && {
      crDocumentFileId: await document(type, 'cr.pdf'),
    }),
  });
  const vehicle = await api.post(API + '/vehicles', {
    headers,
    data: {
      ownership: 'COMPANY',
      plateNumber,
      brand: 'Toyota',
      model: 'Hilux',
      companyId: await lookup('VEHICLE_COMPANY'),
      categoryId: await lookup('VEHICLE_CATEGORY'),
      hasTopLoad,
      initialPeriods: [
        await period('REGISTRATION', manilaDay(-355), registrationEnds),
        await period('INSURANCE', manilaDay(-30), manilaDay(330)),
      ],
    },
  });
  expect(vehicle.status()).toBe(201);
  return plateNumber;
}

test('J5 renews an expiring registration and the vehicle returns to Compliant', async ({
  page,
}) => {
  const me = await page.request.get(API + '/auth/me');
  const { csrfToken } = ((await me.json()) as { data: { csrfToken: string } })
    .data;
  const plate = await seedExpiringVehicle(page.request, csrfToken);

  await test.step('drill down from the dashboard Expiring soon count', async () => {
    await page.goto('/dashboard');
    await page.getByRole('link', { name: /^Expiring soon/ }).click();
    await expect(page).toHaveURL('/vehicles?compliance=EXPIRING_SOON');
    await expect(page.getByRole('link', { name: plate })).toBeVisible();
  });

  await test.step('find the vehicle on the Compliance board', async () => {
    await page.goto('/compliance');
    await page.getByRole('tab', { name: 'Expiring soon' }).click();
    await page.getByRole('textbox', { name: 'Search vehicles' }).fill(plate);
    await page.keyboard.press('Enter');
    const row = page.getByRole('row').filter({ hasText: plate });
    await expect(row.getByText('Expires in 10 days')).toBeVisible();
    await checkAccessibility(page);
    await row.getByRole('link', { name: plate }).click();
  });

  await test.step('add the next registration period from the Compliance tab', async () => {
    await expect(page).toHaveURL(/\/vehicles\/[a-f0-9-]+\?tab=compliance$/);
    await expect(page.getByText('Expires in 10 days')).toBeVisible();
    await page.getByRole('button', { name: 'Add registration period' }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Add registration period',
    });
    await dialog.getByLabel('Registration number').fill('REG-RENEWAL');
    await dialog.getByLabel('OR', { exact: true }).setInputFiles({
      name: 'renewal-or.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    });
    await expect(dialog.getByText('renewal-or.pdf')).toBeVisible();
    await dialog.getByLabel('CR', { exact: true }).setInputFiles({
      name: 'renewal-cr.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    });
    await expect(dialog.getByText('renewal-cr.pdf')).toBeVisible();
    await checkAccessibility(page);
    await dialog.getByRole('button', { name: 'Add period' }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step('preview the OR in Ignition and download the OR and the CR separately', async () => {
    const registration = page.getByRole('region', { name: 'Registration' });
    const current = registration
      .getByRole('listitem')
      .filter({ hasText: 'REG-' + plate.slice(3) });
    await current.getByRole('button', { name: 'View OR' }).click();
    const preview = page.getByRole('dialog', { name: 'or.pdf' });
    await expect(
      preview.getByRole('img', { name: 'PDF page 1' }),
    ).toBeVisible();
    await preview.getByRole('button', { name: 'Next page' }).click();
    await expect(
      preview.getByRole('img', { name: 'PDF page 2' }),
    ).toBeVisible();
    await preview.getByRole('button', { name: 'Close' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      current.getByRole('link', { name: 'Download OR' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('or.pdf');
    expect(await readFile(await download.path())).toEqual(PDF);
    const [crDownload] = await Promise.all([
      page.waitForEvent('download'),
      current.getByRole('link', { name: 'Download CR' }).click(),
    ]);
    expect(crDownload.suggestedFilename()).toBe('cr.pdf');
  });

  await test.step('the renewal shows Upcoming and the badge returns to Compliant', async () => {
    const registration = page.getByRole('region', { name: 'Registration' });
    await expect(registration.getByText('Upcoming')).toBeVisible();
    await expect(page.getByText(/^Valid to /).first()).toBeVisible();
    await expect(page.getByText('Expires in 10 days')).toBeHidden();
    await page.goto('/compliance?q=' + encodeURIComponent(plate));
    const row = page.getByRole('row').filter({ hasText: plate });
    await expect(row.getByText('Compliant')).toBeVisible();
  });
});

test('J5 adds a top load period and the top load vehicle becomes Compliant (US-46)', async ({
  page,
}) => {
  const me = await page.request.get(API + '/auth/me');
  const { csrfToken } = ((await me.json()) as { data: { csrfToken: string } })
    .data;
  const plate = await seedExpiringVehicle(page.request, csrfToken, {
    registrationEnds: manilaDay(300),
    hasTopLoad: true,
  });

  await test.step('the board shows the missing top load under the Top load type', async () => {
    await page.goto('/compliance?q=' + encodeURIComponent(plate));
    await page.getByRole('combobox', { name: 'Type' }).click();
    await page.getByRole('option', { name: 'Top load' }).click();
    await page.getByRole('tab', { name: 'Missing' }).click();
    await expect(page).toHaveURL(/type=TOP_LOAD&status=MISSING/);
    const row = page.getByRole('row').filter({ hasText: plate });
    await expect(row.getByText('Missing').first()).toBeVisible();
    await row.getByRole('link', { name: plate }).click();
  });

  await test.step('add the top load period with its one document', async () => {
    await expect(page).toHaveURL(/\/vehicles\/[a-f0-9-]+\?tab=compliance$/);
    await page.getByRole('button', { name: 'Add top load period' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add top load period' });
    await dialog.getByLabel('Reference number').fill('TL-' + plate.slice(3));
    await expect(dialog.getByLabel('CR', { exact: true })).toHaveCount(0);
    await dialog.getByLabel('Document', { exact: true }).setInputFiles({
      name: 'top-load.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    });
    await expect(dialog.getByText('top-load.pdf')).toBeVisible();
    await checkAccessibility(page);
    await dialog.getByRole('button', { name: 'Add period' }).click();
    await expect(dialog).toBeHidden();
    const topLoad = page.getByRole('region', { name: 'Top load' });
    await expect(
      topLoad.getByRole('link', { name: 'Download document' }),
    ).toBeVisible();
  });

  await test.step('the vehicle is Compliant with all three types active', async () => {
    await page.goto('/compliance?q=' + encodeURIComponent(plate));
    const row = page.getByRole('row').filter({ hasText: plate });
    await expect(row.getByText('Compliant')).toBeVisible();
  });
});
