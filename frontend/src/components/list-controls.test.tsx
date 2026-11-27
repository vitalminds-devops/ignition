// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { chooseSelectOption, setupRadixDom } from '@/test/radix';
import { FilterBar } from './list-controls';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/vehicles',
  useSearchParams: () => new URLSearchParams('page=2&status=ACTIVE'),
}));

setupRadixDom();
afterEach(() => {
  cleanup();
  push.mockClear();
});

it.each([
  ['Inactive', '/vehicles?status=INACTIVE'],
  ['All', '/vehicles'],
])('applies %s and clears the old page', async (option, href) => {
  render(
    <FilterBar
      filters={[
        {
          name: 'status',
          label: 'Status',
          options: [
            { value: 'ACTIVE', label: 'Active' },
            { value: 'INACTIVE', label: 'Inactive' },
          ],
        },
      ]}
    />,
  );
  await chooseSelectOption('Status', option);
  await userEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  expect(push).toHaveBeenCalledWith(href);
});
