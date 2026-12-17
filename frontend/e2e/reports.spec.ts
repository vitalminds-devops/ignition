import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { ADMIN_SESSION, apiContext } from './driver-fixtures';
import { skipTutorials } from './tutorials';

test.use({ storageState: ADMIN_SESSION });
// The Viewer signs in on this page without the Admin session's seen tutorials.
test.beforeEach(({ page }) => skipTutorials(page));

// The full-stack browser job installs the backend, which owns the ExcelJS dependency.
const requireBackend = createRequire(
  new URL('../../backend/package.json', import.meta.url),
);
type Workbook = {
  xlsx: { readFile: (path: string) => Promise<unknown> };
  worksheets: {
    name: string;
    getCell: (address: string) => { value: unknown };
  }[];
};

const allReports = [
  ['Vehicles master list', 'vehicles', 'Vehicles', 'Plate number'],
  ['Compliance status', 'compliance', 'Compliance', 'Plate number'],
  ['Drivers master list', 'drivers', 'Drivers', 'Driver'],
  ['Driver assignments', 'assignments', 'Assignments', 'Plate number'],
  ['Fuel usage', 'fuel-entries', 'Fuel entries', 'Purchase date'],
  ['Job orders', 'job-orders', 'Job orders', 'Job order'],
  [
    'Job orders with materials',
    'job-orders-with-materials',
    'Materials',
    'Job order',
  ],
  ['Spare parts inventory', 'spare-parts', 'Spare parts', 'Part code'],
  ['Stock ledger', 'stock-ledger', 'Stock ledger', 'Movement date'],
  ['Daily checklists', 'checklists', 'Checklists', 'Started at (Manila)'],
  ['Car washes', 'car-washes', 'Car washes', 'Wash date'],
  ['Vehicle summary', 'vehicle-summary', 'Vehicles', 'Plate number'],
] as const;
const seedPassword = process.env.SEED_ADMIN_PASSWORD ?? '';

async function signIn(
  page: Page,
  baseURL: string | undefined,
  username: string,
  password: string,
) {
  const login = await page.request.post('/api/v1/auth/login', {
    headers: { Origin: new URL(baseURL ?? 'http://localhost:3000').origin },
    data: { username, password },
  });
  expect(login.status(), `Sign in as ${username}`).toBe(200);
  return ((await login.json()) as { data: { csrfToken: string } }).data
    .csrfToken;
}

async function signInAsViewer(page: Page, baseURL: string | undefined) {
  const me = await page.request.get('/api/v1/auth/me');
  expect(me.status()).toBe(200);
  const { csrfToken: csrf } = (
    (await me.json()) as { data: { csrfToken: string } }
  ).data;
  const username = 'j8.viewer.' + randomBytes(4).toString('hex');
  const password = randomBytes(18).toString('hex');
  const create = await page.request.post('/api/v1/users', {
    headers: { 'X-CSRF-Token': csrf },
    data: {
      username,
      firstName: 'Test',
      lastName: 'Viewer',
      role: 'VIEWER',
      temporaryPassword: password,
    },
  });
  expect(create.status()).toBe(201);
  const { id } = ((await create.json()) as { data: { id: string } }).data;
  const viewerCsrf = await signIn(page, baseURL, username, password);
  const change = await page.request.post('/api/v1/auth/password', {
    headers: { 'X-CSRF-Token': viewerCsrf },
    data: {
      currentPassword: password,
      newPassword: randomBytes(18).toString('hex'),
    },
  });
  expect(change.status()).toBe(204);
  return { id, csrf };
}

const maintenanceLabels = new Set([
  'Job orders',
  'Job orders with materials',
  'Spare parts inventory',
  'Stock ledger',
  'Daily checklists',
  'Car washes',
]);

async function checkReports(page: Page, maintenance = false) {
  const { Workbook: ExcelWorkbook } = requireBackend('exceljs') as {
    Workbook: new () => Workbook;
  };
  await page.goto('/reports');
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible();
  const picker = page.getByRole('button', { name: 'Report type', exact: true });
  const allowed = maintenance
    ? allReports.filter(([label]) => maintenanceLabels.has(label))
    : allReports;
  await picker.click();
  await expect(page.getByRole('option')).toHaveText(
    allowed.map(([label]) => label),
  );
  await page.keyboard.press('Escape');
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('listbox')).toBeHidden();

  for (const [label, type, sheetName, header] of allowed) {
    await test.step(label, async () => {
      await picker.click();
      await page.getByRole('option', { name: label, exact: true }).click();
      await expect(page.getByRole('listbox')).toBeHidden();
      const button = page.getByRole('button', { name: 'Download .xlsx' });
      if (type === 'vehicle-summary') {
        await expect(button).toBeDisabled();
        await page
          .getByRole('button', { name: 'Vehicle', exact: true })
          .click();
        await page
          .getByRole('option', { name: 'TEST STOCK', exact: true })
          .click();
        await expect(page.getByRole('listbox')).toBeHidden();
      }
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        button.click(),
      ]);
      expect(download.suggestedFilename()).toBe(type + '.xlsx');
      expect(await download.failure()).toBeNull();
      const workbook = new ExcelWorkbook();
      const path = await download.path();
      if (!path) throw new Error('The downloaded workbook has no local path.');
      await workbook.xlsx.readFile(path);
      const sheet = workbook.worksheets.find(({ name }) => name === sheetName);
      expect(sheet?.getCell('A6').value).toBe(header);
      if (type === 'vehicle-summary')
        expect(sheet?.getCell('B4').value).toBe('TEST STOCK');
    });
  }
}

