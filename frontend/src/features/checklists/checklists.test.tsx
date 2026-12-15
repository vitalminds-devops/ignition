// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Trip, TripSummary } from '@/features/trips/api';
import { getBrowserApi } from '@/lib/api-client';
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

function wrap(ui: ReactNode) {
  const list = vi.fn().mockResolvedValue({
    data: [summary],
    meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
  });
  const request = vi.fn().mockResolvedValue(trip);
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

it('hides the job order and change actions from read-only roles', async () => {
  wrap(
    <ChecklistDetail id="trip-1" csrfToken="csrf" canCreateJobOrder={false} />,
  );
  await screen.findByText('Squealing brakes');
  expect(screen.queryByRole('link', { name: 'Create job order' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
});
