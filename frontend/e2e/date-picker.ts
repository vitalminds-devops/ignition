import type { Page } from '@playwright/test';

/** Picks `day` (YYYY-MM-DD) in the app's DatePicker labelled `label`. */
export async function chooseDate(page: Page, label: string, day: string) {
  await page.getByRole('button', { name: label, exact: true }).click();
  const target = new Date(`${day}T00:00:00.000Z`);
  const month = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    timeZone: 'UTC',
  }).format(target);
  const calendar = page.getByRole('dialog', { name: `${label} calendar` });
  const number = target.getUTCDate();
  const year = target.getUTCFullYear();
  const date = calendar.getByRole('button', {
    name: new RegExp(`${month} ${number}(st|nd|rd|th), ${year}`),
  });
  if (!(await date.isVisible())) {
    await calendar
      .getByRole('combobox', { name: /year/i })
      .selectOption(String(year));
    await calendar
      .getByRole('combobox', { name: /month/i })
      // The options are short names (Jan), so pick the month by position.
      .selectOption({ index: target.getUTCMonth() });
  }
  await date.click();
}
