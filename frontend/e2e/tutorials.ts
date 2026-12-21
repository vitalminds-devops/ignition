import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const tutorialDialog = (page: Page) =>
  page.locator('[data-tutorial][role="dialog"][data-state="open"]');

export async function expectTutorialTipInViewport(
  page: Page,
  title: string,
  primary: string,
) {
  const dialog = tutorialDialog(page);
  const action = dialog.getByRole('button', { name: primary, exact: true });
  await expect(dialog).toHaveAccessibleName(title);
  // Browser intersection ratios for in-bounds controls can differ at fractional pixels.
  await expect(dialog).toBeInViewport({ ratio: 0.999 });
  await expect(
    dialog.getByRole('button', { name: 'Close tutorial', exact: true }),
  ).toBeInViewport({ ratio: 0.999 });
  await expect(action).toBeInViewport({ ratio: 0.999 });
  await expect(action).toBeFocused();
  return dialog;
}

/** Page tutorials that open on first visit and would cover other specs' clicks. Add new `page:` ids here. */
export const PAGE_TUTORIALS = [
  'page:dashboard',
  'page:expiring',
  'page:vehicles',
  'page:vehicle-profile',
  'page:compliance',
  'page:drivers',
  'page:driver-detail',
  'page:assignments',
  'page:reports',
  'page:fuel',
  'page:fuel-entry',
  'page:job-orders',
  'page:job-order-new',
  'page:job-order-edit',
  'page:job-order-detail',
  'page:checklists',
  'page:checklist-detail',
  'page:car-washes',
  'page:car-wash-detail',
  'page:spare-parts',
  'page:spare-part-detail',
  'page:vendors',
  'page:mechanics',
  'page:users',
  'page:user-detail',
  'page:lookups',
  'page:settings',
  'page:audit-log',
  'page:profile',
  'page:change-password',
  'page:home',
  'page:trips',
  'page:trip-detail',
  'page:wash',
  'page:my-vehicle',
  'page:trip-new',
  'page:trip-edit',
  'page:trip-end',
  'page:wash-new',
  'page:outbox',
] as const;

/** Action tutorials that open with their dialog or on a first Download. Add new `action:` ids here. */
export const ACTION_TUTORIALS = [
  'action:vehicle.create',
  'action:vehicle.edit',
  'action:vehicle.manual-status',
  'action:vehicle.clear-status',
  'action:compliance-period.add',
  'action:compliance-period.edit',
  'action:compliance-period.void',
  'action:document.view',
  'action:document.download',
  'action:driver.create',
  'action:driver.edit',
  'action:driver.deactivate',
  'action:driver.activate',
  'action:driver.anonymize',
  'action:driver-login.create',
  'action:assignment.assign',
  'action:assignment.release',
  'action:job-order.submit',
  'action:job-order.approve',
  'action:job-order.return',
  'action:job-order.start',
  'action:job-order.hold',
  'action:job-order.resume',
  'action:job-order.complete',
  'action:job-order.cancel',
  'action:job-order.print',
  'action:job-order-receipt.attach',
  'action:job-order-receipt.remove',
  'action:fuel-entry.create',
  'action:fuel-entry.edit',
  'action:fuel-entry.invoice',
  'action:checklist.edit',
  'action:checklist.complete',
  'action:car-wash.create',
  'action:car-wash.edit',
  'action:photo.view',
  'action:spare-part.create',
  'action:spare-part.edit',
  'action:stock-movement.receive',
  'action:stock-movement.issue',
  'action:stock-movement.return',
  'action:stock-movement.adjust',
  'action:vendor.create',
  'action:vendor.edit',
  'action:mechanic.create',
  'action:mechanic.edit',
  'action:report.export',
  'action:user.create',
  'action:user.edit',
  'action:user.activate',
  'action:user.deactivate',
  'action:user.reset-password',
  'action:user.temporary-password',
  'action:lookup.rename',
  'action:lookup.sort',
  'action:lookup.status',
  'action:account.sign-out',
  'action:outbox.send',
  'action:outbox.discard',
  'action:app.install',
] as const;

/** localStorage entries that mark every page and action tutorial as seen for one account (ADR-0013). */
export function seenTutorialEntries(
  userId: string,
): { name: string; value: string }[] {
  return [...PAGE_TUTORIALS, ...ACTION_TUTORIALS].map((id) => ({
    name: `ignition.tutorial.v1.browser.${userId}.${id}`,
    value: '1',
  }));
}

/** For specs that sign in through the form, before the account id is known. */
export async function skipTutorials(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.startsWith('ignition.tutorial.v1.')
        ? '1'
        : getItem.call(this, key);
    };
  });
}
