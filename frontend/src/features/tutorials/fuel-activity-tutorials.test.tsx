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
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CarWashDialog } from '@/features/car-washes/car-wash-dialog';
import { CarWashPhoto } from '@/features/car-washes/car-wash-photo';
import { ChecklistDetail } from '@/features/checklists/checklist-detail';
import type { FuelEntry } from '@/features/fuel/api';
import { AddFuelDialog, AddInvoiceDialog } from '@/features/fuel/fuel-dialogs';
import type { Trip } from '@/features/trips/api';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import { TutorialProvider } from './tutorial-provider';

// TC-45.2 (T-7.11): fuel, office checklist, and office car wash action tutorials.

setupRadixDom();
setupTutorialLayout();

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/fuel',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/env', () => ({
  getPublicEnv: () => ({ NEXT_PUBLIC_API_URL: '/api/v1' }),
}));

const entry: FuelEntry = {
  id: 'fuel-1',
  purchaseDate: '2026-11-20',
  consumerType: 'VEHICLE',
  vehicle: {
    id: 'vehicle-1',
    plateNumber: 'NBC 1234',
    brand: 'Mitsubishi',
    model: 'L300',
  },
  container: null,
  odometer: '48231.5',
  poNumber: 'PO-1',
  poAmount: { amount: '2000.00', currency: 'PHP' },
  actualAmount: { amount: '1985.40', currency: 'PHP' },
  liters: '38.250',
  pricePerLiter: { amount: '51.91', currency: 'PHP' },
  salesInvoice: null,
  fuelStation: { id: 'station-1', name: 'Petron Calapan' },
  department: { id: 'department-1', name: 'Operations' },
  siteArea: { id: 'site-area-1', name: 'Calapan' },
  driver: null,
  note: null,
  createdAt: '2026-11-20T01:00:00.000Z',
  updatedAt: '2026-11-20T01:00:00.000Z',
};
const trip: Trip = {
  id: 'trip-1',
  vehicle: {
    id: 'vehicle-1',
    plateNumber: 'NBC 1234',
    brand: 'Toyota',
    model: 'Hilux',
  },
  driver: { id: 'driver-1', name: 'Juan D. Cruz' },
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
  remarks: '',
  comments: null,
  createdBy: { id: 'user-1', name: 'Test Office User' },
  allowedActions: ['update'],
};

let request = vi.fn();
let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `activity-user-${userCount}`;
  request = vi.fn((url: string) =>
    Promise.resolve(url.startsWith('/checklists/') ? trip : entry),
  );
  const list = vi.fn().mockResolvedValue({
    data: [],
    meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 1 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request,
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderWithTutorials(ui: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TutorialProvider userId={userId}>{ui}</TutorialProvider>
    </QueryClientProvider>,
  );
}

const tip = (name: string) => screen.findByRole('dialog', { name });
const waitForNoTip = (name: string) =>
  waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull());

it('keeps a typed PO through the New entry tutorial and its replay, once per account', async () => {
  const user = userEvent.setup();
  renderWithTutorials(<AddFuelDialog csrfToken="csrf" />);
  await user.click(screen.getByRole('button', { name: 'New entry' }));

  expect(await tip('Choose what the fuel is for')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Choose what the fuel is for');
  await user.type(screen.getByLabelText('PO number'), 'PO-26-0042');
  const form = screen.getByRole('dialog', { name: 'New fuel entry' });
  await user.click(within(form).getByRole('button', { name: 'Take a tour' }));
  for (const title of ['Enter the PO and amounts', 'Choose who pays for it']) {
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await tip(title)).toBeInTheDocument();
  }
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Record the fuel')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Record the fuel');

  expect(screen.getByLabelText('PO number')).toHaveValue('PO-26-0042');
  expect(request).not.toHaveBeenCalled();
  await user.click(within(form).getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Discard changes' }));
  await user.click(screen.getByRole('button', { name: 'New entry' }));
  expect(
    await screen.findByRole('dialog', { name: 'New fuel entry' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: /Choose what/ })).toBeNull();
});

it('adds an invoice only from Add invoice after its tutorial', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <AddInvoiceDialog
      entry={entry}
      csrfToken="csrf"
      open
      onOpenChange={vi.fn()}
    />,
  );
  expect(await tip('Type the sales invoice number')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Add the invoice')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Add the invoice');
  await user.type(screen.getByLabelText('Sales invoice'), 'SI-000123');
  expect(request).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Add invoice' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][1]).toMatchObject({
    method: 'PATCH',
    json: { salesInvoice: 'SI-000123' },
  });
});

it('starts the office car wash tutorial on New car wash', async () => {
  const user = userEvent.setup();
  renderWithTutorials(<CarWashDialog csrfToken="csrf" />);
  await user.click(screen.getByRole('button', { name: 'New car wash' }));

  expect(await tip('Choose the vehicle and driver')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Attach a photo of the washed vehicle')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Record the car wash')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('shows the photo tip only where the office opts in', async () => {
  const user = userEvent.setup();
  const photo = {
    id: 'photo-1',
    category: 'CAR_WASH_PHOTO',
    originalName: 'wash.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 100,
    hasThumbnail: false,
  };
  renderWithTutorials(<CarWashPhoto photo={photo} />);
  await user.click(screen.getByRole('button', { name: 'View wash photo' }));
  expect(
    await screen.findByRole('dialog', { name: 'Wash photo' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Check the photo' })).toBeNull();
  cleanup();

  renderWithTutorials(<CarWashPhoto photo={photo} hasTutorial />);
  await user.click(screen.getByRole('button', { name: 'View wash photo' }));
  expect(await tip('Check the photo')).toBeInTheDocument();
});

it('keeps the odometer out through Complete for the driver and its replay', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:checklist-detail');
  renderWithTutorials(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder={false} />,
  );
  await user.click(
    await screen.findByRole('button', { name: 'Complete for the driver' }),
  );

  expect(await tip('Enter the odometer out')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Enter the odometer out');
  await user.type(screen.getByLabelText('Odometer out (km)'), '48300');
  const form = screen.getByRole('dialog', { name: 'Complete for the driver' });
  await user.click(within(form).getByRole('button', { name: 'Take a tour' }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  expect(await tip('End the trip')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('End the trip');

  expect(screen.getByLabelText('Odometer out (km)')).toHaveValue('48300');
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe('/checklists/trip-1');
});

it('starts the checklist correction tutorial on Edit', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:checklist-detail');
  renderWithTutorials(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder={false} />,
  );
  await user.click(await screen.findByRole('button', { name: 'Edit' }));

  expect(await tip('Correct the odometer readings')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Correct the trip details')).toBeInTheDocument();
});
