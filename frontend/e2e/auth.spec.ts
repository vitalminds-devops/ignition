import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const admin = process.env.SEED_ADMIN_USERNAME!;
const temporary = process.env.SEED_ADMIN_PASSWORD!;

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

async function signIn(page: Page, username: string, password: string) {
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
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

  const newPassword = randomBytes(24).toString('hex');
  await page.getByLabel('Current password', { exact: true }).fill(temporary);
  await page.getByLabel('New password', { exact: true }).fill(newPassword);
  await page
    .getByLabel('Confirm new password', { exact: true })
    .fill(newPassword);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'No fleet activity yet' }),
  ).toBeVisible();
  const officeNav = page.getByRole('navigation', { name: 'Office navigation' });
  const toggle = page.getByRole('button', { name: 'Toggle office navigation' });
  await expect(officeNav).toBeVisible();
  await checkAccessibility(page);

  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const dashboard = officeNav.getByRole('link', { name: 'Dashboard' });
  await expect(dashboard).toBeVisible();
  await expect(dashboard.locator('svg')).toBeVisible();
  await expect(dashboard).toHaveAttribute('aria-current', 'page');
  await checkAccessibility(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(officeNav).toBeHidden();
  await toggle.click();
  const drawer = page.getByRole('dialog', { name: 'Office menu' });
  await expect(drawer.getByRole('navigation')).toBeVisible();
  await checkAccessibility(page);
  await drawer.getByRole('link', { name: 'Vehicles' }).click();
  await expect(page).toHaveURL('/vehicles');
  await expect(drawer).toBeHidden();
  await expect(toggle).toBeFocused();

  await test.step('Admin opens and edits an account on a narrow screen', async () => {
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
    await expect(page.getByRole('region', { name: 'Sign-in' })).toContainText(
      admin,
    );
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

  await test.step('Admin adds an account from the directory dialog (TC-UI-01)', async () => {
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
