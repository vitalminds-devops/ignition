import { expect, request, test } from '@playwright/test';
import {
  checkAccessibility,
  photo,
  seedDriver,
  signInAsDriver,
} from './driver-fixtures';

test('J6 Driver records a car wash with a photo and sees it under Wash', async ({
  page,
  baseURL,
}) => {
  test.slow();
  const origin = new URL(baseURL ?? 'http://localhost:3000').origin;
  const api = await request.newContext({
    baseURL,
    ignoreHTTPSErrors: origin === 'https://127.0.0.1:3443',
    extraHTTPHeaders: { Origin: origin },
  });
  const driver = await seedDriver(api, 'J6');
  await api.dispose();
  await signInAsDriver(page, driver);

  await test.step('Wash opens an empty list and defaults the new form to the assignment', async () => {
    await page.getByRole('link', { name: 'Wash', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'No car washes yet' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'New car wash' }).click();
    await expect(page).toHaveURL(/\/m\/wash\/new$/);
    await expect(page.getByLabel('Vehicle', { exact: true })).toContainText(
      driver.plateNumber,
    );
    await expect(page.getByLabel('Wash date')).not.toHaveText('Choose a date');
    await expect(page.getByLabel('Driver', { exact: true })).toHaveCount(0);
    await checkAccessibility(page);
  });

  await test.step('Attach the wash photo and save', async () => {
    await page
      .getByLabel('Location', { exact: true })
      .fill('Motorpool wash bay');
    await page
      .getByLabel('Notes', { exact: false })
      .fill('Exterior and wheels washed.');
    await page.getByLabel('Wash photo').setInputFiles(photo('wash.png'));
    await expect(page.getByText('Uploaded')).toBeVisible();
    await page.getByRole('button', { name: 'Record car wash' }).click();
    await expect(page).toHaveURL(/\/m\/wash$/);
    await expect(page.getByText('Motorpool wash bay')).toBeVisible();
    await expect(page.getByText(driver.plateNumber)).toBeVisible();
    await checkAccessibility(page);
  });

  await test.step('The saved photo is readable and the record belongs to the driver', async () => {
    await page.getByRole('button', { name: 'View wash photo' }).click();
    const dialog = page.getByRole('dialog', { name: 'Wash photo' });
    await expect(dialog).toBeVisible();
    await expect
      .poll(() =>
        dialog
          .getByRole('img', { name: 'Car wash photo' })
          .evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBeGreaterThan(0);
    await dialog.getByRole('button', { name: 'Close' }).click();
    const response = await page.request.get('/api/v1/car-washes');
    expect(response.status()).toBe(200);
    expect((await response.json()).data).toMatchObject([
      {
        driver: { id: driver.driverId },
        vehicle: { id: driver.vehicleId },
        location: 'Motorpool wash bay',
      },
    ]);
  });

  await test.step('My vehicle shows the assigned vehicle and its compliance', async () => {
    await page.goto('/m/vehicle');
    await expect(
      page.getByRole('heading', { name: 'My vehicle' }),
    ).toBeVisible();
    await expect(page.getByText(driver.plateNumber)).toBeVisible();
    await expect(page.getByText('Registration', { exact: true })).toBeVisible();
    await expect(page.getByText('Insurance', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Recent trips' }),
    ).toBeVisible();
    await checkAccessibility(page);
  });
});
