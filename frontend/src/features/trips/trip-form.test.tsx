// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { saveOfflineCopy } from '@/features/outbox/offline-copy';
import { outboxStore } from '@/features/outbox/outbox-store';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import { queueEntry, shouldQueue } from '@/features/outbox/queue-entry';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { chooseSelectOption, setupRadixDom } from '@/test/radix';
import { inspectionItems } from './api';
import type { NewTripContext, Trip } from './api';
import { TripForm } from './trip-form';

setupRadixDom();

const push = vi.hoisted(() => vi.fn());
// What the mocked camera reports: an uploaded id, or null when there was no signal.
const camera = vi.hoisted(() => ({ fileId: 'photo-1' as string | null }));
const PHOTO = new File(['jpeg'], 'odometer.jpg', { type: 'image/jpeg' });
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
// jsdom can't decode or resize images; the upload itself is the shared kit's concern.
vi.mock('@/components/forms/file-upload-field', () => ({
  CameraField: ({
    label,
    onChange,
    onFile,
    error,
  }: {
    label: string;
    onChange: (id: string) => void;
    onFile?: (photo: { file: File; fileId: string | null }) => void;
    error?: string;
  }) => (
    <div>
      <button
        type="button"
        onClick={() => {
          onFile?.({ file: PHOTO, fileId: camera.fileId });
          onChange(camera.fileId ?? 'local-photo');
        }}
      >
        {label}
      </button>
      {error && <p>{error}</p>}
    </div>
  ),
}));

vi.mock('@/features/outbox/outbox-store', () => ({
  OUTBOX_CHANGED: 'ignition:outbox-changed',
  outboxStore: { list: vi.fn() },
}));
vi.mock('@/features/outbox/offline-copy', () => ({
  readOfflineCopy: vi.fn(),
  saveOfflineCopy: vi.fn(),
}));
vi.mock('@/features/outbox/queue-entry', async (load) => ({
  ...(await load<typeof import('@/features/outbox/queue-entry')>()),
  queueEntry: vi.fn(),
  shouldQueue: vi.fn(),
}));

const DRIVER_ID = 'user-driver';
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

function show(
  post: (path: string, options: unknown) => Promise<unknown>,
  {
    asDriver = false,
    entries = [] as QueuedEntry[],
    trip,
  }: {
    asDriver?: boolean;
    entries?: QueuedEntry[];
    trip?: Trip;
  } = {},
) {
  vi.mocked(outboxStore.list).mockResolvedValue(entries);
  vi.mocked(queueEntry).mockResolvedValue();
  vi.mocked(saveOfflineCopy).mockResolvedValue();
  const form = (
    <TripForm
      csrfToken="csrf"
      trip={trip}
      onDone={trip ? vi.fn() : undefined}
    />
  );
  const request = vi
    .fn()
    .mockImplementation((path: string, options?: { method?: string }) =>
      options?.method === 'POST' || options?.method === 'PATCH'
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
      {asDriver ? (
        <DriverUserProvider userId={DRIVER_ID}>{form}</DriverUserProvider>
      ) : (
        form
      )}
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
  camera.fileId = 'photo-1';
});

it('stays on a step until its answers are in', async () => {
  show(vi.fn());
  await screen.findByText('NBC 1234');
  await next();
  expect(await screen.findByText('Choose where the trip starts.')).toBeTruthy();
  expect(screen.getByText(/Step 1 of 6/)).toBeTruthy();
});

it('corrects the trip date and time to the selected Manila minute', async () => {
  const actor = { id: 'driver-1', name: 'Test Driver' };
  const trip: Trip = {
    id: 'trip-1',
    vehicle: context.assignedVehicle!,
    driver: actor,
    startedAt: '2026-11-24T01:30:00.000Z',
    status: 'OPEN',
    isOverdue: false,
    hasIssues: false,
    origin: sites[0],
    destination: sites[1],
    odometerIn: '48300.5',
    odometerOut: null,
    distance: null,
    odometerInPhoto: { id: 'photo-1', hasThumbnail: false },
    odometerOutPhoto: null,
    completedAt: null,
    inspection: Object.fromEntries(
      inspectionItems.map(({ key }) => [key, 'GOOD']),
    ) as Trip['inspection'],
    tools: [],
    remarks: 'Ready to go',
    comments: null,
    createdBy: actor,
    allowedActions: ['edit'],
  };
  const save = vi.fn().mockResolvedValue(trip);
  show(save, { trip });

  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Date' }));
  await user.click(screen.getByRole('button', { name: /November 25th, 2026/ }));
  await chooseSelectOption('Hour', '12 AM');
  await chooseSelectOption('Minute', '07');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));

  await vi.waitFor(() =>
    expect(save).toHaveBeenCalledWith('/checklists/trip-1', {
      method: 'PATCH',
      csrfToken: 'csrf',
      json: { startedAt: '2026-11-24T16:07:00.000Z' },
    }),
  );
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

