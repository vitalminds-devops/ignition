import { expect, test } from '@playwright/test';
import { checkAccessibility } from './accessibility';
import {
  OFFLINE_CACHE_TIMEOUT_MS,
  seedDriver,
  signInAsDriver,
} from './driver-fixtures';

test('Driver opens Account settings from the phone header (TC-UI-14)', async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  test.slow();
  await signInAsDriver(page, await seedDriver(baseURL, 'T14'));
  const accountButton = page.getByRole('button', { name: 'Account menu' });
  const menu = page.getByRole('menu');
  const settings = page.getByRole('dialog', { name: 'Account settings' });
  const close = settings.getByRole('button', { name: 'Close' });
  const openSettings = async () => {
    await accountButton.click();
    await page.getByRole('menuitem', { name: 'Account settings' }).click();
    await expect(settings).toBeVisible();
  };
  const fullSize = page.viewportSize() ?? { width: 412, height: 839 };

  for (const theme of ['Dark', 'Light']) {
    await test.step(`every section fits and is accessible in ${theme}`, async () => {
      await page.setViewportSize({ width: 320, height: 640 });
      await accountButton.click();
      await page.getByRole('menuitemradio', { name: theme + ' theme' }).click();
      await expect(menu).toBeInViewport({ ratio: 0.99 });
      await checkAccessibility(page, '[role="menu"]');
      await page.getByRole('menuitem', { name: 'Account settings' }).click();
      for (const name of ['Account', 'Your access', 'Appearance', 'Help']) {
        await settings.getByRole('tab', { name, exact: true }).click();
        await expect(
          settings.getByRole('tabpanel', { name, exact: true }),
        ).toBeVisible();
        expect(
          await settings.evaluate(
            (dialog) => dialog.scrollWidth - dialog.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
        await checkAccessibility(page);
      }
      await close.click();
      await expect(accountButton).toBeFocused();
      await page.setViewportSize(fullSize);
    });
  }

  await test.step('all four sections show without scrolling at 390 px', async () => {
    await page.setViewportSize({ width: 390, height: 780 });
    await openSettings();
    await expect(settings.getByRole('tab', { name: 'Help' })).toBeInViewport({
      ratio: 0.99,
    });
    await close.click();
    await page.setViewportSize(fullSize);
  });

  await test.step('a trip form keeps its choices while the profile is saved', async () => {
    await page.goto('/m/trips/new');
    const origin = page.getByRole('button', { name: /^Origin/ });
    await origin.click();
    const option = page.getByRole('option').first();
    const chosen = await option.innerText();
    await option.click();
    await expect(origin).toContainText(chosen);

    await openSettings();
    await settings.getByLabel('Job title').fill('Test driver');
    await settings.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Profile saved.')).toBeVisible();
    await close.click();
    await expect(settings).toBeHidden();
    await expect(origin).toContainText(chosen);
  });

  await test.step('Help leads to the Outbox', async () => {
    await page.goto('/m');
    await openSettings();
    await settings.getByRole('tab', { name: 'Help' }).click();
    await settings.getByRole('link', { name: 'Open Outbox' }).click();
    await expect(page).toHaveURL('/m/outbox');
    await expect(settings).toBeHidden();
  });

  await test.step('the old Profile address opens it over Home', async () => {
    await page.goto('/profile');
    await expect(page).toHaveURL('/m?settings=account');
    await expect(settings).toBeVisible();
    await close.click();
    await expect(settings).toBeHidden();
    await expect(page).toHaveURL('/m');
  });

  // The service worker needs a production build, and offline runs on Chromium.
  if (browserName !== 'chromium' || !process.env.PLAYWRIGHT_BASE_URL) return;
  await test.step('a save that loses signal says so and keeps the draft', async () => {
    const jobTitle = settings.getByLabel('Job title');
    await openSettings();
    await context.setOffline(true);
    await jobTitle.fill('Unsent title');
    await settings.getByRole('button', { name: 'Save profile' }).click();
    await expect(settings.getByRole('alert')).toContainText(
      'Unable to reach Ignition',
    );
    await expect(jobTitle).toHaveValue('Unsent title');
    await context.setOffline(false);
    await settings.getByRole('button', { name: 'Discard' }).click();
    await close.click();
  });
  await test.step('Home opens without settings when there is no signal', async () => {
    await expect
      .poll(() => page.evaluate(async () => !!(await caches.match('/m'))), {
        timeout: OFFLINE_CACHE_TIMEOUT_MS,
      })
      .toBe(true);
    await page.goto('/m?settings=account');
    await expect(settings).toBeVisible();
    await context.setOffline(true);
    await page.goto('/m');
    await expect(
      page.getByRole('navigation', { name: 'Driver navigation' }),
    ).toBeVisible();
    await expect(settings).toBeHidden();
    await openSettings();
    await context.setOffline(false);
  });
});
