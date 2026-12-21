import { expect, test } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  API,
  FLEET_SESSION,
  MAINTENANCE_SESSION,
  apiContext,
  seedDriver,
} from './driver-fixtures';

const compact = { width: 320, height: 568 };
const landscape = { width: 863, height: 360 };
const tour = (page: Page) =>
  page.locator('[data-tutorial][role="dialog"][data-state="open"]');
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });

type SessionState = Awaited<ReturnType<BrowserContext['storageState']>>;

async function addSessionCookies(
  page: Page,
  baseURL: string | undefined,
  state: SessionState,
) {
  // Start with unseen tutorials. WebKit also needs HTTP-compatible cookies on local dev.
  const origin = new URL(baseURL ?? 'http://localhost:3000');
  const loopbackHttp =
    origin.protocol === 'http:' && origin.hostname === 'localhost';
  await page
    .context()
    .addCookies(
      state.cookies.map((cookie) =>
        loopbackHttp && cookie.domain === 'localhost'
          ? { ...cookie, secure: false }
          : cookie,
      ),
    );
}

function officeSession(page: Page, baseURL: string | undefined, file: string) {
  return addSessionCookies(
    page,
    baseURL,
    JSON.parse(readFileSync(file, 'utf8')) as SessionState,
  );
}

async function driverSession(page: Page, baseURL: string | undefined) {
  const { username, temporaryPassword } = await seedDriver(baseURL, 'T8');
  const api = await apiContext(baseURL);
  try {
    const login = await api.post(API + '/auth/login', {
      data: { username, password: temporaryPassword },
    });
    expect(login.status(), 'the assigned driver can sign in').toBe(200);
    const { data } = (await login.json()) as { data: { csrfToken: string } };
    const changed = await api.post(API + '/auth/password', {
      headers: { 'X-CSRF-Token': data.csrfToken },
      data: {
        currentPassword: temporaryPassword,
        newPassword: randomBytes(24).toString('hex'),
      },
    });
    expect(
      changed.status(),
      'the driver can complete the initial password change',
    ).toBe(204);
    await addSessionCookies(page, baseURL, await api.storageState());
  } finally {
    await api.dispose();
  }
}

async function expectTip(page: Page, title: string, primary: string) {
  const dialog = tour(page);
  await expect(dialog).toHaveAccessibleName(title);
  // Browser intersection ratios for in-bounds controls can differ at fractional pixels.
  await expect(dialog).toBeInViewport({ ratio: 0.999 });
  await expect(button(dialog, 'Close tutorial')).toBeInViewport({
    ratio: 0.999,
  });
  await expect(button(dialog, primary)).toBeInViewport({ ratio: 0.999 });
  await expect(button(dialog, primary)).toBeFocused();
  return dialog;
}

async function dismiss(page: Page) {
  await button(tour(page), 'Close tutorial').tap();
  await expect(tour(page)).toBeHidden();
}

test('New job order shows every tip in a short desktop viewport', async ({
  page,
  baseURL,
  hasTouch,
}) => {
  test.skip(hasTouch, 'Desktop reproduction');
  await page.setViewportSize({ width: 1536, height: 736 });
  await officeSession(page, baseURL, MAINTENANCE_SESSION);
  await page.goto('/job-orders/new');

  const first = await expectTip(page, 'Describe the request', 'Next');
  await page.screenshot({
    path: test.info().outputPath('new-job-order.png'),
    scale: 'css',
  });
  await button(first, 'Next').click();
  await button(await expectTip(page, 'Add materials', 'Next'), 'Next').click();
  await button(
    await expectTip(page, 'Save it as a draft', 'Done'),
    'Done',
  ).click();
  await expect(tour(page)).toBeHidden();
});

