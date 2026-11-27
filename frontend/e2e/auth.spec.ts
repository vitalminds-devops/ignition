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
});
