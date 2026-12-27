import { expect, test } from '@playwright/test';
import type { Cookie, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { checkAccessibility } from './accessibility';
import { skipTutorials } from './tutorials';

// These journeys sign in through the form; office-tutorials.spec.ts covers the tips.
test.beforeEach(({ page }) => skipTutorials(page));

const admin = process.env.SEED_ADMIN_USERNAME!;
const temporary = process.env.SEED_ADMIN_PASSWORD!;

async function signIn(page: Page, username: string, password: string) {
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

const NARROW_SCREEN = { width: 390, height: 844 };

// Later tests reuse the session the first one signs in with, so they run in order.
// Signing in again would push the suite past the API's 20 sign-ins per IP (AC-01.5).
test.describe.serial('J1 seeded Admin', () => {
  let session: Cookie[] = [];

  async function openAsAdmin(page: Page): Promise<void> {
    await page.context().addCookies(session);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard$/);
  }

  test('J1 seeded Admin changes the temporary password before reaching the dashboard', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await checkAccessibility(page);

    await signIn(page, admin, temporary);
    await expect(page).toHaveURL(/\/change-password$/);
    await expect(
      page.getByRole('heading', { name: 'Set a new password to continue' }),
    ).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await checkAccessibility(page);

    await page.goto('/profile');
    await expect(page).toHaveURL(/\/change-password\?next=%2Fprofile$/);
    await expect(
      page.getByRole('heading', { name: 'Set a new password to continue' }),
    ).toBeVisible();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/change-password\?next=%2Fdashboard$/);
    await expect(page.getByRole('navigation')).toHaveCount(0);

    const password = randomBytes(24).toString('hex');
    await page.getByLabel('Current password', { exact: true }).fill(temporary);
    await page.getByLabel('New password', { exact: true }).fill(password);
    await page
      .getByLabel('Confirm new password', { exact: true })
      .fill(password);
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole('heading', { name: 'Dashboard' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /^Available/ })).toBeVisible();
    const officeNav = page.getByRole('navigation', {
      name: 'Office navigation',
    });
    await expect(officeNav).toBeVisible();
    await checkAccessibility(page);
    session = await page.context().cookies();
  });

  test('J1 office navigation works as an icon rail and a phone drawer', async ({
    page,
  }) => {
    await openAsAdmin(page);
    const officeNav = page.getByRole('navigation', {
      name: 'Office navigation',
    });
    const toggle = page.getByRole('button', {
      name: 'Toggle office navigation',
    });
    await expect(officeNav).toBeVisible();

    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const dashboard = officeNav.getByRole('link', { name: 'Dashboard' });
    await expect(dashboard).toBeVisible();
    await expect(dashboard.locator('svg')).toBeVisible();
    await expect(dashboard).toHaveAttribute('aria-current', 'page');
    await checkAccessibility(page);

    await page.setViewportSize(NARROW_SCREEN);
    await expect(officeNav).toBeHidden();
    await toggle.click();
    const drawer = page.getByRole('dialog', { name: 'Office menu' });
    await expect(drawer.getByRole('navigation')).toBeVisible();
    await checkAccessibility(page);
    await drawer.getByRole('link', { name: 'Vehicles' }).click();
    await expect(page).toHaveURL('/vehicles');
    await expect(drawer).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test('J1 office pages fit a tablet (TC-UI-09)', async ({ page }) => {
    await openAsAdmin(page);
    const statusCards = page.locator('main a[href^="/vehicles?status="]');
    for (const width of [768, 820]) {
      await page.setViewportSize({ width, height: 1180 });
      await expect(statusCards).toHaveCount(7);
      await expect(
        page.getByRole('button', { name: 'Account menu' }),
      ).toBeInViewport({ ratio: 1 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const cutLabels = await statusCards
        .locator('span')
        .evaluateAll((spans) =>
          spans
            .filter((span) => span.scrollWidth > span.clientWidth)
            .map((span) => span.textContent),
        );
      expect(cutLabels, 'status labels cut off at ' + width).toEqual([]);
    }
    await checkAccessibility(page);
  });

  test('J1 Admin opens and edits an account on a narrow screen', async ({
    page,
  }) => {
    await page.setViewportSize(NARROW_SCREEN);
    await openAsAdmin(page);
    await page.goto('/admin/users');
    await expect(
      page.getByRole('heading', { name: 'Users', exact: true }),
    ).toBeVisible();
    const directory = page.getByRole('region', { name: 'User directory' });
    await expect(directory).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await page.getByRole('combobox', { name: 'Rows per page' }).click();
    await page.getByRole('option', { name: '10', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/users\?pageSize=10$/);

    const row = directory
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: admin, exact: true }) });
    await row.getByRole('link').click();
    await expect(page).toHaveURL(/\/admin\/users\/[a-f0-9-]+$/);
    const access = page.getByRole('region', { name: 'Access' });
    await expect(
      page
        .locator('header')
        .filter({ has: page.getByRole('heading', { level: 1 }) }),
    ).toContainText(admin);
    await checkAccessibility(page);

    await page.getByRole('button', { name: 'Edit user' }).click();
    const edit = page.getByRole('dialog', { name: /^Edit / });
    await expect(edit.getByLabel('Username')).toHaveValue(admin);
    await edit.getByRole('combobox', { name: 'Role', exact: true }).click();
    await expect(page.getByRole('option', { name: 'Viewer' })).toBeVisible();
    await page.keyboard.press('Escape');
    await edit.getByRole('switch', { name: 'Can approve job orders' }).click();
    await edit.getByLabel(/^Job title/).fill('Office Administrator');
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      page.getByText('Changes saved', { exact: true }),
    ).toBeVisible();
    await expect(edit).toBeHidden();

    await page.reload();
    await expect(page.getByRole('region', { name: 'Person' })).toContainText(
      'Office Administrator',
    );
    await expect(access).toContainText('Can approve');
  });

  test('J1 Admin adds an account from the directory dialog (TC-UI-01)', async ({
    page,
  }) => {
    await page.setViewportSize(NARROW_SCREEN);
    await openAsAdmin(page);
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Add user' }).click();
    const form = page.getByRole('dialog', { name: 'Add user' });
    const username = 'e2e.' + Date.now();
    await form.getByLabel('Username').fill(username);
    await form.getByLabel('First name').fill('Sample');
    await form.getByLabel('Last name').fill('Dispatcher');
    await form.getByRole('button', { name: 'Generate' }).click();
    await form.getByRole('button', { name: 'Create user' }).click();

    const created = page.getByRole('dialog', { name: 'User created' });
    await expect(created.getByLabel('Temporary password')).not.toHaveValue('');
    await checkAccessibility(page);
    await created.getByRole('button', { name: 'Done' }).click();
    await expect(
      page
        .getByRole('region', { name: 'User directory' })
        .getByRole('cell', { name: username, exact: true }),
    ).toBeVisible();
  });
});

test('J1 Driver lands on the phone home and cannot enter the office shell', async ({
  page,
}) => {
  await page.goto('/login?next=%2F%2Fexample.test');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await checkAccessibility(page);
  await signIn(page, 'driver.test', temporary);
  await expect(page).toHaveURL(/\/m$/);
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Driver navigation' }),
  ).toBeVisible();
  await checkAccessibility(page);

  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/m$/);
  await expect(
    page.getByRole('navigation', { name: 'Office navigation' }),
  ).toHaveCount(0);

  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/m$/);
  await expect(page.getByRole('button', { name: 'Add user' })).toHaveCount(0);
});
