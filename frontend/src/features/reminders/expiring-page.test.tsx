// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { ExpiringPage, expiringQuery } from './expiring-page';
import type { Reminder } from './expiring-page';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ replace: vi.fn(), params: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));

const list = vi.fn();
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.params = '';
});

const reminder: Reminder = {
  kind: 'INSURANCE',
  status: 'EXPIRED',
  dueDate: '2026-11-28',
  daysLeft: -2,
  vehicle: {
    id: 'v1',
    plateNumber: 'NBC 1234',
    brand: 'Mitsubishi',
    model: 'L300',
  },
  driver: null,
  recordId: 'v1',
};

function page(data: Reminder[]) {
  return {
    data,
    meta: { page: 1, pageSize: 20, totalItems: data.length, totalPages: 1 },
  };
}

function show(): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ExpiringPage />
    </QueryClientProvider>,
  );
}

it('lists items as dated facts that open the vehicle Compliance tab', async () => {
  list.mockResolvedValue(page([reminder]));
  show();
  expect(await screen.findByRole('link', { name: 'NBC 1234' })).toHaveAttribute(
    'href',
    '/vehicles/v1?tab=compliance',
  );
  expect(screen.getByText('Expired 28 Nov 2026')).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'Insurance' })).toBeInTheDocument();
  expect(list).toHaveBeenCalledWith('/reminders', expect.anything());
});

it('filters by type through the URL', async () => {
  navigation.params = 'kind=REGISTRATION&page=2';
  list.mockResolvedValue(page([]));
  show();
  expect(
    await screen.findByText('Nothing is expiring soon.'),
  ).toBeInTheDocument();
  expect(list).toHaveBeenCalledWith(
    '/reminders?kind=REGISTRATION&page=2',
    expect.anything(),
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Insurance' }));
  expect(navigation.replace).toHaveBeenCalledWith('/expiring?kind=INSURANCE', {
    scroll: false,
  });
  await userEvent.click(screen.getByRole('tab', { name: 'Top load' }));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    '/expiring?kind=TOP_LOAD',
    { scroll: false },
  );
  await userEvent.click(screen.getByRole('tab', { name: 'All' }));
  expect(navigation.replace).toHaveBeenLastCalledWith('/expiring', {
    scroll: false,
  });
});

it('shows the error and forbidden states', async () => {
  list.mockRejectedValueOnce(
    new ApiError(500, { code: 'INTERNAL_ERROR', message: 'x' }),
  );
  show();
  expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
  cleanup();
  list.mockRejectedValueOnce(
    new ApiError(403, { code: 'FORBIDDEN', message: 'x' }),
  );
  show();
  expect(await screen.findByText('Access denied')).toBeInTheDocument();
});

it('keeps only valid query values', () => {
  expect(
    expiringQuery(
      new URLSearchParams('kind=LICENSE&page=1&pageSize=50'),
    ).toString(),
  ).toBe('pageSize=50');
});

it('lists an expiring license by driver name, linked to the driver (TC-13.1)', async () => {
  navigation.params = 'kind=DRIVER_LICENSE';
  list.mockResolvedValue(
    page([
      {
        kind: 'DRIVER_LICENSE',
        status: 'EXPIRING_SOON',
        dueDate: '2026-12-05',
        daysLeft: 5,
        vehicle: null,
        driver: { id: 'd1', name: 'Juan D. Cruz' },
        recordId: 'd1',
      },
    ]),
  );
  show();
  expect(
    await screen.findByRole('link', { name: 'Juan D. Cruz' }),
  ).toHaveAttribute('href', '/drivers/d1');
  expect(screen.getByRole('cell', { name: 'License' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Licenses' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(list).toHaveBeenCalledWith(
    '/reminders?kind=DRIVER_LICENSE',
    expect.anything(),
  );
});
