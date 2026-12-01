import { expect, request, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  checkAccessibility,
  photo,
  seedDriver,
  signInAsDriver,
} from './driver-fixtures';

async function choose(page: Page, label: RegExp) {
  await page.getByRole('button', { name: label }).click();
  await page.getByRole('option').first().click();
  // axe would measure the list mid-fade, at a contrast it never rests at.
  await expect(page.getByRole('listbox')).toBeHidden();
}

async function attachPhoto(page: Page, name: string) {
  await page.getByLabel('Photo of the odometer').setInputFiles(photo(name));
  await expect(page.getByText('Uploaded')).toBeVisible();
}

function next(page: Page) {
  return page.getByRole('button', { name: 'Continue' }).click();
}

test('J2 Driver starts a trip with a photo and 11 items, then ends it', async ({
  page,
  baseURL,
}) => {
  // The longest journey: sign-in, password change, six steps, two uploads, and axe on each.
  test.slow();
  const api = await request.newContext({
    baseURL,
    ignoreHTTPSErrors: baseURL === 'https://127.0.0.1:3443',
    // The API accepts sign-ins and changes only from the app's origin.
    extraHTTPHeaders: {
      Origin: new URL(baseURL ?? 'http://localhost:3000').origin,
    },
  });
  const driver = await seedDriver(api, 'J2');
  await api.dispose();
  await signInAsDriver(page, driver);

  await test.step('Home offers Start trip for the assigned vehicle', async () => {
    await expect(page.getByText(driver.plateNumber).first()).toBeVisible();
    await checkAccessibility(page);
    await page.getByRole('link', { name: 'Start trip' }).click();
    await expect(page).toHaveURL(/\/m\/trips\/new$/);
  });

  await test.step('vehicle, time, and route', async () => {
    await expect(page.getByText(driver.plateNumber)).toBeVisible();
    await choose(page, /^Origin/);
    await choose(page, /^Destination/);
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('odometer in with a photo', async () => {
    await page.getByLabel(/^Odometer in/).fill('1200.5');
    await attachPhoto(page, 'odometer-in.png');
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('all 11 inspection items, one for repair', async () => {
    for (const item of [
      'Brakes',
      'Lights',
      'Oil',
      'Water',
      'Battery',
      'Air',
      'Gas',
      'Engine',
      'Tools',
      'Self',
    ])
      await page.getByRole('radio', { name: `${item}: Good` }).click();
    await page.getByRole('radio', { name: 'Tires: For repair' }).click();
    await expect(page.getByText('11 of 11 answered')).toBeVisible();
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('a tool and the remarks', async () => {
    await page.getByRole('button', { name: 'Add tool' }).click();
    await page.getByLabel('Tool', { exact: true }).fill('Tire wrench');
    await next(page);
    await page.getByLabel('Remarks').fill('Ready to go');
    await next(page);
  });

  await test.step('review and save', async () => {
    await expect(page.getByText('Maintenance will be notified')).toBeVisible();
    await checkAccessibility(page);
    await page.getByRole('button', { name: 'Save trip' }).click();
    await expect(page).toHaveURL(/\/m$/);
    await expect(page.getByRole('link', { name: /End trip/ })).toBeVisible();
  });

  await test.step('end the trip and see the distance', async () => {
    await page.getByRole('link', { name: /End trip/ }).click();
    await expect(page).toHaveURL(/\/end$/);
    await page.getByLabel(/^Odometer out/).fill('1250.5');
    await expect(page.getByText('50 km')).toBeVisible();
    await attachPhoto(page, 'odometer-out.png');
    await checkAccessibility(page);
    await page.getByRole('button', { name: 'End trip' }).click();
    await expect(page.getByText('Completed').first()).toBeVisible();
    await expect(page.getByText('50 km').first()).toBeVisible();
    await checkAccessibility(page);
  });
});
