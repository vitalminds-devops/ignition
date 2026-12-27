import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { MAINTENANCE_SESSION } from './driver-fixtures';

// Signed in once by role-sessions.setup.ts, to stay under the API's sign-in limits.
test.use({ storageState: MAINTENANCE_SESSION });

async function openEdit(page: Page, name: string) {
  await page.getByRole('button', { name: 'Actions for ' + name }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  return page.getByRole('dialog', { name: /^Edit / });
}

for (const kind of ['vendor', 'mechanic'] as const) {
  test('manages the ' + kind + ' directory', async ({ page }) => {
    const path = '/' + kind + 's';
    const unique = 'Directory ' + randomBytes(4).toString('hex');
    const name = kind === 'vendor' ? unique : 'Test ' + unique;
    await page.goto(path + '/new');
    await expect(page).toHaveURL(path);
    await expect(
      page
        .locator('table:not([aria-busy="true"])')
        .or(page.getByText('No records found')),
    ).toBeVisible();
    await page.getByRole('button', { name: 'New ' + kind }).click();
    const create = page.getByRole('dialog', { name: 'New ' + kind });
    if (kind === 'vendor') {
      await create.getByLabel('Name', { exact: true }).fill(unique);
    } else {
      await create.getByLabel('First name').fill('Test');
      await create.getByLabel('Last name').fill(unique);
    }
    await create.getByRole('button', { name: 'Add ' + kind }).click();
    await expect(create).toBeHidden();
    const search = page.getByRole('textbox', { name: 'Search ' + kind + 's' });
    await search.fill(unique);
    const searchResult = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === '/api/v1' + path &&
        url.searchParams.get('q') === unique
      );
    });
    await search.press('Enter');
    expect((await searchResult).ok()).toBe(true);
    await expect(page).toHaveURL((url) => url.searchParams.get('q') === unique);
    const row = page.getByRole('row').filter({ hasText: unique });
    await expect(row).toHaveCount(1);

    if (kind === 'vendor') {
      await page.getByRole('button', { name: 'New vendor' }).click();
      await create
        .getByLabel('Name', { exact: true })
        .fill(unique.toUpperCase());
      await create.getByRole('button', { name: 'Add vendor' }).click();
      const invalidName = create.getByLabel('Name', { exact: true });
      await expect(invalidName).toHaveAccessibleDescription(
        'A vendor with this name already exists.',
      );
      await expect(invalidName).toHaveValue(unique.toUpperCase());
      const question = page.getByRole('alertdialog', {
        name: 'Discard your changes?',
      });
      await page.keyboard.press('Escape');
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await expect(invalidName).toHaveValue(unique.toUpperCase());
      await create.getByRole('button', { name: 'Cancel' }).click();
      await question.getByRole('button', { name: 'Discard changes' }).click();
      await expect(create).toBeHidden();
    }

    const edit = await openEdit(page, name);
    await edit.getByLabel(/^Address/).fill('Test workshop');
    await edit.getByRole('switch', { name: 'Active' }).click();
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(edit).toBeHidden();
    await expect(row).toHaveCount(0);
    await page.getByRole('button', { name: 'Status Active' }).click();
    await page.getByRole('option', { name: 'Inactive', exact: true }).click();
    await expect(row).toContainText('Test workshop');
    await expect(row).toContainText('Inactive');
    await openEdit(page, name);
    await edit.getByRole('switch', { name: 'Active' }).click();
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(row).toHaveCount(0);
  });
}
