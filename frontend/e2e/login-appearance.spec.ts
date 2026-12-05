import { expect, test } from '@playwright/test';
import { checkAccessibility } from './accessibility';

test('login appearance follows the system and remembers an explicit choice', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  const main = page.getByRole('main');
  const system = page.getByRole('radio', { name: 'System' });
  const light = page.getByRole('radio', { name: 'Light' });
  const dark = page.getByRole('radio', { name: 'Dark' });

  await expect(system).toBeChecked();
  await expect(main).toHaveCSS('color-scheme', 'dark');
  await system.press('ArrowLeft');
  await expect(dark).toBeChecked();
  await dark.press('ArrowLeft');
  await expect(light).toBeChecked();
  await expect(main).toHaveCSS('color-scheme', 'light');
  await page.reload();
  await expect(light).toBeChecked();
  await expect(main).toHaveCSS('color-scheme', 'light');
  await checkAccessibility(page);

  await page.emulateMedia({ colorScheme: 'light' });
  await dark.check();
  await expect(main).toHaveCSS('color-scheme', 'dark');
  await checkAccessibility(page);
  await system.check();
  await expect(main).toHaveCSS('color-scheme', 'light');
});

test('login fits narrow and wide viewports and exposes the password toggle', async ({
  page,
}) => {
  await page.goto('/login');
  const desktopBrand = page.getByRole('complementary', {
    name: 'About Ignition',
  });
  const compactHeadline = page
    .getByRole('main')
    .getByText('Control every move.', { exact: true });
  for (const width of [320, 390, 767, 768, 1023, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(desktopBrand).toBeVisible({ visible: width >= 1024 });
    await expect(compactHeadline).toBeVisible({ visible: width < 768 });
    expect(
      await page.locator('html').evaluate((html) => html.scrollWidth),
    ).toBe(width);
  }

  const username = page.getByLabel('Username', { exact: true });
  const password = page.getByLabel('Password', { exact: true });
  await expect(username).toHaveAttribute('placeholder', 'Enter your username');
  await expect(password).toHaveAttribute('placeholder', 'Enter your password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(username).toBeFocused();
  await expect(username).toHaveAccessibleDescription('Enter your username.');
  await password.fill('example password');
  await password.press('Tab');
  const toggle = page.getByRole('button', { name: 'Show password' });
  await expect(toggle).toBeFocused();
  await toggle.press('Space');
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password' }).press('Space');
  await expect(password).toHaveAttribute('type', 'password');
});

test('login shows pending feedback and keeps input after recoverable errors', async ({
  page,
}) => {
  let requests = 0;
  const response = Promise.withResolvers<void>();
  await page.route('**/auth/login', async (route) => {
    requests++;
    if (requests === 1) {
      await response.promise;
      await route.fulfill({
        status: 401,
        json: {
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid credentials',
            details: [],
            requestId: 'test',
          },
        },
      });
      return;
    }
    await route.abort();
  });
  await page.goto('/login');
  const alert = page.getByRole('main').getByRole('alert');
  const username = page.getByLabel('Username', { exact: true });
  const password = page.getByLabel('Password', { exact: true });
  await username.fill('example.user');
  await password.fill('example password');
  await password.press('Enter');
  try {
    await expect(
      page.getByRole('button', { name: 'Signing in…' }),
    ).toBeDisabled();
    await expect(password).toBeDisabled();
    await page.keyboard.press('Enter');
  } finally {
    response.resolve();
  }
  await expect(alert).toHaveText('Invalid username or password.');
  expect(requests).toBe(1);
  await expect(username).toHaveValue('example.user');
  await expect(password).toHaveValue('example password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(alert).toHaveText('Unable to reach Ignition. Please try again.');
});
