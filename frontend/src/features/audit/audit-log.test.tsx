// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { AuditLog } from './audit-log';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

afterEach(cleanup);

it('filters by Manila calendar dates and clears either date independently', async () => {
  const list = vi.fn().mockResolvedValue({
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuditLog />
    </QueryClientProvider>,
  );

  const from = screen.getByRole('button', { name: 'From' });
  const to = screen.getByRole('button', { name: 'To' });
  await user.click(from);
  const fromCalendar = within(
    screen.getByRole('dialog', { name: 'From calendar' }),
  );
  await user.selectOptions(
    fromCalendar.getByLabelText('Choose the Year'),
    '2020',
  );
  await user.selectOptions(
    fromCalendar.getByLabelText('Choose the Month'),
    'Feb',
  );
  await user.click(
    fromCalendar.getByRole('button', { name: /February 20th, 2020/ }),
  );
  await waitFor(() => expect(from).toHaveFocus());
  expect(from).toHaveAccessibleDescription('20 Feb 2020');
  await waitFor(() =>
    expect(list).toHaveBeenCalledWith(
      '/audit-logs?page=1&pageSize=20&from=2020-02-20',
      expect.anything(),
    ),
  );

  await user.click(to);
  const toCalendar = within(
    screen.getByRole('dialog', { name: 'To calendar' }),
  );
  const year = toCalendar.getByLabelText('Choose the Year');
  const month = toCalendar.getByLabelText('Choose the Month');
  await user.selectOptions(year, '2020');
  expect(year).toHaveValue('2020');
  await user.selectOptions(month, 'Feb');
  expect(month).toHaveValue('1');
  expect(
    await toCalendar.findByRole('button', { name: /February 19th, 2020/ }),
  ).toBeDisabled();
  await user.click(
    toCalendar.getByRole('button', { name: /February 29th, 2020/ }),
  );
  await waitFor(() =>
    expect(list).toHaveBeenCalledWith(
      '/audit-logs?page=1&pageSize=20&from=2020-02-20&to=2020-02-29',
      expect.anything(),
    ),
  );

  await user.click(from);
  await user.click(screen.getByRole('button', { name: 'Clear date' }));
  await waitFor(() =>
    expect(list).toHaveBeenCalledWith(
      '/audit-logs?page=1&pageSize=20&to=2020-02-29',
      expect.anything(),
    ),
  );
  expect(from).toHaveFocus();
});
