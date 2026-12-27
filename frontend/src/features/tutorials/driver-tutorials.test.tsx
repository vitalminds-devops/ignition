// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriverCarWash } from '@/features/car-washes/driver-car-wash';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { readOfflineCopy } from '@/features/outbox/offline-copy';
import { OutboxPage } from '@/features/outbox/outbox-page';
import { outboxStore } from '@/features/outbox/outbox-store';
import type { NewTripContext, Trip } from '@/features/trips/api';
import { TripEdit } from '@/features/trips/trip-detail';
import { TripEndPage } from '@/features/trips/trip-end';
import { TripForm } from '@/features/trips/trip-form';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { TakeATourButton } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { TutorialProvider } from './tutorial-provider';

// TC-44.3 (T-7.8): driver form and Outbox page tutorials.

setupRadixDom();
setupTutorialLayout();

const navigation = vi.hoisted(() => ({ params: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('@/features/outbox/outbox-store', () => ({
  OUTBOX_CHANGED: 'ignition:outbox-changed',
  outboxStore: { list: vi.fn() },
  discardOutboxEntries: vi.fn(),
}));
vi.mock('@/features/outbox/offline-copy', () => ({
  readOfflineCopy: vi.fn(),
  saveOfflineCopy: vi.fn(),
}));
// jsdom can't decode or resize images.
vi.mock('@/components/forms/file-upload-field', () => ({
  CameraField: ({ label }: { label: string }) => (
    <button type="button">{label}</button>
  ),
}));

const vehicle = {
  id: 'vehicle-1',
  plateNumber: 'NBC 1234',
  brand: 'Toyota',
  model: 'Hilux',
};
const context: NewTripContext = {
  assignedVehicle: { ...vehicle, lastOdometerOut: '48231.5' },
  availableVehicles: [],
  openChecklist: null,
};
const sites = [
  { id: 'site-1', type: 'SITE_AREA', name: 'Motorpool', isActive: true },
  { id: 'site-2', type: 'SITE_AREA', name: 'Calapan Port', isActive: true },
];
const trip: Trip = {
  id: 'trip-1',
  vehicle,
  driver: { id: 'driver-1', name: 'Sample Driver' },
  startedAt: '2026-11-24T01:30:00.000Z',
  status: 'OPEN',
  isOverdue: false,
  hasIssues: false,
  origin: { id: 'site-1', name: 'Motorpool' },
  destination: { id: 'site-2', name: 'Calapan Port' },
  odometerIn: '48231.5',
  odometerOut: null,
  distance: null,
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
    tires: 'GOOD',
    tools: 'GOOD',
    self: 'GOOD',
  },
  tools: [],
  remarks: 'Sample remarks',
  comments: null,
  createdBy: { id: 'user-driver', name: 'Sample Driver' },
  allowedActions: ['update'],
};
const OFFLINE_COPIES: Record<string, unknown> = {
  'new-trip-context': context,
  'site-areas': sites,
  'open-trip': trip,
};

let accountCount = 0;
let userId = '';
const request = vi.fn();
const list = vi.fn();
beforeEach(() => {
  accountCount += 1;
  userId = `driver-user-${accountCount}`;
  navigation.params = '';
  // No signal: the driver pages run from the copies saved on the phone.
  request.mockRejectedValue(new TypeError('Failed to fetch'));
  list.mockRejectedValue(new TypeError('Failed to fetch'));
  vi.mocked(getBrowserApi).mockReturnValue({ request, list, upload: vi.fn() });
  vi.mocked(outboxStore.list).mockResolvedValue([]);
  vi.mocked(readOfflineCopy).mockImplementation((_user, name) =>
    Promise.resolve(OFFLINE_COPIES[name]),
  );
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

function renderDriverPage(page: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DriverUserProvider userId={userId}>
        <TutorialProvider userId={userId}>{page}</TutorialProvider>
      </DriverUserProvider>
    </QueryClientProvider>,
  );
}

const findTip = (name: string) => screen.findByRole('dialog', { name });

it('starts New trip at Leave without filing from the copy saved on the phone', async () => {
  renderDriverPage(<TripForm csrfToken="csrf" />);
  expect(await findTip('Leave without filing')).toHaveTextContent(
    'Step 1 of 4',
  );
});

it('keeps separate first visits for New trip and End trip', async () => {
  const user = userEvent.setup();
  const newTrip = renderDriverPage(<TripForm csrfToken="csrf" />);
  await findTip('Leave without filing');
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  newTrip.unmount();

  navigation.params = 'id=trip-1';
  const endTrip = renderDriverPage(<TripEndPage csrfToken="csrf" />);
  expect(await findTip('Enter the odometer out')).toHaveTextContent(
    'Step 1 of 2',
  );
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  endTrip.unmount();

  navigation.params = '';
  renderDriverPage(<TripForm csrfToken="csrf" />);
  expect(await screen.findByText(/Step 1 of 6/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps an edited reading and the current step through the Edit trip tutorial', async () => {
  const user = userEvent.setup();
  request.mockResolvedValue(trip);
  list.mockResolvedValue({
    data: sites,
    meta: { page: 1, pageSize: 100, totalItems: 2, totalPages: 1 },
  });
  renderDriverPage(
    <>
      <TakeATourButton />
      <TripEdit id="trip-1" csrfToken="csrf" />
    </>,
  );
  expect(await findTip('Follow the six steps')).toHaveTextContent(
    'Step 1 of 3',
  );
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  const reading = await screen.findByLabelText(/^Odometer in/);
  await user.clear(reading);
  await user.type(reading, '48240');

  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  await findTip('Follow the six steps');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await findTip('Correct an answer');
  await user.click(screen.getByRole('button', { name: 'Back' }));
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));

  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Step 2 of 6 · Odometer in',
  );
  expect(screen.getByLabelText(/^Odometer in/)).toHaveValue('48240');
  expect(request).not.toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ method: 'PATCH' }),
  );
});

it('starts New wash inside its open sheet and replays it from the sheet header', async () => {
  const user = userEvent.setup();
  renderDriverPage(<DriverCarWash csrfToken="csrf" />);
  expect(await findTip('Fill in the wash')).toHaveTextContent('Step 1 of 2');
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Fill in the wash' }),
    ).toBeNull(),
  );

  // The page's main heading (TC-UI-11).
  expect(
    screen.getByRole('heading', { level: 1, name: 'New car wash' }),
  ).toBeInTheDocument();
  const location = screen.getByLabelText('Location');
  await user.type(location, 'Motorpool wash bay');
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  expect(await findTip('Fill in the wash')).toHaveTextContent('Step 1 of 2');
  expect(screen.getByText('New car wash')).toBeInTheDocument();
  expect(location).toHaveValue('Motorpool wash bay');

  // Closing the sheet asks first (TC-UI-12): once for the tip, once for the sheet.
  await user.keyboard('{Escape}');
  await user.keyboard('{Escape}');
  expect(
    screen.getByRole('alertdialog', { name: 'Discard your changes?' }),
  ).toBeInTheDocument();
});

it('shows the Outbox steps on an empty Outbox without opening Discard', async () => {
  const user = userEvent.setup();
  renderDriverPage(<OutboxPage />);
  expect(await findTip('Send now when you have signal')).toHaveTextContent(
    'Step 1 of 2',
  );
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await findTip('Fix what needs attention')).toHaveTextContent(
    'Step 2 of 2',
  );
  expect(screen.getByText('Nothing waiting')).toBeInTheDocument();
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
