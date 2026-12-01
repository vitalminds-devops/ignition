// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { inspectionItems } from './api';
import type { NewTripContext } from './api';
import { TripForm } from './trip-form';

setupRadixDom();

const push = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
// jsdom can't decode or resize images; the upload itself is the shared kit's concern.
vi.mock('@/components/forms/file-upload-field', () => ({
  CameraField: ({
    label,
    onChange,
    error,
  }: {
    label: string;
    onChange: (id: string) => void;
    error?: string;
  }) => (
    <div>
      <button type="button" onClick={() => onChange('photo-1')}>
        {label}
      </button>
      {error && <p>{error}</p>}
    </div>
  ),
}));

const context: NewTripContext = {
  assignedVehicle: {
    id: 'vehicle-1',
    plateNumber: 'NBC 1234',
    brand: 'Toyota',
    model: 'Hilux',
    lastOdometerOut: '48231.5',
  },
  availableVehicles: [],
  openChecklist: null,
};
const sites = [
  { id: 'site-1', type: 'SITE_AREA', name: 'Motorpool', isActive: true },
  { id: 'site-2', type: 'SITE_AREA', name: 'Calapan Port', isActive: true },
];

function show(post: (path: string, options: unknown) => Promise<unknown>) {
  const request = vi
    .fn()
    .mockImplementation((path: string, options?: { method?: string }) =>
      options?.method === 'POST'
        ? post(path, options)
        : Promise.resolve(context),
    );
  const list = vi.fn().mockResolvedValue({
    data: sites,
    meta: { page: 1, pageSize: 100, totalItems: 2, totalPages: 1 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({ request, list, upload: vi.fn() });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TripForm csrfToken="csrf" />
    </QueryClientProvider>,
  );
  return request;
}

async function choose(label: RegExp, option: string): Promise<void> {
  await userEvent.click(await screen.findByRole('button', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

function next(): Promise<void> {
  return userEvent.click(screen.getByRole('button', { name: 'Continue' }));
}

async function fillTrip({ repair = false } = {}): Promise<void> {
  await screen.findByText('NBC 1234');
  await choose(/^Origin/, 'Motorpool');
  await choose(/^Destination/, 'Calapan Port');
  await next();
  await userEvent.type(screen.getByLabelText(/^Odometer in/), '48300.5');
  await userEvent.click(
    screen.getByRole('button', { name: 'Photo of the odometer' }),
  );
  await next();
  for (const { label } of inspectionItems)
    await userEvent.click(
      screen.getByRole('radio', { name: `${label}: Good` }),
    );
  if (repair)
    await userEvent.click(
      screen.getByRole('radio', { name: 'Tires: For repair' }),
    );
  await next();
  await next();
  await userEvent.type(screen.getByLabelText('Remarks'), 'Ready to go');
  await next();
}

// These walk all six steps with real typing, which runs past Vitest's 5 s default under load.
const FULL_FORM = { timeout: 15_000 };

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('stays on a step until its answers are in', async () => {
  show(vi.fn());
  await screen.findByText('NBC 1234');
  await next();
  expect(await screen.findByText('Choose where the trip starts.')).toBeTruthy();
  expect(screen.getByText(/Step 1 of 6/)).toBeTruthy();
});

it(
  'keeps the answers after a network error and retries with the same key',
  FULL_FORM,
  async () => {
    const post = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ id: 'trip-1' });
    const request = show(post);
    await fillTrip({ repair: true });
    expect(screen.getByText(/Maintenance will be notified/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save trip' }));
    expect(await screen.findByText(/Your answers are kept/)).toBeTruthy();
    expect(screen.getByText('Ready to go')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/m'));
    const posts = request.mock.calls.filter(
      ([, options]) => (options as { method?: string }).method === 'POST',
    );
    expect(posts).toHaveLength(2);
    const keys = posts.map(
      ([, options]) =>
        (options as { headers: Record<string, string> }).headers[
          'Idempotency-Key'
        ],
    );
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(posts[0][1]).toMatchObject({
      json: {
        vehicleId: 'vehicle-1',
        originSiteId: 'site-1',
        destinationSiteId: 'site-2',
        odometerIn: '48300.5',
        odometerInPhotoId: 'photo-1',
        inspection: { tires: 'FOR_REPAIR', brakes: 'GOOD' },
        tools: [],
        remarks: 'Ready to go',
        comments: null,
      },
    });
  },
);

it(
  'returns to the odometer step when the reading is below the last one',
  FULL_FORM,
  async () => {
    show(() =>
      Promise.reject(
        new ApiError(422, {
          code: 'ODOMETER_BELOW_PREVIOUS',
          message: 'The last odometer out is 48,231.5 km.',
          details: [
            {
              field: 'odometerIn',
              message: 'Enter at least the last odometer out.',
            },
          ],
        }),
      ),
    );
    await fillTrip();
    await userEvent.click(screen.getByRole('button', { name: 'Save trip' }));
    expect(await screen.findByText(/Step 2 of 6/)).toBeTruthy();
    expect(
      screen.getByText('The last odometer out is 48,231.5 km.'),
    ).toBeTruthy();
  },
);

it(
  'links to the open trip when the vehicle already has one',
  FULL_FORM,
  async () => {
    show(() =>
      Promise.reject(
        new ApiError(422, {
          code: 'CHECKLIST_OPEN_EXISTS',
          message:
            'This vehicle already has an open checklist. Complete it first.',
          details: [{ field: 'openChecklistId', message: 'open-1' }],
        }),
      ),
    );
    await fillTrip();
    await userEvent.click(screen.getByRole('button', { name: 'Save trip' }));
    const link = await screen.findByRole('link', { name: 'Open that trip' });
    expect(link.getAttribute('href')).toBe('/m/trips/open-1');
  },
);
