import { expect, test } from '@playwright/test';
import { checkAccessibility } from './accessibility';
import { ADMIN_SESSION } from './driver-fixtures';

// Signed in once by role-sessions.setup.ts, to stay under the API's sign-in limits.
test.use({ storageState: ADMIN_SESSION });

test('asks before leaving an office form with unsaved changes (TC-UI-12)', async ({
  page,
}) => {
  const browserWarnings: string[] = [];
  page.on('dialog', (dialog) => {
    browserWarnings.push(dialog.type());
    void dialog.dismiss();
  });
  const nav = page.getByRole('navigation', { name: 'Office navigation' });
  const days = page.getByLabel('Reminder window');
  const question = page.getByRole('alertdialog', {
    name: 'Discard your changes?',
  });
  const keepEditing = async () => {
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toBeHidden();
    await expect(page).toHaveURL('/admin/settings');
    await expect(days).toHaveValue('45');
  };
  const discard = () =>
    question.getByRole('button', { name: 'Discard changes' }).click();
  const goBack = () => page.evaluate(() => window.history.back());

  await page.goto('/admin/lookups');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Lookups' }),
  ).toBeVisible();
  await nav.getByRole('link', { name: 'Settings' }).click();
  await expect(days).toBeVisible();

  await test.step('nothing changed: a link leaves at once', async () => {
    await nav.getByRole('link', { name: 'Lookups' }).click();
    await expect(page).toHaveURL('/admin/lookups');
    await nav.getByRole('link', { name: 'Settings' }).click();
  });

  await test.step('a link, Back, plate search, and reload ask first', async () => {
    await days.click();
    await days.fill('45');
    await nav.getByRole('link', { name: 'Vehicles' }).click();
    await expect(question).toBeVisible();
    await checkAccessibility(page);
    await keepEditing();
    await expect(nav.getByRole('link', { name: 'Vehicles' })).toBeFocused();

    await days.focus();
    await goBack();
    await keepEditing();
    await expect(days).toBeFocused();

    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').last().fill('TEST STOCK');
    await page.getByRole('option', { name: /TEST STOCK/ }).click();
    await keepEditing();
    await expect(page.locator('#main-content')).toBeFocused();

    expect(browserWarnings).toEqual([]);
    await page.evaluate(() => window.location.reload());
    await expect.poll(() => browserWarnings).toEqual(['beforeunload']);
    await expect(days).toHaveValue('45');
  });

  await test.step('discarding goes back', async () => {
    await goBack();
    await discard();
    await expect(page).toHaveURL('/admin/lookups');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Lookups' }),
    ).toBeVisible();
  });

  await test.step('the phone menu asks too', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const openMenu = () =>
      page.getByRole('button', { name: 'Toggle office navigation' }).click();
    await openMenu();
    await nav.getByRole('link', { name: 'Settings' }).click();
    await days.fill('45');
    await openMenu();
    await nav.getByRole('link', { name: 'Vehicles' }).click();
    await expect(question).toBeVisible();
    await discard();
    await expect(page).toHaveURL('/vehicles');
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  await test.step('sign-out asks once, then goes through', async () => {
    // The other specs share this session, so the server must not end it.
    await page.route('**/api/v1/auth/logout', (route) =>
      route.fulfill({ status: 204 }),
    );
    await page.goto('/admin/settings');
    await days.fill('45');
    await page.locator('[data-tour="account-menu"]').click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    const signedOut = page.waitForResponse('**/api/v1/auth/logout');
    await discard();
    await signedOut;
    await expect(page).not.toHaveURL('/admin/settings');
    expect(browserWarnings).toEqual(['beforeunload']);
  });
});

test('asks before a new job order or a new vehicle is lost (TC-UI-12)', async ({
  page,
}) => {
  const question = page.getByRole('alertdialog', {
    name: 'Discard your changes?',
  });
  const answer = (name: string) =>
    question.getByRole('button', { name }).click();

  await page.goto('/job-orders/new');
  const complaint = page.getByLabel(/^Complaint/);
  await complaint.click();
  await complaint.fill('Test brakes squeal');
  await page
    .getByRole('navigation', { name: 'Office navigation' })
    .getByRole('link', { name: 'Vehicles' })
    .click();
  await answer('Keep editing');
  await expect(complaint).toHaveValue('Test brakes squeal');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await answer('Discard changes');
  await expect(page).toHaveURL('/job-orders');

  await page.goto('/vehicles');
  await page.getByRole('button', { name: 'New vehicle' }).click();
  const dialog = page.getByRole('dialog', { name: 'New vehicle' });
  await dialog.getByLabel('Model').fill('Hilux');
  await page.keyboard.press('Escape');
  await checkAccessibility(page);
  await answer('Keep editing');
  await expect(dialog.getByLabel('Model')).toHaveValue('Hilux');
  await expect(dialog.getByLabel('Model')).toBeFocused();
  await page.keyboard.press('Escape');
  await answer('Discard changes');
  await expect(dialog).toBeHidden();
});
