import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  ADMIN_SESSION,
  API,
  FLEET_SESSION,
  MAINTENANCE_SESSION,
  seedDriver,
} from './driver-fixtures';

// TC-44.2: the office page tutorials (T-7.2, T-7.5, T-7.6, T-7.7). TC-44.6: Profile.

/** A page signed in with a role session whose tutorials are all unseen. */
async function unseenPage(browser: Browser, session: string): Promise<Page> {
  const { cookies } = JSON.parse(readFileSync(session, 'utf8')) as {
    cookies: [];
  };
  const context = await browser.newContext({
    storageState: { cookies, origins: [] },
  });
  return context.newPage();
}

const tip = (page: Page, title: string) =>
  page.getByRole('dialog', { name: title });

let vehicleId = '';
let driverId = '';
test.beforeAll(async ({ baseURL }) => {
  ({ vehicleId, driverId } = await seedDriver(baseURL, 'T7'));
});

test('TC-44.2 Fleet Officer gets each page tutorial once and can replay it', async ({
  browser,
}) => {
  const pages = [
    ['/dashboard', 'Move between pages'],
    ['/expiring', 'Choose what to check'],
    ['/vehicles', 'Register a vehicle'],
    [`/vehicles/${vehicleId}`, 'Act on this vehicle'],
    ['/compliance', 'Filter by status'],
    ['/drivers', 'Add a driver'],
    [`/drivers/${driverId}`, 'Assign or transfer a vehicle'],
    ['/assignments', 'Assign a driver'],
    ['/reports', 'Choose a report'],
  ] as const;
  const page = await unseenPage(browser, FLEET_SESSION);
  await expectEachTutorialOnce(page, pages);
  await page.context().close();
});

/** Each page shows step 1 on first visit, none on a revisit, and step 1 again from Take a tour. */
async function expectEachTutorialOnce(
  page: Page,
  pages: readonly (readonly [string, string])[],
): Promise<void> {
  for (const [path, title] of pages) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(tip(page, title)).toContainText('Step 1 of');
      await page.keyboard.press('Escape');
      await expect(tip(page, title)).toBeHidden();

      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.getByRole('button', { name: 'Take a tour' }).click();
      // A page with immediate actions (Download on a driver) opens a menu first.
      const thisPage = page.getByRole('menuitem', { name: 'This page' });
      await thisPage.or(tip(page, title)).first().waitFor();
      if (await thisPage.isVisible()) await thisPage.click();
      await expect(tip(page, title)).toContainText('Step 1 of');
      await page.keyboard.press('Escape');
    });
  }
}

test('TC-44.2 Maintenance Officer gets the activity and maintenance tutorials once', async ({
  browser,
}) => {
  const page = await unseenPage(browser, MAINTENANCE_SESSION);
  const me = await page.request.get(API + '/auth/me');
  const { data } = (await me.json()) as { data: { csrfToken: string } };
  const created = await page.request.post(API + '/job-orders', {
    headers: { 'X-CSRF-Token': data.csrfToken },
    data: {
      serviceType: 'REPAIR',
      vehicleId,
      dateRequested: new Date(Date.now() + 8 * 3_600_000)
        .toISOString()
        .slice(0, 10),
      complaint: 'T7 tutorial check',
    },
  });
  expect(created.status(), 'POST /job-orders').toBe(201);
  const order = ((await created.json()) as { data: { id: string } }).data;

  await expectEachTutorialOnce(page, [
    ['/job-orders', 'Create a job order'],
    ['/job-orders/new', 'Describe the request'],
    [`/job-orders/${order.id}`, 'Act on this job order'],
    [`/job-orders/${order.id}/edit`, 'Describe the request'],
    ['/checklists', 'Find the trips to follow up'],
    ['/car-washes', 'Record a car wash'],
  ]);
  await page.context().close();
});

test('TC-45.4 Maintenance Officer submits and prints a job order only on Continue', async ({
  browser,
}) => {
  const page = await unseenPage(browser, MAINTENANCE_SESSION);
  const me = await page.request.get(API + '/auth/me');
  const { data } = (await me.json()) as { data: { csrfToken: string } };
  const created = await page.request.post(API + '/job-orders', {
    headers: { 'X-CSRF-Token': data.csrfToken },
    data: {
      serviceType: 'REPAIR',
      vehicleId,
      dateRequested: new Date(Date.now() + 8 * 3_600_000)
        .toISOString()
        .slice(0, 10),
      complaint: 'T7 action tutorial check',
    },
  });
  expect(created.status(), 'POST /job-orders').toBe(201);
  const order = ((await created.json()) as { data: { id: string } }).data;
  await page.goto(`/job-orders/${order.id}`);
  await expect(tip(page, 'Act on this job order')).toBeVisible();
  await page.keyboard.press('Escape');

  // The modal tip hides the page from the accessibility tree, so check the record itself.
  const status = async () => {
    const response = await page.request.get(`${API}/job-orders/${order.id}`);
    return ((await response.json()) as { data: { status: string } }).data
      .status;
  };
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(tip(page, 'Submit it for approval')).toBeVisible();
  expect(await status()).toBe('DRAFT');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect.poll(status).toBe('FOR_APPROVAL');

  await page.getByRole('link', { name: 'Print' }).click();
  await expect(tip(page, 'Print the job order')).toBeVisible();
  const pdfPath = `/job-orders/${order.id}/pdf`;
  // A popup starts blank, so wait for the tab's PDF request instead of reading its URL.
  const popup = page.waitForEvent('popup');
  const pdfRequest = page
    .context()
    .waitForEvent('request', (request) => request.url().includes(pdfPath));
  await page.getByRole('button', { name: 'Continue' }).click();
  // Continue runs after the tip closes; the browser must still allow the new tab.
  await popup;
  expect((await pdfRequest).url()).toContain(pdfPath);
  await page.context().close();
});

