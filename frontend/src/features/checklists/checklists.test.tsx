// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Trip, TripSummary } from '@/features/trips/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { checklistsQuery } from './api';
import { ChecklistDetail } from './checklist-detail';
import { ChecklistsList } from './checklists-list';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ replace: vi.fn(), params: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));

const summary: TripSummary = {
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
  isOverdue: true,
  hasIssues: true,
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
    brakes: 'BAD',
    lights: 'GOOD',
    oil: 'GOOD',
    water: 'GOOD',
    battery: 'GOOD',
    air: 'GOOD',
    gas: 'GOOD',
    engine: 'GOOD',
    tires: 'FOR_REPAIR',
    tools: 'GOOD',
    self: 'GOOD',
  },
  tools: [],
  remarks: 'Squealing brakes',
  comments: null,
  createdBy: { id: 'user-1', name: 'Test Office User' },
  allowedActions: ['update'],
};

function wrap(ui: ReactNode, record = trip) {
  const list = vi.fn().mockResolvedValue({
    data: [record],
    meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
  });
  const request = vi.fn().mockResolvedValue(record);
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>,
  );
  return list;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.params = '';
});

it('flags overdue checklists and issues in the list (AC-29.1)', async () => {
  wrap(<ChecklistsList />);
  const row = (await screen.findByText('Juan D. Cruz')).closest('tr');
  if (!row) throw new Error('Expected a table row');
  expect(within(row).getByText('Overdue')).toBeInTheDocument();
  expect(within(row).getByText('Issues')).toBeInTheDocument();
  expect(
    within(row).getByRole('link', { name: /24 Nov 2026/ }),
  ).toHaveAttribute('href', '/checklists/trip-1');
});

it('filters by issues through the URL', async () => {
  const list = wrap(<ChecklistsList />);
  await userEvent.click(await screen.findByRole('button', { name: /Issues/ }));
  await userEvent.click(
    await screen.findByRole('option', { name: /Has issues/ }),
  );
  expect(navigation.replace).toHaveBeenCalledWith(
    '/checklists?hasIssues=true',
    {
      scroll: false,
    },
  );
  expect(list).toHaveBeenCalledWith('/checklists', expect.anything());
});

it('keeps only valid checklist filters in the query', () => {
  expect(
    checklistsQuery(
      new URLSearchParams(
        'status=LOST&hasIssues=true&overdue=yes&from=2026-11-01&vehicleId=bad',
      ),
    ).toString(),
  ).toBe('hasIssues=true&from=2026-11-01');
});

