// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { Vehicle, VehicleSummary } from './api';
import { litersByMonth, VehicleOverviewTab } from './vehicle-overview-tab';
import { VehicleProfileView } from './vehicle-profile';
import type { ProfilePermissions } from './vehicle-profile';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ params: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));

const request = vi.fn();
const list = vi.fn().mockResolvedValue({
  data: [],
  meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.params = '';
});

function summary(fuel: Partial<VehicleSummary['fuel']> = {}): VehicleSummary {
  return {
    from: '2026-11-01',
    to: '2026-11-30',
    fuel: {
      entries: 2,
      liters: '50.000',
      spend: { amount: '3000.50', currency: 'PHP' },
      distance: '600.0',
      kmPerLiter: '12.00',
      ...fuel,
    },
    maintenance: {
      jobOrders: 0,
      totalCost: { amount: '0.00', currency: 'PHP' },
    },
  };
}

function withApi(node: React.ReactNode): void {
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {node}
    </QueryClientProvider>,
  );
}

it('shows liters, spend, distance, and km per liter for the range (TC-06.2)', async () => {
  request.mockResolvedValueOnce(summary());
  withApi(<VehicleOverviewTab vehicleId="v1" range="" canReadFuel={false} />);
  expect(await screen.findByText('12.00')).toBeInTheDocument();
  expect(screen.getByText('600 km')).toBeInTheDocument();
  expect(screen.getByText('₱3,000.50')).toBeInTheDocument();
  expect(screen.getByText('1 Nov 2026 to 30 Nov 2026')).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith('/vehicles/v1/summary', {
    signal: expect.any(AbortSignal) as unknown,
  });
});

it('says Not enough data with fewer than two readings (TC-BR-15)', async () => {
  request.mockResolvedValueOnce(
    summary({ entries: 1, distance: null, kmPerLiter: null }),
  );
  withApi(
    <VehicleOverviewTab
      vehicleId="v1"
      range="from=2026-10-01"
      canReadFuel={false}
    />,
  );
  expect(await screen.findByText('Not enough data')).toBeInTheDocument();
  expect(screen.getByText('Needs two odometer readings')).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith(
    '/vehicles/v1/summary?from=2026-10-01',
    expect.anything(),
  );
});

it('keeps the hidden fuel chart out of the tab order (TC-UI-11)', async () => {
  // With an observer the chart measures 0 px in jsdom and draws nothing.
  vi.stubGlobal('ResizeObserver', undefined);
  request.mockResolvedValueOnce(summary());
  list.mockResolvedValueOnce({
    data: [{ purchaseDate: '2026-11-03', liters: '50.000' }],
    meta: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
  });
  withApi(
    <VehicleOverviewTab vehicleId="v1" range="from=2026-11-01" canReadFuel />,
  );
  const figure = await screen.findByRole('figure');
  const chart = figure.querySelector('[aria-hidden="true"]');
  expect(chart?.querySelector('svg')).toBeInTheDocument();
  expect(chart?.querySelector('[tabindex="0"]')).toBeNull();
});

it('groups liters by month without float drift', () => {
  expect(
    litersByMonth(
      [
        { purchaseDate: '2026-11-03', liters: '0.100' },
        { purchaseDate: '2026-10-31', liters: '30.000' },
        { purchaseDate: '2026-11-02', liters: '0.200' },
      ],
      2026,
    ),
  ).toEqual([
    { month: 'Jan 2026', liters: 0 },
    { month: 'Feb 2026', liters: 0 },
    { month: 'Mar 2026', liters: 0 },
    { month: 'Apr 2026', liters: 0 },
    { month: 'May 2026', liters: 0 },
    { month: 'Jun 2026', liters: 0 },
    { month: 'Jul 2026', liters: 0 },
    { month: 'Aug 2026', liters: 0 },
    { month: 'Sep 2026', liters: 0 },
    { month: 'Oct 2026', liters: 30 },
    { month: 'Nov 2026', liters: 0.3 },
    { month: 'Dec 2026', liters: 0 },
  ]);
});

const permissions: ProfilePermissions = {
  canUpdateVehicle: false,
  canReadCompliance: true,
  canReadHistory: true,
  canReadAssignments: true,
  canAssign: false,
  canDeactivateDriver: false,
  canRecordFuel: false,
  canReadSummary: true,
  canReadFuel: true,
  canReadParts: true,
  canUpdateFuel: false,
  canReadJobOrders: true,
  canCreateJobOrder: false,
  canReadChecklists: false,
  canReadCarWashes: false,
  canCreate: false,
  canUpdate: false,
  canVoid: false,
};

function vehicle(ownership: Vehicle['ownership']): Vehicle {
  return {
    id: 'v1',
    ownership,
    plateNumber: 'NBC 1234',
    brand: 'Toyota',
    model: 'Vios',
    company: null,
    category: null,
    partner: null,
    mvNumber: null,
    orNumber: null,
    hasTopLoad: false,
    owner: null,
    status: ownership === 'COMPANY' ? 'AVAILABLE' : null,
    manualStatusReason: null,
    currentDriver: null,
    compliance: null,
    latestOdometer: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };
}

it.each([
  [
    'COMPANY',
    [
      'Overview',
      'Compliance',
      'Job orders',
      'Fuel',
      'Assignments',
      'Parts',
      'History',
    ],
  ],
  ['PERSONAL', ['Overview', 'Fuel', 'History']],
] as const)(
  'shows the %s vehicle tabs, Overview first (BR-07a)',
  (ownership, tabs) => {
    request.mockResolvedValue(summary());
    withApi(
      <VehicleProfileView
        vehicle={vehicle(ownership)}
        csrfToken="c"
        permissions={permissions}
      />,
    );
    const list = screen.getByRole('tablist', { name: 'Vehicle sections' });
    expect(
      within(list)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(tabs);
    expect(within(list).getByRole('tab', { name: 'Overview' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  },
);
