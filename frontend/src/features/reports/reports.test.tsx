// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { Reports } from './reports';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it('previews worksheets and refreshes with Manila calendar dates', async () => {
  // It is already March in Manila and still February in UTC.
  vi.setSystemTime(new Date('2028-02-29T16:00:00.000Z'));
  const request = vi.fn().mockResolvedValue({
    filters: { from: null, to: null, plateNumber: null },
    sheets: [
      {
        name: 'Fuel entries',
        headers: ['Plate number'],
        rows: Array.from({ length: 20 }, (_, index) => [`TEST ${160 + index}`]),
        hasMore: true,
      },
      {
        name: 'Fuel efficiency',
        headers: ['Plate number'],
        rows: [],
        hasMore: false,
      },
    ],
  });
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    upload: vi.fn(),
    list: vi.fn().mockResolvedValue({ data: [], meta: { totalPages: 1 } }),
  });

  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Reports reportTypes={['fuel-entries']} />
    </QueryClientProvider>,
  );

  const preview = screen.getByRole('button', { name: 'Preview report' });
  expect(preview).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Report type' }));
  await user.click(screen.getByRole('option', { name: 'Fuel usage' }));
  await user.click(preview);
  expect(await screen.findByRole('cell', { name: 'TEST 160' })).toBeVisible();
  expect(screen.getByText(/showing the first 20 rows/i)).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'Fuel efficiency' }));
  expect(screen.getByText('No records match these filters.')).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Last month' }));
  expect(
    screen.getByText('Filters changed. Preview the report again.'),
  ).toBeVisible();
  await user.click(preview);
  expect(request).toHaveBeenLastCalledWith(
    '/reports/fuel-entries/preview?from=2028-02-01&to=2028-02-29',
  );
  await screen.findByRole('cell', { name: 'TEST 160' });
  await user.click(screen.getByRole('button', { name: 'This month' }));
  await user.click(preview);
  expect(request).toHaveBeenLastCalledWith(
    '/reports/fuel-entries/preview?from=2028-03-01&to=2028-03-31',
  );
  await screen.findByRole('cell', { name: 'TEST 160' });
  await user.click(screen.getByRole('button', { name: 'Clear dates' }));
  await user.click(preview);
  expect(request).toHaveBeenLastCalledWith('/reports/fuel-entries/preview');
});
