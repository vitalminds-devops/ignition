import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';

export function setupRadixDom(): void {
  const originalScroll = Object.getOwnPropertyDescriptor(
    Element.prototype,
    'scrollIntoView',
  );
  beforeEach(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(function mockResizeObserver() {
        return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
      }),
    );
  });
  afterEach(() => {
    if (originalScroll)
      Object.defineProperty(
        Element.prototype,
        'scrollIntoView',
        originalScroll,
      );
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    vi.unstubAllGlobals();
  });
}

export async function chooseSelectOption(
  label: string,
  name: string,
): Promise<void> {
  (await screen.findByRole('combobox', { name: label })).focus();
  await userEvent.keyboard('{Enter}');
  (await screen.findByRole('option', { name })).focus();
  await userEvent.keyboard('{Enter}');
}
