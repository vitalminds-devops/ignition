// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriverWashList } from '@/features/car-washes/driver-wash-list';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import {
  readOfflineCopy,
  saveOfflineCopy,
} from '@/features/outbox/offline-copy';
import { outboxStore } from '@/features/outbox/outbox-store';
import type { NewTripContext, Trip, TripSummary } from '@/features/trips/api';
import { DriverHome } from '@/features/trips/driver-home';
import { MyVehicle } from '@/features/trips/my-vehicle';
import { TripDetail } from '@/features/trips/trip-detail';
import { TripList } from '@/features/trips/trip-list';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { TakeATourButton } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { TutorialProvider } from './tutorial-provider';

// TC-44.3 (T-7.3): driver record and navigation page tutorials.

setupRadixDom();
setupTutorialLayout();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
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

const vehicle = {
  id: 'vehicle-1',
  plateNumber: 'NBC 1234',
  brand: 'Toyota',
  model: 'Hilux',
};
const summary: TripSummary = {
  id: 'trip-1',
  vehicle,
  driver: { id: 'driver-1', name: 'Sample Driver' },
  startedAt: '2026-11-30T00:30:00.000Z',
  status: 'OPEN',
  isOverdue: false,
  hasIssues: false,
  origin: { id: 'site-1', name: 'Motorpool' },
  destination: { id: 'site-2', name: 'Calapan Port' },
  odometerIn: '48231.5',
  odometerOut: null,
  distance: null,
};
const trip: Trip = {
  ...summary,
  odometerInPhoto: { id: 'photo-in', hasThumbnail: false },
  odometerOutPhoto: null,
  completedAt: null,
  inspection: {
    brakes: 'GOOD',
    lights: 'GOOD',
    oil: 'GOOD',
    water: 'GOOD',
    battery: 'GOOD',
    air: 'GOOD',
    gas: 'GOOD',
    engine: 'GOOD',
    tools: 'GOOD',
    tires: 'GOOD',
    self: 'GOOD',
  },
  tools: [],
  remarks: 'Sample remarks',
  comments: null,
  createdBy: { id: 'user-driver', name: 'Sample Driver' },
  allowedActions: ['update'],
};
const noOpenTrip: NewTripContext = {
  assignedVehicle: { ...vehicle, lastOdometerOut: '48231.5' },
  availableVehicles: [],
  openChecklist: null,
};
const page = <T,>(data: T[]) => ({
  data,
  meta: { page: 1, pageSize: 20, totalItems: data.length, totalPages: 1 },
});

let accountCount = 0;
let userId = '';
let context = noOpenTrip;
const request = vi.fn();
const list = vi.fn();
beforeEach(() => {
  accountCount += 1;
  userId = `driver-user-${accountCount}`;
  context = noOpenTrip;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  request.mockImplementation((path: string) =>
    Promise.resolve(path === '/checklists/new-context' ? context : trip),
  );
  list.mockResolvedValue(page([summary]));
  vi.mocked(getBrowserApi).mockReturnValue({ request, list, upload: vi.fn() });
  vi.mocked(outboxStore.list).mockResolvedValue([]);
  vi.mocked(readOfflineCopy).mockResolvedValue(undefined);
  vi.mocked(saveOfflineCopy).mockResolvedValue();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function renderDriverPage(content: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DriverUserProvider userId={userId}>
        <TutorialProvider userId={userId}>
          <TakeATourButton />
          {content}
          {/* Stands in for the shell's bottom navigation. */}
          <nav data-tour="driver-navigation">Driver navigation</nav>
        </TutorialProvider>
      </DriverUserProvider>
    </QueryClientProvider>,
  );
}

const findTip = (name: string) => screen.findByRole('dialog', { name });

async function walkSteps(titles: string[]): Promise<void> {
  const user = userEvent.setup();
  for (const [index, title] of titles.entries()) {
    expect(await findTip(title)).toHaveTextContent(
      `Step ${index + 1} of ${titles.length}`,
    );
    if (index < titles.length - 1)
      await user.click(screen.getByRole('button', { name: 'Next' }));
  }
}

it('points Home at Start trip and the navigation when no trip is open', async () => {
  renderDriverPage(<DriverHome />);
  await walkSteps([
    'See your assigned vehicle',
    'Start a trip',
    'Look back at your trips',
    'Move between pages',
  ]);
});

it('keeps the Recent trips step when the trips load after the rest of Home (#252)', async () => {
  const trips = Promise.withResolvers<ReturnType<typeof page<TripSummary>>>();
  list.mockReturnValue(trips.promise);
  renderDriverPage(<DriverHome />);
  await screen.findByRole('link', { name: 'Start trip' });
  trips.resolve(page([summary]));
  await walkSteps([
    'See your assigned vehicle',
    'Start a trip',
    'Look back at your trips',
    'Move between pages',
  ]);
});

it('points Home at End trip while a trip is open', async () => {
  context = { ...noOpenTrip, openChecklist: summary };
  renderDriverPage(<DriverHome />);
  await walkSteps([
    'See your assigned vehicle',
    'End your trip',
    'Look back at your trips',
    'Move between pages',
  ]);
});

it('works Home by keyboard and gives the installed app its own first visit', async () => {
  const user = userEvent.setup();
  const browser = renderDriverPage(<DriverHome />);
  await findTip('See your assigned vehicle');
  await user.keyboard('{Enter}');
  expect(await findTip('Start a trip')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  browser.unmount();

  renderDriverPage(<DriverHome />);
  await screen.findByRole('link', { name: 'Start trip' });
  expect(screen.queryByRole('dialog')).toBeNull();
  cleanup();

  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(display-mode: standalone)',
  }));
  renderDriverPage(<DriverHome />);
  expect(await findTip('See your assigned vehicle')).toBeInTheDocument();
});