it('sorts by start date across pages and resets pagination', async () => {
  navigation.params = 'page=2';
  wrap(<ChecklistsList />);
  await userEvent.click(await screen.findByRole('button', { name: 'Started' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Ascending' }));
  expect(navigation.replace).toHaveBeenCalledWith(
    '/checklists?sort=startedAt%3Aasc',
    { scroll: false },
  );
});

it('shows who filed the checklist', async () => {
  wrap(<ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder />);
  expect(await screen.findByText('Filed by')).toBeInTheDocument();
  expect(screen.getByText('Test Office User')).toBeInTheDocument();
});

it('shows the original odometer photo when it has no thumbnail (BR-28)', async () => {
  wrap(<ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder />);
  const button = await screen.findByRole('button', {
    name: 'View the odometer in photo',
  });
  expect(
    within(button).getByRole('img', { name: 'Odometer in photo' }),
  ).toHaveAttribute(
    'src',
    expect.stringMatching(/\/files\/photo-in\/preview$/),
  );
});

it('offers Create job order, Complete, and Edit on a flagged open checklist', async () => {
  wrap(<ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder />);
  expect(
    await screen.findByRole('link', { name: 'Create job order' }),
  ).toHaveAttribute('href', '/job-orders/new?fromChecklist=trip-1');
  expect(
    screen.getByRole('button', { name: 'Complete for the driver' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  expect(screen.getByText('For repair')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'View the odometer in photo' }),
  ).toBeInTheDocument();
});

const completedTrip: Trip = {
  ...trip,
  status: 'COMPLETED',
  isOverdue: false,
  completedAt: '2026-11-24T02:30:00.000Z',
  odometerOut: '48251.5',
  odometerOutPhoto: { id: 'photo-out', hasThumbnail: false },
  distance: '20.0',
};

it('opens the correction form for a completed checklist', async () => {
  wrap(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder />,
    completedTrip,
  );
  const edit = await screen.findByRole('button', { name: 'Edit' });
  expect(
    screen.queryByRole('button', { name: 'Complete for the driver' }),
  ).toBeNull();
  await userEvent.click(edit);
  const dialog = await screen.findByRole('dialog', { name: 'Edit checklist' });
  const headings = within(dialog).getAllByRole('heading', { level: 3 });
  expect(headings.map((heading) => heading.textContent)).toEqual([
    'Odometer readings',
    'Vehicle and trip',
    'Inspection',
    'Tools carried',
    'Remarks',
  ]);
  const readings = headings[0].closest('section');
  if (!readings) throw new Error('Expected an odometer section');
  expect(within(readings).getAllByRole('textbox')).toEqual([
    within(readings).getByRole('textbox', { name: 'Odometer in (km)' }),
    within(readings).getByRole('textbox', { name: 'Odometer out (km)' }),
  ]);
  expect(
    within(readings).getByRole('textbox', { name: 'Odometer out (km)' }),
  ).toHaveValue('48251.5');
});

it('updates the trip distance as either reading is corrected (TC-30.1)', async () => {
  wrap(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder />,
    completedTrip,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Edit checklist' }),
  );
  const distance = dialog.getByText('Trip distance').parentElement;
  expect(distance).toHaveTextContent('Trip distance20 km');

  const out = dialog.getByRole('textbox', { name: 'Odometer out (km)' });
  await user.clear(out);
  expect(distance).toHaveTextContent('Trip distance—');
  await user.type(out, '48261.7');
  expect(distance).toHaveTextContent('Trip distance30.2 km');

  // A reading too long to save has no distance to show.
  await user.clear(out);
  await user.type(out, '1234567890');
  expect(distance).toHaveTextContent('Trip distance—');
  await user.click(dialog.getByRole('button', { name: 'Save changes' }));
  expect(
    await dialog.findByText(
      'Enter the reading, up to 9 digits and one decimal.',
    ),
  ).toBeInTheDocument();
  await user.clear(out);
  await user.type(out, '48261.7');

  const start = dialog.getByRole('textbox', { name: 'Odometer in (km)' });
  await user.clear(start);
  expect(distance).toHaveTextContent('Trip distance—');
  await user.type(start, '48251.7');
  expect(distance).toHaveTextContent('Trip distance10 km');
});

it('confirms a corrected trip over 1,000 km before saving it (TC-30.1)', async () => {
  const warning =
    'This trip is 1768.5 km, over 1,000 km. Check the odometer out.';
  const request = vi.fn(
    (_url: string, init?: { method?: string; json?: object }) => {
      if (init?.method !== 'PATCH') return Promise.resolve(completedTrip);
      return init.json && 'confirmWarnings' in init.json
        ? Promise.resolve({ ...completedTrip, odometerOut: '50000.0' })
        : Promise.reject(
            new ApiError(422, {
              code: 'CONFIRMATION_REQUIRED',
              message: 'Please confirm to continue.',
              details: [
                {
                  code: 'TRIP_DISTANCE_HIGH',
                  field: 'odometerOut',
                  message: warning,
                },
              ],
            }),
          );
    },
  );
  wrap(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder />,
    completedTrip,
  );
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request: request as ReturnType<typeof getBrowserApi>['request'],
    upload: vi.fn(),
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit' }));
  const out = await screen.findByRole('textbox', {
    name: 'Odometer out (km)',
  });
  await user.clear(out);
  await user.type(out, '50000.0');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));

  let review = await screen.findByRole('alertdialog');
  expect(within(review).getByText(warning)).toBeInTheDocument();
  await user.click(within(review).getByRole('button', { name: 'Go back' }));
  await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(out).toHaveValue('50000.0');

  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  review = await screen.findByRole('alertdialog');
  await user.click(
    within(review).getByRole('button', { name: 'Confirm and save' }),
  );
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(request).toHaveBeenCalledWith(
    '/checklists/trip-1',
    expect.objectContaining({
      method: 'PATCH',
      json: { odometerOut: '50000.0', confirmWarnings: ['TRIP_DISTANCE_HIGH'] },
    }),
  );
});

it('shows a corrected trip over 10,000 km as an error, with nothing to confirm (TC-28.4)', async () => {
  const message = 'This trip is over 10,000 km. Check both odometer readings.';
  wrap(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder />,
    completedTrip,
  );
  const request = vi.fn((_url: string, init?: { method?: string }) =>
    init?.method === 'PATCH'
      ? Promise.reject(
          new ApiError(422, {
            code: 'TRIP_DISTANCE_TOO_HIGH',
            message,
            details: [{ field: 'odometerOut', message }],
          }),
        )
      : Promise.resolve(completedTrip),
  );
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request: request as ReturnType<typeof getBrowserApi>['request'],
    upload: vi.fn(),
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit' }));
  const out = await screen.findByRole('textbox', {
    name: 'Odometer out (km)',
  });
  await user.clear(out);
  await user.type(out, '270000000');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));

  await vi.waitFor(() =>
    expect(out).toHaveAccessibleDescription(expect.stringContaining(message)),
  );
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(out).toHaveValue('270000000');
});

it('offers Edit for a completed checklist in the row menu', async () => {
  wrap(<ChecklistsList csrfToken="csrf" />, completedTrip);
  await userEvent.click(
    await screen.findByRole('button', { name: /Actions for Juan/ }),
  );
  expect(
    await screen.findByRole('menuitem', { name: 'Edit' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('menuitem', { name: 'Complete for the driver' }),
  ).toBeNull();
});

it('hides the job order and change actions from read-only roles', async () => {
  wrap(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder={false} />,
    { ...completedTrip, allowedActions: [] },
  );
  await screen.findByText('Squealing brakes');
  expect(screen.queryByRole('link', { name: 'Create job order' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
});

it('shows the trip details and notes, with a dash for empty values (TC-UI-07)', async () => {
  wrap(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder={false} />,
    { ...trip, remarks: 'First line\nSecond line' },
  );
  const details = await screen.findByRole('region', { name: 'Trip details' });
  expect(details).toHaveTextContent('RouteMotorpool to Calapan Port');
  expect(details).toHaveTextContent('Ended—');
  const notes = within(screen.getByRole('region', { name: 'Trip notes' }));
  const value = (label: string) =>
    notes.getByText(label, { selector: 'dt' }).nextElementSibling;
  expect(value('Tools')).toHaveTextContent('—');
  expect(value('Comments')).toHaveTextContent('—');
  expect(value('Remarks')?.textContent).toBe('First line\nSecond line');
  expect(value('Remarks')).toHaveClass('whitespace-pre-wrap');
  expect(screen.getByText('NBC 1234')).toHaveAttribute(
    'data-slot',
    'plate-chip',
  );
});
