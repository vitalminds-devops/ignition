// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import type { NewTripContext, TripSummary } from './api';
import { DriverHome } from './driver-home';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const vehicle = {
  id: 'vehicle-1',
  plateNumber: 'NBC 1234',
  brand: 'Toyota',
  model: 'Hilux',
};
const trip: TripSummary = {
  id: 'trip-1',
  vehicle,
  driver: { id: 'driver-1', name: 'Juan D. Cruz' },
  startedAt: '2026-11-30T00:30:00.000Z',
  status: 'COMPLETED',
  isOverdue: false,
  hasIssues: false,
  origin: { id: 'site-1', name: 'Motorpool' },
  destination: { id: 'site-2', name: 'Calapan Port' },
  odometerIn: '48231.5',
  odometerOut: '48302.0',
  distance: '70.5',
};

function show(context: NewTripContext, trips: TripSummary[] = [trip]) {
  const request = vi.fn().mockImplementation((path: string) =>
    path === '/checklists/new-context'
      ? Promise.resolve(context)
      : Promise.resolve({
          ...vehicle,
          compliance: {
            overall: 'EXPIRED',
            registration: {
              status: 'EXPIRED',
              endDate: '2026-11-24',
              daysLeft: null,
            },
            insurance: {
              status: 'ACTIVE',
              endDate: '2027-06-30',
              daysLeft: 211,
            },
          },
        }),
  );
  const list = vi.fn().mockResolvedValue({
    data: trips,
    meta: { page: 1, pageSize: 5, totalItems: trips.length, totalPages: 1 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({ request, list, upload: vi.fn() });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DriverHome now={new Date('2026-12-01T04:00:00.000Z')} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('offers Start trip with the assigned vehicle and its papers', async () => {
  show({
    assignedVehicle: { ...vehicle, lastOdometerOut: '48302.0' },
    availableVehicles: [],
    openChecklist: null,
  });
  const start = await screen.findByRole('link', { name: 'Start trip' });
  expect(start.getAttribute('href')).toBe('/m/trips/new');
  expect(screen.getAllByText('NBC 1234').length).toBeGreaterThan(0);
  expect(await screen.findByText('Expired 24 Nov 2026')).toBeTruthy();
  expect(screen.getByText('Valid to 30 Jun 2027')).toBeTruthy();
  expect(screen.getByRole('link', { name: /Calapan Port/ })).toBeTruthy();
});

it('offers End trip for an open trip and flags it Overdue after 24 hours', async () => {
  show({
    assignedVehicle: { ...vehicle, lastOdometerOut: null },
    availableVehicles: [],
    openChecklist: {
      id: 'trip-2',
      vehicle,
      startedAt: '2026-11-30T03:00:00.000Z',
    },
  });
  const end = await screen.findByRole('link', { name: /End trip/ });
  expect(end.getAttribute('href')).toBe('/m/trips/trip-2/end');
  expect(screen.getByText('Overdue')).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Start trip' })).toBeNull();
});

it('lets a driver without a vehicle still start a trip', async () => {
  show(
    {
      assignedVehicle: null,
      availableVehicles: [{ ...vehicle, lastOdometerOut: null }],
      openChecklist: null,
    },
    [],
  );
  expect(
    await screen.findByText(
      'No vehicle assigned. You can still start a trip with an available vehicle.',
    ),
  ).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Start trip' })).toBeTruthy();
  expect(screen.getByText('No trips yet')).toBeTruthy();
});
