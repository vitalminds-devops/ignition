import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { checkAccessibility } from './accessibility';
import { ADMIN_SESSION } from './driver-fixtures';
import { tutorialDialog } from './tutorials';

// Signed in once by role-sessions.setup.ts, to stay under the API's sign-in limits.
test.use({ storageState: ADMIN_SESSION });

const accountButton = (page: Page) =>
  page.getByRole('button', { name: 'Account menu' });
const settings = (page: Page) =>
  page.getByRole('dialog', { name: 'Account settings' });

async function openSettings(page: Page): Promise<void> {
  await accountButton(page).click();
  await page.getByRole('menuitem', { name: 'Account settings' }).click();
  await expect(settings(page)).toBeVisible();
}

test('saves the job title from the account window (TC-UI-14)', async ({
  page,
}) => {
  await page.goto('/vehicles');
  const jobTitle = settings(page).getByLabel('Job title');
  const save = async (value: string) => {
    await jobTitle.fill(value);
    await settings(page).getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Profile saved.')).toBeVisible();
    await page.reload();
    await openSettings(page);
    await expect(jobTitle).toHaveValue(value);
  };

  await openSettings(page);
  const original = await jobTitle.inputValue();
  await save('Test title ' + Date.now());
  // The specs share this account.
  await save(original);
});

test('keeps the sidebar collapsed after a reload (TC-UI-14)', async ({
  page,
}) => {
  await page.goto('/vehicles');
  await openSettings(page);
  await page.getByRole('tab', { name: 'Appearance' }).click();
  await page.getByRole('switch', { name: 'Collapse the sidebar' }).click();
  await page.keyboard.press('Escape');
  await expect(accountButton(page)).toBeFocused();
  await page.reload();

  await expect(
    page.getByRole('button', { name: 'Toggle office navigation' }),
  ).toHaveAttribute('aria-expanded', 'false');
  await expect(accountButton(page)).toBeInViewport({ ratio: 1 });
});

for (const theme of ['Light', 'Dark']) {
  test(`the account menu and every section are accessible in ${theme} (TC-UI-14)`, async ({
    page,
  }) => {
    await page.goto('/vehicles');
    await accountButton(page).click();
    await page.getByRole('menuitemradio', { name: theme + ' theme' }).click();
    // Radix hides the page behind an open menu but leaves its links focusable, which axe reports.
    await checkAccessibility(page, '[role="menu"]');
    await page.getByRole('menuitem', { name: 'Account settings' }).click();
    for (const section of [
      'Account',
      'Your access',
      'Appearance',
      'Shortcuts and tours',
    ]) {
      await page.getByRole('tab', { name: section, exact: true }).click();
      await expect(
        page.getByRole('tabpanel', { name: section, exact: true }),
      ).toBeVisible();
      await checkAccessibility(page);
    }
  });
}

test('works from the phone menu, sign-out tip included (TC-UI-14)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 780 });
  // The other specs share this session, so the server must not end it.
  await page.route('**/api/v1/auth/logout', (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.goto('/vehicles');
  const menu = page.getByRole('button', { name: 'Toggle office navigation' });
  await menu.click();
  await openSettings(page);
  for (const tab of await settings(page).getByRole('tab').all()) {
    await tab.click();
    expect(
      await settings(page).evaluate(
        (dialog) => dialog.scrollWidth - dialog.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  }
  await checkAccessibility(page);
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();

  // The shared session starts with every tip seen.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (key.endsWith('action:account.sign-out')) localStorage.removeItem(key);
  });
  await menu.click();
  await accountButton(page).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  const signedOut = page.waitForRequest('**/api/v1/auth/logout');
  await tutorialDialog(page).getByRole('button', { name: 'Continue' }).click();
  await signedOut;
});

test('opens from the old Profile address (TC-UI-14)', async ({ page }) => {
  await page.goto('/profile');
  await expect(page).toHaveURL('/dashboard?settings=account');
  await expect(settings(page)).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(settings(page)).toBeHidden();
  await expect(page).toHaveURL('/dashboard');
  await openSettings(page);
});