test('J8 checks every available workbook across all office roles', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000);
  await test.step('Admin downloads all reports and sees export audit details', async () => {
    await checkReports(page);
    await page.goto('/admin/audit-log');
    await expect(
      page.getByRole('heading', { name: 'Audit log' }),
    ).toBeVisible();
    const results = page.getByRole('table', { name: 'Audit entries' });
    await expect(results).toBeVisible();
    const filtered = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.ok() &&
        url.pathname.endsWith('/audit-logs') &&
        url.searchParams.get('action') === 'report.exported'
      );
    });
    await page
      .getByLabel('Action', { exact: true })
      .pressSequentially('report.exported');
    await filtered;
    const exported = results
      .getByRole('row')
      .filter({ hasText: 'report.exported' })
      .first();
    await exported.getByRole('button', { name: 'View details' }).click();
    await expect(
      results.getByText('vehicle-summary', { exact: true }),
    ).toBeVisible();
  });
  const { id, csrf } = await signInAsViewer(page, baseURL);
  await test.step('Viewer downloads all reports and receives access denied for audit logs', async () => {
    await checkReports(page);
    await page.goto('/admin/audit-log');
    await expect(
      page.getByRole('heading', { name: 'Access denied' }),
    ).toBeVisible();
  });
  // The API reloads permissions on each request. Reuse the disposable account
  // so the full browser suite fits within the shared sign-in rate limit.
  const administrator = await apiContext(baseURL, ADMIN_SESSION);
  try {
    for (const [label, role] of [
      ['Fleet Officer', 'FLEET_OFFICER'],
      ['Maintenance Officer', 'MAINTENANCE_OFFICER'],
    ] as const) {
      await test.step(`${label} downloads every permitted report`, async () => {
        const updated = await administrator.patch(`/api/v1/users/${id}`, {
          headers: { 'X-CSRF-Token': csrf },
          data: { role },
        });
        expect(updated.status()).toBe(200);
        await checkReports(page, role === 'MAINTENANCE_OFFICER');
      });
    }
  } finally {
    await administrator.dispose();
  }
});

test('J8 previews worksheets and downloads the selected date range', async ({
  page,
}) => {
  await page.goto('/reports');
  await page.getByRole('button', { name: 'Report type', exact: true }).click();
  await page
    .getByRole('option', { name: 'Vehicle summary', exact: true })
    .click();
  await expect(page.getByRole('listbox')).toBeHidden();

  const preview = page.getByRole('button', { name: 'Preview report' });
  await expect(preview).toBeDisabled();
  const vehiclePicker = page.getByRole('button', {
    name: 'Vehicle',
    exact: true,
  });
  await vehiclePicker.click();
  const vehicleOptions = page.getByRole('dialog').filter({
    has: page.getByRole('combobox', { name: 'Vehicle', exact: true }),
  });
  await vehicleOptions.getByRole('option').first().click();
  await expect(page.getByRole('listbox')).toBeHidden();
  const plateNumber = await vehiclePicker.innerText();
  await preview.click();

  const vehicles = page.getByRole('tab', { name: 'Vehicles', exact: true });
  await expect(vehicles).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('cell', { name: plateNumber, exact: true }),
  ).toBeVisible();
  await vehicles.focus();
  await page.keyboard.press('ArrowRight');
  await expect(
    page.getByRole('tab', { name: 'Compliance', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: 'Last month', exact: true }).click();
  await expect(
    page.getByText('Filters changed. Preview the report again.'),
  ).toBeVisible();
  const refreshed = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith(
        '/reports/vehicle-summary/preview',
      ) && response.ok(),
  );
  await preview.click();
  const filters = new URL((await refreshed).url()).searchParams;
  expect(filters.get('from')).toMatch(/^\d{4}-\d{2}-01$/);
  expect(filters.get('to')).toMatch(/^\d{4}-\d{2}-(28|29|30|31)$/);
  await expect(vehicles).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .xlsx' }).click(),
  ]);
  const { Workbook: ExcelWorkbook } = requireBackend('exceljs') as {
    Workbook: new () => Workbook;
  };
  const book = new ExcelWorkbook();
  const path = await download.path();
  if (!path) throw new Error('The downloaded workbook has no local path.');
  await book.xlsx.readFile(path);
  const sheet = book.worksheets.find(({ name }) => name === 'Vehicles');
  expect(sheet?.getCell('B2').value).toBe(filters.get('from'));
  expect(sheet?.getCell('B3').value).toBe(filters.get('to'));
  expect(sheet?.getCell('B4').value).toBe(plateNumber);
});

test('J8 Driver cannot open reports or download a workbook', async ({
  page,
  baseURL,
}) => {
  await signIn(page, baseURL, 'driver.test', seedPassword);
  await page.goto('/reports');
  await expect(page).toHaveURL('/m');
  const response = await page.request.get('/api/v1/reports/vehicles');
  expect(response.status()).toBe(403);
});
