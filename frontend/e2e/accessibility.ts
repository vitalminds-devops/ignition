import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function checkAccessibility(page: Page) {
  if (page.context().browser()?.browserType().name() === 'firefox') {
    // Firefox build 1572 can crash when axe and Playwright both read reflected
    // ARIA element references. Let axe resolve the app's ARIA attributes instead.
    // Remove after upgrading past https://github.com/microsoft/playwright/issues/43967.
    await Promise.all(
      page.frames().map((frame) =>
        frame.evaluate(() => {
          const prototype = Element.prototype;
          for (const property of Object.getOwnPropertyNames(prototype)) {
            if (/^aria.*Elements?$/.test(property))
              Reflect.deleteProperty(prototype, property);
          }
        }),
      ),
    );
  }
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    violations.map(({ id, impact, nodes }) => ({
      id,
      impact,
      targets: nodes.map(({ target }) => target),
    })),
  ).toEqual([]);
}
