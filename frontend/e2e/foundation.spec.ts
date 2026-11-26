import { expect, test } from '@playwright/test';

test('displays VMS and reaches the web health check', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'VMS' }),
  ).toBeVisible();

  const link = page.getByRole('link', { name: 'Web health check' });
  await expect(link).toHaveAttribute('href', '/healthz');
  await expect(link).toBeVisible();

  const response = await page.request.get('/healthz');
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ status: 'ok' });
  expect(response.headers()['x-frame-options']).toBe('DENY');
});