test.describe('Touch tutorials', () => {
  test.beforeEach(({ hasTouch }) =>
    test.skip(!hasTouch, 'Touch device profile'),
  );

  test('Dashboard keeps the Fleet status step usable after rotation', async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize(compact);
    await officeSession(page, baseURL, FLEET_SESSION);
    await page.goto('/dashboard');
    await button(
      await expectTip(page, 'Move between pages', 'Next'),
      'Next',
    ).tap();
    await button(
      await expectTip(page, 'Find a vehicle by plate', 'Next'),
      'Next',
    ).tap();
    await expectTip(page, 'Check the fleet status', 'Next');
    await page.screenshot({
      path: test.info().outputPath('compact-fleet-status.png'),
      scale: 'css',
    });

    await page.setViewportSize(landscape);
    await button(
      await expectTip(page, 'Check the fleet status', 'Next'),
      'Back',
    ).tap();
    await button(
      await expectTip(page, 'Find a vehicle by plate', 'Next'),
      'Next',
    ).tap();
    await expectTip(page, 'Check the fleet status', 'Next');
    await dismiss(page);
  });

  for (const [label, viewport] of [
    ['compact', compact],
    ['landscape', landscape],
  ] as const) {
    test(`New vehicle tour preserves input at ${label} size`, async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize(viewport);
      await officeSession(page, baseURL, FLEET_SESSION);
      await page.goto('/vehicles');
      await dismiss(page);
      await button(page, 'New vehicle').tap();
      await dismiss(page);

      const form = page.getByRole('dialog', { name: 'New vehicle' });
      const plate = form.getByRole('textbox', { name: 'Plate number' });
      await plate.fill('ABC 1234');
      await button(form, 'Take a tour').tap();
      await button(
        await expectTip(
          page,
          'Fill in the vehicle and its first coverage',
          'Next',
        ),
        'Next',
      ).tap();
      await expectTip(page, 'Complete the vehicle', 'Next');
      await page.keyboard.press('Escape');

      await expect(tour(page)).toBeHidden();
      await expect(plate).toHaveValue('ABC 1234');
      await expect(button(form, 'Take a tour')).toBeFocused();
    });
  }

  test('Reports replay explains an unavailable export and preserves first-use confirmation', async ({
    page,
    baseURL,
  }) => {
    await officeSession(page, baseURL, FLEET_SESSION);
    const downloads: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.endsWith('/reports/fuel-entries')) downloads.push(pathname);
    });
    await page.goto('/reports');
    await dismiss(page);
    await button(page, 'Take a tour').tap();
    const choices = page.getByRole('menuitem');
    await expect(choices).toHaveCount(2);
    await expect
      .poll(() =>
        choices.evaluateAll((items) =>
          Math.min(
            ...items.map((item) =>
              Math.round(item.getBoundingClientRect().height),
            ),
          ),
        ),
      )
      .toBeGreaterThanOrEqual(44);
    await page.getByRole('menuitem', { name: 'Download report' }).tap();
    const explanation = await expectTip(page, 'Download the report', 'Done');
    await expect(explanation).toContainText('Choose a report type');
    await expect(button(explanation, 'Continue')).toHaveCount(0);
    await button(explanation, 'Done').tap();
    await expect(button(page, 'Take a tour')).toBeFocused();

    await button(page, 'Report type').tap();
    await page.getByRole('option', { name: 'Fuel usage' }).tap();
    await button(page, 'Download .xlsx').tap();
    const decision = await expectTip(page, 'Download the report', 'Continue');
    await button(decision, 'Cancel').tap();
    await expect(tour(page)).toBeHidden();
    await expect(page.getByTestId('tutorial-blur')).toHaveCount(0);
    expect(downloads).toHaveLength(0);
  });

  test('Profile starts on first visit and can be replayed after Escape', async ({
    page,
    baseURL,
  }) => {
    await officeSession(page, baseURL, FLEET_SESSION);
    await page.goto('/profile');
    await expectTip(page, 'Update your name', 'Next');
    await page.keyboard.press('Escape');
    await expect(page.locator('#main-content')).toBeFocused();

    await page.reload();
    const replay = button(page, 'Take a tour');
    await expect(replay).toBeVisible();
    await expect(tour(page)).toBeHidden();
    await replay.tap();
    await expectTip(page, 'Update your name', 'Next');
    await dismiss(page);
    await expect(replay).toBeFocused();
  });

  test('Driver tips stay in view from Trips through My vehicle and car wash', async ({
    page,
    baseURL,
  }) => {
    await driverSession(page, baseURL);
    await page.goto('/m');
    await dismiss(page);
    const navigation = page.getByRole('navigation', {
      name: 'Driver navigation',
    });
    await navigation.getByRole('link', { name: 'Trips' }).tap();
    await button(await expectTip(page, 'Find a trip', 'Done'), 'Done').tap();
    await navigation.getByRole('link', { name: 'My vehicle' }).tap();
    await button(
      await expectTip(page, 'Know your vehicle', 'Next'),
      'Next',
    ).tap();
    await button(
      await expectTip(page, 'See its recent trips', 'Done'),
      'Done',
    ).tap();

    await page.goto('/m/wash/new');
    await button(
      await expectTip(page, 'Fill in the wash', 'Next'),
      'Next',
    ).tap();
    await button(
      await expectTip(page, 'Record the car wash', 'Done'),
      'Done',
    ).tap();
    await expect(tour(page)).toBeHidden();
    await expect(
      page.getByRole('dialog', { name: 'New car wash' }),
    ).toBeVisible();
  });
});