it('shows Trips once and replays it from Take a tour', async () => {
  const user = userEvent.setup();
  const first = renderDriverPage(<TripList />);
  expect(await findTip('Find a trip')).toHaveTextContent('Step 1 of 1');
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  first.unmount();

  renderDriverPage(<TripList />);
  await screen.findByRole('link', { name: /Calapan Port/ });
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  expect(await findTip('Find a trip')).toHaveTextContent('Step 1 of 1');
});

it('still tours Trips with no trips yet', async () => {
  list.mockResolvedValue(page([]));
  renderDriverPage(<TripList />);
  expect(await findTip('Find a trip')).toBeInTheDocument();
  expect(screen.getByText('No trips yet')).toBeInTheDocument();
});

it('tours an Open trip once for every trip', async () => {
  const user = userEvent.setup();
  const first = renderDriverPage(<TripDetail id="trip-1" />);
  await walkSteps([
    'Check the trip status',
    'End the trip',
    'Fix a mistake',
    'Review the trip',
    'Review the inspection',
  ]);
  await user.click(screen.getByRole('button', { name: 'Done' }));
  first.unmount();

  renderDriverPage(<TripDetail id="trip-2" />);
  await screen.findByRole('heading', { name: 'Trip' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('skips End trip and Edit on a Completed trip', async () => {
  request.mockResolvedValue({
    ...trip,
    status: 'COMPLETED',
    allowedActions: [],
  });
  renderDriverPage(<TripDetail id="trip-1" />);
  await walkSteps([
    'Check the trip status',
    'Review the trip',
    'Review the inspection',
  ]);
});

it('tours Wash with New car wash and an empty list', async () => {
  list.mockResolvedValue(page([]));
  renderDriverPage(
    <DriverWashList initial={page([])} initialQuery="" canCreate />,
  );
  await walkSteps(['Record a car wash', 'See your car washes']);
  expect(screen.getByText('No car washes yet')).toBeInTheDocument();
});

it('tours My vehicle, and with no vehicle assigned too', async () => {
  const first = renderDriverPage(
    <MyVehicle
      vehicle={{
        plateNumber: vehicle.plateNumber,
        brand: vehicle.brand,
        model: vehicle.model,
        latestOdometer: '48231.5',
        compliance: null,
      }}
      trips={[summary]}
    />,
  );
  await walkSteps(['Know your vehicle', 'See its recent trips']);
  first.unmount();

  userId = 'driver-without-vehicle';
  renderDriverPage(<MyVehicle vehicle={null} trips={[]} />);
  expect(await findTip('Know your vehicle')).toHaveTextContent('Step 1 of 1');
});