it('shows another driver’s open trip without a link', FULL_FORM, async () => {
  const message =
    "Another driver's trip on this vehicle is still open. Ask the motorpool to complete it.";
  show(() =>
    Promise.reject(
      new ApiError(422, {
        code: 'CHECKLIST_OPEN_EXISTS',
        message,
        details: [],
      }),
    ),
  );
  await fillTrip();
  await userEvent.click(screen.getByRole('button', { name: 'Save trip' }));
  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Open that trip' })).toBeNull();
});

const QUEUED_START = {
  kind: 'START_TRIP',
  payload: expect.not.objectContaining({
    odometerInPhotoId: expect.anything(),
  }),
  summary: {
    vehicle: {
      id: 'vehicle-1',
      plateNumber: 'NBC 1234',
      brand: 'Toyota',
      model: 'Hilux',
    },
    odometerIn: '48300.5',
  },
  confirmWarnings: [],
  checklistId: null,
  startLocalId: null,
};

it(
  'keeps the trip and its photo on the phone when there is no signal',
  FULL_FORM,
  async () => {
    camera.fileId = null;
    vi.mocked(shouldQueue).mockResolvedValue(true);
    const post = vi.fn();
    show(post, { asDriver: true });
    await fillTrip();

    await userEvent.click(screen.getByRole('button', { name: 'Save trip' }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/m'));
    expect(post).not.toHaveBeenCalled();
    expect(queueEntry).toHaveBeenCalledWith(
      DRIVER_ID,
      {
        ...QUEUED_START,
        payload: expect.objectContaining({
          vehicleId: 'vehicle-1',
          odometerIn: '48300.5',
          remarks: 'Ready to go',
        }),
        photos: [
          {
            field: 'odometerInPhotoId',
            category: 'ODOMETER_PHOTO',
            file: PHOTO,
            fileId: null,
          },
        ],
        idempotencyKey: expect.any(String),
      },
      undefined,
      expect.any(String),
    );
  },
);

it(
  'moves the trip to the outbox with the same key and photo id when signal drops mid-save',
  FULL_FORM,
  async () => {
    vi.mocked(shouldQueue).mockResolvedValue(false);
    const request = show(
      () => Promise.reject(new TypeError('Failed to fetch')),
      {
        asDriver: true,
      },
    );
    await fillTrip();

    await userEvent.click(screen.getByRole('button', { name: 'Save trip' }));

    await vi.waitFor(() => expect(queueEntry).toHaveBeenCalled());
    const [, sent] = request.mock.calls.find(
      ([, options]) => (options as { method?: string }).method === 'POST',
    ) as [string, { headers: Record<string, string> }];
    expect(vi.mocked(queueEntry).mock.calls[0][1]).toMatchObject({
      idempotencyKey: sent.headers['Idempotency-Key'],
      photos: [{ fileId: 'photo-1' }],
    });
  },
);

it('blocks a new trip while a start trip waits in the Outbox', async () => {
  show(vi.fn(), {
    asDriver: true,
    entries: [
      {
        seq: 1,
        localId: 'start-1',
        userId: DRIVER_ID,
        kind: 'START_TRIP',
        payload: {},
        photos: [],
        capturedAt: '2026-12-08T01:00:00.000Z',
        idempotencyKey: 'key-1',
        confirmWarnings: [],
        checklistId: null,
        startLocalId: null,
        summary: {
          vehicle: context.assignedVehicle ?? {
            id: '',
            plateNumber: '',
            brand: '',
            model: '',
          },
          odometerIn: '48300.5',
        },
        status: 'WAITING',
        error: null,
      },
    ],
  });

  expect(
    await screen.findByText(
      'Your trip on NBC 1234 is still open. End it before starting another.',
    ),
  ).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Open the Outbox' }).getAttribute('href'),
  ).toBe('/m/outbox');
});
