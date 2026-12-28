// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { saveOfflineCopy } from '@/features/outbox/offline-copy';
import { outboxStore } from '@/features/outbox/outbox-store';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import { getBrowserApi } from '@/lib/api-client';
import type { NewTripContext, TripSummary } from './api';
import { DriverHome } from './driver-home';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

vi.mock('@/features/outbox/outbox-store', () => ({
  OUTBOX_CHANGED: 'ignition:outbox-changed',
  outboxStore: { list: vi.fn() },
}));
vi.mock('@/features/outbox/offline-copy', () => ({
  readOfflineCopy: vi.fn(),
  saveOfflineCopy: vi.fn(),
}));

const DRIVER_ID = 'user-driver';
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

function show(
  context: NewTripContext,
  trips: TripSummary[] = [trip],
  entries: QueuedEntry[] = [],
  vehicleReply?: () => Promise<unknown>,
) {
  vi.mocked(outboxStore.list).mockResolvedValue(entries);
  vi.mocked(saveOfflineCopy).mockResolvedValue();
  const request = vi.fn().mockImplementation((path: string) =>
    path === '/checklists/new-context'
      ? Promise.resolve(context)
      : (vehicleReply?.() ??
        Promise.resolve({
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
        })),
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
      <DriverUserProvider userId={DRIVER_ID}>
        <DriverHome now={new Date('2026-12-01T04:00:00.000Z')} />
      </DriverUserProvider>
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

// The rows keep their place so the trip button below never moves under a tap (#423).
it.each([
  ['while its papers load', () => new Promise<never>(() => {}), 0],
  [
    'when its papers fail to load',
    () => Promise.reject(new Error('offline')),
    2,
  ],
])('keeps the paper rows %s', async (_, vehicleReply, dashes) => {
  show(noOpenTrip, [], [], vehicleReply);
  await screen.findByRole('link', { name: 'Start trip' });
  expect(screen.getByText('Registration')).toBeTruthy();
  expect(screen.getByText('Insurance')).toBeTruthy();
  await waitFor(() => expect(screen.queryAllByText('—')).toHaveLength(dashes));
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
  expect(end.getAttribute('href')).toBe('/m/trips/end?id=trip-2');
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

function queued(overrides: Partial<QueuedEntry>): QueuedEntry {
  return {
    seq: 1,
    localId: 'local-1',
    userId: DRIVER_ID,
    kind: 'CAR_WASH',
    payload: {},
    photos: [],
    capturedAt: '2026-12-01T01:00:00.000Z',
    idempotencyKey: 'key-1',
    confirmWarnings: [],
    checklistId: null,
    startLocalId: null,
    summary: { vehicle, odometerIn: '48302.0' },
    status: 'WAITING',
    error: null,
    ...overrides,
  };
}

const noOpenTrip: NewTripContext = {
  assignedVehicle: { ...vehicle, lastOdometerOut: '48302.0' },
  availableVehicles: [],
  openChecklist: null,
};

it('shows this driver’s Waiting and Needs attention counts, each opening the Outbox', async () => {
  show(
    noOpenTrip,
    [],
    [
      queued({ seq: 1 }),
      queued({ seq: 2 }),
      queued({
        seq: 3,
        status: 'NEEDS_ATTENTION',
        error: { code: 'VEHICLE_DISPOSED', message: 'Disposed.', details: [] },
      }),
      queued({ seq: 4, userId: 'user-other' }),
    ],
  );

  const waiting = await screen.findByRole('link', {
    name: '2 waiting to send',
  });
  const attention = screen.getByRole('link', { name: '1 need attention' });
  expect(waiting.getAttribute('href')).toBe('/m/outbox');
  expect(attention.getAttribute('href')).toBe('/m/outbox');
});

it('hides the Outbox counts when nothing is on the phone', async () => {
  show(noOpenTrip, []);

  await screen.findByRole('link', { name: 'Start trip' });
  expect(screen.queryByText(/waiting to send/)).toBeNull();
});

it('offers End trip for a start trip waiting in the Outbox', async () => {
  show(noOpenTrip, [], [queued({ localId: 'start-1', kind: 'START_TRIP' })]);

  const end = await screen.findByRole('link', { name: /End trip · NBC 1234/ });
  expect(end.getAttribute('href')).toBe('/m/trips/end?start=start-1');
});

it('offers Start trip once the open trip’s end is waiting in the Outbox', async () => {
  show(
    {
      ...noOpenTrip,
      openChecklist: {
        id: 'trip-2',
        vehicle,
        startedAt: '2026-11-30T03:00:00.000Z',
      },
    },
    [],
    [queued({ kind: 'END_TRIP', checklistId: 'trip-2' })],
  );

  expect(await screen.findByRole('link', { name: 'Start trip' })).toBeTruthy();
});
