import { expect, test } from '@playwright/test';
import { checkAccessibility } from './accessibility';
import { photo, seedDriver, signInAsDriver } from './driver-fixtures';

test('J6 Driver records a car wash with a photo and sees it under Wash', async ({
  page,
  baseURL,
}) => {
  test.slow();
  const driver = await seedDriver(baseURL, 'J6');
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
      .getByLabel('Notes', { exact: false })
      .fill('Exterior and wheels washed.');
    await page.getByLabel('Wash photo').setInputFiles(photo('wash.png'));
    await expect(page.getByText('Uploaded')).toBeVisible();
    const save = page.getByRole('button', { name: 'Record car wash' });
    const location = page.getByLabel('Location', { exact: true });
    await save.click();
    await expect(location).toBeFocused();
    await expect(location).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Notes', { exact: false })).toHaveValue(
      'Exterior and wheels washed.',
    );
    await expect(page.getByText('Uploaded')).toBeVisible();
    await location.fill('Motorpool wash bay');

    // Back and Close ask before the wash is lost (TC-UI-12).
    const question = page.getByRole('alertdialog', {
      name: 'Discard your changes?',
    });
    const leave = [
      () => page.evaluate(() => window.history.back()),
      () => page.getByRole('button', { name: 'Close' }).click(),
    ];
    for (const step of leave) {
      await step();
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await expect(question).toBeHidden();
      await expect(page).toHaveURL(/\/m\/wash\/new$/);
      await expect(location).toHaveValue('Motorpool wash bay');
    }
    await save.click();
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