test('TC-44.2 Maintenance Officer gets the stock and contacts tutorials once', async ({
  browser,
}) => {
  const page = await unseenPage(browser, MAINTENANCE_SESSION);
  const me = await page.request.get(API + '/auth/me');
  const { data } = (await me.json()) as { data: { csrfToken: string } };
  const created = await page.request.post(API + '/spare-parts', {
    headers: { 'X-CSRF-Token': data.csrfToken },
    data: {
      name: 'T7 tutorial part ' + Date.now(),
      unit: 'SET',
      source: 'PURCHASED',
      condition: 'NEW',
    },
  });
  expect(created.status(), 'POST /spare-parts').toBe(201);
  const part = ((await created.json()) as { data: { id: string } }).data;

  await expectEachTutorialOnce(page, [
    ['/spare-parts', 'Add a spare part'],
    [`/spare-parts/${part.id}`, 'Correct the details'],
    ['/vendors', 'Add a vendor'],
    ['/mechanics', 'Add a mechanic'],
  ]);
  await page.context().close();
});

test('TC-44.2 Fleet Officer gets the Fuel tutorial once', async ({
  browser,
}) => {
  const page = await unseenPage(browser, FLEET_SESSION);
  await expectEachTutorialOnce(page, [['/fuel', 'Record a fuel purchase']]);
  await page.context().close();
});

test('TC-44.2 Dashboard teaches the menu button on a narrow screen', async ({
  browser,
}) => {
  const page = await unseenPage(browser, FLEET_SESSION);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  await expect(tip(page, 'Move between pages')).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Office navigation' }),
  ).toBeHidden();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(tip(page, 'Find a vehicle by plate')).toBeVisible();
  await page.context().close();
});

test('TC-44.2 Maintenance Officer skips Register a vehicle', async ({
  browser,
}) => {
  const page = await unseenPage(browser, MAINTENANCE_SESSION);
  await page.goto('/vehicles');
  await expect(tip(page, 'Switch between company and personal')).toContainText(
    'Step 1 of 2',
  );
  await page.context().close();
});

test('TC-44.2 and TC-44.6 Admin gets the administration and account tutorials once', async ({
  browser,
}) => {
  const page = await unseenPage(browser, ADMIN_SESSION);
  const me = await page.request.get(API + '/auth/me');
  const { data } = (await me.json()) as { data: { user: { id: string } } };

  await expectEachTutorialOnce(page, [
    ['/admin/users', 'Add a user'],
    [`/admin/users/${data.user.id}`, 'Reset the password'],
    ['/admin/lookups', 'Pick a list'],
    ['/admin/settings', 'Set the reminders'],
    ['/admin/audit-log', 'Narrow the entries'],
    ['/profile', 'Update your name'],
    ['/change-password', 'Enter your current password'],
  ]);
  await page.context().close();
});

test('TC-45.2 Fleet Officer gets the Assign tutorial once and keeps the note through a replay', async ({
  browser,
}) => {
  const page = await unseenPage(browser, FLEET_SESSION);
  await page.goto(`/drivers/${driverId}`);
  await expect(tip(page, 'Assign or transfer a vehicle')).toBeVisible();
  await page.keyboard.press('Escape');
  const assign = page.getByRole('button', {
    name: /^(Assign vehicle|Transfer)$/,
  });

  await assign.click();
  await expect(tip(page, 'Choose the driver')).toContainText('Step 1 of');
  await page.keyboard.press('Escape');
  const dialog = page.getByRole('dialog', {
    name: /^(Assign vehicle|Transfer driver)$/,
  });
  await dialog.getByLabel('Note').fill('T7 tutorial note');
  await dialog.getByRole('button', { name: 'Take a tour' }).click();
  await expect(tip(page, 'Choose the driver')).toContainText('Step 1 of');
  await page.keyboard.press('Escape');
  await expect(dialog.getByLabel('Note')).toHaveValue('T7 tutorial note');

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await assign.click();
  await expect(dialog).toBeVisible();
  await expect(tip(page, 'Choose the driver')).toBeHidden();
  await page.context().close();
});
