// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { failRefresh } from '@/test/failed-refresh';
import { setupRadixDom } from '@/test/radix';
import { vehiclesQuery } from './api';
import type { Vehicle } from './api';
import { VehiclesList } from './vehicles-list';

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

const vehicles = vi.fn();
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.params = '';
});

function vehicle(overrides: Partial<Vehicle>): Vehicle {
  return {
    id: crypto.randomUUID(),
    ownership: 'COMPANY',
    plateNumber: 'NBC 1234',
    brand: 'Mitsubishi',
    model: 'L300',
    company: { id: 'c', name: 'Motorpool' },
    category: { id: 'k', name: 'Pickup' },
    partner: null,
    mvNumber: null,
    orNumber: null,
    hasTopLoad: false,
    owner: null,
    status: 'AVAILABLE',
    manualStatusReason: null,
    currentDriver: null,
    compliance: null,
    latestOdometer: null,
    createdAt: '2026-11-24T01:30:00.000Z',
    updatedAt: '2026-11-24T01:30:00.000Z',
    ...overrides,
  };
}

function page(data: Vehicle[]) {
  return {
    data,
    meta: { page: 1, pageSize: 20, totalItems: data.length, totalPages: 1 },
  };
}

function show(canCreate = true): void {
  const list = vi
    .fn()
    .mockImplementation((path: string) =>
      path.startsWith('/lookups') ? Promise.resolve(page([])) : vehicles(path),
    );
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
      <VehiclesList
        canCreate={canCreate}
        canUpdate={canCreate}
        csrfToken="csrf"
      />
    </QueryClientProvider>,
  );
}

it('lists Company vehicles with plate chips and status badges', async () => {
  vehicles.mockResolvedValue(
    page([
      vehicle({ plateNumber: 'NBC 1234', status: 'AVAILABLE' }),
      vehicle({ plateNumber: 'ABC 9876', status: 'OUT_OF_SERVICE' }),
    ]),
  );
  show();
  expect(await screen.findByRole('link', { name: 'NBC 1234' })).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/vehicles\//),
  );
  expect(
    screen.getByText('Out of service').closest('[data-tone]'),
  ).toHaveAttribute('data-tone', 'neutral');
  expect(screen.getByText('Available').closest('[data-tone]')).toBeNull();
  expect(
    screen.getByRole('button', { name: /New vehicle/ }),
  ).toBeInTheDocument();
  expect(vehicles).toHaveBeenCalledWith('/vehicles');
});

it('opens Edit from a row menu and hides it for read-only roles', async () => {
  vehicles.mockResolvedValue(page([vehicle({ plateNumber: 'NBC 1234' })]));
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Actions for NBC 1234' }),
  );
  expect(
    screen.getByRole('menuitem', { name: 'View profile' }),
  ).toHaveAttribute('href', expect.stringMatching(/^\/vehicles\//));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
  expect(
    await screen.findByRole('dialog', { name: 'Edit NBC 1234' }),
  ).toBeInTheDocument();
  cleanup();
  show(false);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Actions for NBC 1234' }),
  );
  expect(
    screen.queryByRole('menuitem', { name: 'Edit' }),
  ).not.toBeInTheDocument();
});

it('switches to the Personal tab through the URL and hides Company filters', async () => {
  navigation.params = 'ownership=PERSONAL&status=ASSIGNED';
  vehicles.mockResolvedValue(
    page([
      vehicle({
        ownership: 'PERSONAL',
        status: null,
        owner: {
          firstName: 'Example',
          middleName: null,
          lastName: 'Owner',
          department: { id: 'd', name: 'Calapan' },
        },
      }),
    ]),
  );
  show();
  expect(await screen.findByText('Example Owner')).toBeInTheDocument();
  expect(screen.getByText('1 total record')).toBeVisible();
  expect(vehicles).toHaveBeenCalledWith('/vehicles?ownership=PERSONAL');
  expect(
    screen.queryByRole('button', { name: /Status/ }),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'Company' }));
  expect(navigation.replace).toHaveBeenCalledWith('/vehicles', {
    scroll: false,
  });
});

it('searches and resets the page, then shows the filtered empty state with Clear filters', async () => {
  navigation.params = 'page=3&q=nbc';
  vehicles.mockResolvedValue(page([]));
  show();
  expect(
    await screen.findByText('No vehicles match these filters'),
  ).toBeInTheDocument();
  expect(screen.getByText('0 total records')).toBeVisible();
  const search = screen.getByRole('textbox', { name: 'Search vehicles' });
  await userEvent.clear(search);
  await userEvent.type(search, 'L300{Enter}');
  expect(navigation.replace).toHaveBeenCalledWith('/vehicles?q=L300', {
    scroll: false,
  });
  await userEvent.click(
    screen.getAllByRole('button', { name: 'Clear filters' })[0],
  );
  expect(navigation.replace).toHaveBeenLastCalledWith('/vehicles', {
    scroll: false,
  });
});

it('shows the first-run empty state without a create button for read-only roles', async () => {
  vehicles.mockResolvedValue(page([]));
  show(false);
  expect(await screen.findByText('No vehicles yet')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /New vehicle/ }),
  ).not.toBeInTheDocument();
});

it('shows the error and forbidden states', async () => {
  vehicles.mockRejectedValueOnce(
    new ApiError(500, { code: 'INTERNAL_ERROR', message: 'x' }),
  );
  show();
  expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
  cleanup();
  vehicles.mockRejectedValueOnce(
    new ApiError(403, { code: 'FORBIDDEN', message: 'x' }),
  );
  show();
  expect(await screen.findByText('Access denied')).toBeInTheDocument();
});

it('keeps only valid query values', () => {
  const query = vehiclesQuery(
    new URLSearchParams(
      'status=BROKEN&categoryId=x&sort=model:asc&page=1&pageSize=50&q=%20abc%20',
    ),
  );
  expect(query.toString()).toBe('q=abc&pageSize=50');
});

it('keeps the list, and so its open dialogs, when a background refresh fails (TC-UI-12)', async () => {
  vehicles.mockResolvedValue(page([vehicle({ plateNumber: 'NBC 1234' })]));
  show();
  await screen.findByRole('link', { name: 'NBC 1234' });
  await failRefresh(vehicles);
  expect(screen.getByRole('link', { name: 'NBC 1234' })).toBeVisible();
});
