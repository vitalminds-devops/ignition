// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { saveOfflineCopy } from '@/features/outbox/offline-copy';
import { outboxStore } from '@/features/outbox/outbox-store';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import { queueEntry, shouldQueue } from '@/features/outbox/queue-entry';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { failRefresh } from '@/test/failed-refresh';
import { canReload } from '@/test/can-reload';
import { chooseSelectOption, setupRadixDom } from '@/test/radix';
import { signedInAsSomeoneElse } from '@/test/signed-in-again';
import { inspectionItems } from './api';
import type { NewTripContext, Trip } from './api';
import { TripForm } from './trip-form';

setupRadixDom();

const push = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => ({ value: '' }));
// What the mocked camera reports: an uploaded id, or null when there was no signal.
const camera = vi.hoisted(() => ({ fileId: 'photo-1' as string | null }));
const PHOTO = new File(['jpeg'], 'odometer.jpg', { type: 'image/jpeg' });
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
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
  vi.unstubAllGlobals();
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
  camera.fileId = 'photo-1';
  search.value = '';
});

it('says the site areas need signal and loads them on Try again', async () => {
  show(vi.fn(), { asDriver: true });
  vi.mocked(getBrowserApi().list).mockRejectedValueOnce(
    new TypeError('Failed to fetch'),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    "Origin and Destination couldn't load. Check your signal and try again.",
  );
  expect(screen.getByRole('button', { name: /^Origin/ })).toBeDisabled();

  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

  await choose(/^Origin/, 'Motorpool');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('stays on a step until its answers are in', async () => {
  show(vi.fn());
  await screen.findByText('NBC 1234');
  await next();
  expect(await screen.findByText('Choose where the trip starts.')).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Origin/ })).toHaveFocus();
  expect(screen.getByText(/Step 1 of 6/)).toBeTruthy();
});

function existingTrip(overrides: Partial<Trip> = {}): Trip {
  const actor = { id: 'driver-1', name: 'Test Driver' };
  return {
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
    ...overrides,
  };
}

it('corrects the trip date and time to the selected Manila minute', async () => {
  const trip = existingTrip();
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

it.each([
  ['2026-11-24T01:30:00.000Z', '2026-11-24T01:00:00.000Z'],
  ['2000-01-01T01:30:00.000Z', '2000-01-01T01:00:00.000Z'],
] as const)(
  'round-trips the chosen Manila minute from %s',
  async (original, expected) => {
    let stored = existingTrip({ startedAt: original });
    const save = vi.fn(async (_path: string, options: unknown) => {
      const { json } = options as { json: { startedAt: string } };
      stored = { ...stored, startedAt: json.startedAt };
      return stored;
    });
    show(save, { trip: stored });
    expect(screen.getByRole('combobox', { name: 'Hour' })).toHaveTextContent(
      '9 AM',
    );
    await chooseSelectOption('Minute', '00');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(save).toHaveBeenCalledExactlyOnceWith('/checklists/trip-1', {
      method: 'PATCH',
      csrfToken: 'csrf',
      json: { startedAt: expected },
    });
    cleanup();
    show(save, { trip: stored });
    expect(screen.getByRole('combobox', { name: 'Hour' })).toHaveTextContent(
      '9 AM',
    );
    expect(screen.getByRole('combobox', { name: 'Minute' })).toHaveTextContent(
      '00',
    );
  },
);

it('shows the offset of an old repeated Manila time and refuses to move it before 2000 (TC-BR-43)', async () => {
  const firstInstant = '1977-09-21T14:00:00.000Z';
  const trip = existingTrip({
    startedAt: firstInstant,
    status: 'COMPLETED',
    completedAt: '1977-09-22T00:00:00.000Z',
  });
  const save = vi.fn();
  show(save, { trip });
  expect(
    screen.getByRole('combobox', { name: 'UTC offset' }),
  ).toHaveTextContent('UTC+09:00');
  expect(screen.getByRole('combobox', { name: 'Hour' })).toHaveTextContent(
    '11 PM',
  );
  await chooseSelectOption('UTC offset', 'UTC+08:00');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(
    await screen.findByText('Choose a date on or after 1 January 2000.'),
  ).toBeVisible();
  expect(save).not.toHaveBeenCalled();
});

it('leaves the original timestamp precision intact on an unrelated trip edit', async () => {
  const trip = existingTrip({ startedAt: '1944-01-01T00:00:25.643Z' });
  const save = vi.fn().mockResolvedValue(trip);
  show(save, { trip });
  expect(screen.getByRole('combobox', { name: 'Hour' })).toHaveTextContent(
    '9 AM',
  );
  await userEvent.type(screen.getByLabelText('Remarks'), ' again');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await vi.waitFor(() =>
    expect(save).toHaveBeenCalledExactlyOnceWith('/checklists/trip-1', {
      method: 'PATCH',
      csrfToken: 'csrf',
      json: { remarks: 'Ready to go again' },
    }),
  );
});

it('rejects a new start after stored completion and reopens a valid correction', async () => {
  const trip = existingTrip({
    startedAt: '2026-11-24T01:30:25.643Z',
    status: 'COMPLETED',
    completedAt: '2026-11-24T03:00:00.000Z',
  });
  let stored = trip;
  const save = vi.fn(async (_path: string, options: unknown) => {
    const { json } = options as { json: { startedAt: string } };
    stored = { ...trip, ...json };
    return stored;
  });
  show(save, { trip });
  await chooseSelectOption('Hour', '12 PM');
  const submit = screen.getByRole('button', { name: 'Save changes' });
  await userEvent.click(submit);
  expect(
    await screen.findByText(
      'Choose a start at or before the recorded completion.',
    ),
  ).toBeVisible();
  expect(save).not.toHaveBeenCalled();
  await chooseSelectOption('Hour', '10 AM');
  await userEvent.click(submit);
  expect(save).toHaveBeenCalledExactlyOnceWith('/checklists/trip-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { startedAt: '2026-11-24T02:30:00.000Z' },
  });
  cleanup();
  show(save, { trip: stored });
  expect(screen.getByRole('combobox', { name: 'Hour' })).toHaveTextContent(
    '10 AM',
  );
  expect(screen.getByRole('combobox', { name: 'Minute' })).toHaveTextContent(
    '30',
  );
  expect(stored.odometerInPhoto).toEqual(trip.odometerInPhoto);
});

it('rejects a skipped Manila wall time in the rendered trip editor', async () => {
  const save = vi.fn();
  show(save, { trip: existingTrip({ startedAt: '1977-03-27T14:00:00.000Z' }) });
  await userEvent.click(screen.getByRole('button', { name: 'Date' }));
  await userEvent.click(
    screen.getByRole('button', { name: /March 28th, 1977/ }),
  );
  await chooseSelectOption('Hour', '12 AM');
  await chooseSelectOption('Minute', '00');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const date = screen.getByRole('button', { name: 'Date' });
  expect(date).toHaveAttribute('aria-invalid', 'true');
  expect(date).toHaveTextContent('28 Mar 1977');
  expect(save).not.toHaveBeenCalled();
});

it('rechecks a changed start against the current clock when saving', async () => {
  vi.setSystemTime(new Date('2026-11-26T01:00:00.000Z'));
  const save = vi.fn();
  show(save, { trip: existingTrip() });
  const date = screen.getByRole('button', { name: 'Date' });
  await userEvent.click(date);
  await userEvent.click(
    screen.getByRole('button', { name: /November 25th, 2026/ }),
  );
  vi.setSystemTime(new Date('2026-11-24T06:00:00.000Z'));
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(date).toHaveAttribute('aria-invalid', 'true');
  expect(date).toHaveTextContent('25 Nov 2026');
  expect(save).not.toHaveBeenCalled();
});

it('offers the real days in February and preserves a valid leap-day draft', async () => {
  const save = vi.fn();
  show(save, { trip: existingTrip({ startedAt: '2024-02-28T01:30:00.000Z' }) });
  const date = screen.getByRole('button', { name: 'Date' });
  await userEvent.click(date);
  expect(
    screen.queryByRole('button', { name: /February 31st, 2024/ }),
  ).toBeNull();
  await userEvent.click(
    screen.getByRole('button', { name: /February 29th, 2024/ }),
  );
  expect(date).toHaveTextContent('29 Feb 2024');
  expect(save).not.toHaveBeenCalled();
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

it('links to the open trip and says which one it is', FULL_FORM, async () => {
  show(() =>
    Promise.reject(
      new ApiError(422, {
        code: 'CHECKLIST_OPEN_EXISTS',
        message:
          'This driver already has an open trip on NBC 1234. End it first.',
        details: [{ field: 'openChecklistId', message: 'open-1' }],
      }),
    ),
  );
  await fillTrip();
  await userEvent.click(screen.getByRole('button', { name: 'Save trip' }));
  const link = await screen.findByRole('link', { name: 'Open that trip' });
  expect(link.getAttribute('href')).toBe('/m/trips/open-1');
  expect(
    screen.getByText(
      'This driver already has an open trip on NBC 1234. End it first.',
    ),
  ).toBeTruthy();
});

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
    await screen.findByText('NBC 1234');
    expect(canReload()).toBe(true);
    await fillTrip();
    expect(canReload()).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Save trip' }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/m'));
    // Queued, so leaving loses nothing (TC-UI-12).
    expect(canReload()).toBe(true);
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
  expect(
    screen.getByRole('heading', { level: 1, name: 'New trip' }),
  ).toBeVisible();
});

it('keeps the New trip heading while loading, after a failed load, and for a missing entry (TC-UI-11)', async () => {
  const hasHeading = () =>
    expect(
      screen.getByRole('heading', { level: 1, name: 'New trip' }),
    ).toBeVisible();
  const request = show(vi.fn());
  hasHeading();
  cleanup();

  search.value = 'entry=gone';
  show(vi.fn());
  expect(
    await screen.findByText('This entry is no longer in the Outbox'),
  ).toBeVisible();
  hasHeading();
  cleanup();

  request.mockRejectedValue(new Error('Offline'));
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TripForm csrfToken="csrf" />
    </QueryClientProvider>,
  );
  expect(await screen.findByText(/The trip form couldn.t load/)).toBeVisible();
  hasHeading();
});

it('saves a corrected odometer reading without a new photo', async () => {
  const trip = existingTrip();
  const save = vi.fn().mockResolvedValue(trip);
  show(save, { trip });
  const odometer = screen.getByLabelText('Odometer in (km)');
  await userEvent.clear(odometer);
  await userEvent.type(odometer, '48310.5');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await vi.waitFor(() =>
    expect(save).toHaveBeenCalledExactlyOnceWith('/checklists/trip-1', {
      method: 'PATCH',
      csrfToken: 'csrf',
      json: { odometerIn: '48310.5' },
    }),
  );
  expect(
    screen.queryByText('Take a new photo for the changed reading.'),
  ).not.toBeInTheDocument();
});

it(
  'sends nothing for someone else who signed in after "Sign in to save" (TC-CSRF-02)',
  FULL_FORM,
  async () => {
    const { tokens, client } = signedInAsSomeoneElse();
    show((path, options) => client.request(path, options as object));
    await fillTrip();
    const save = screen.getByRole('button', { name: 'Save trip' });
    await userEvent.click(save);
    await screen.findByRole('link', { name: 'Sign in' });
    await userEvent.click(save);
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining('Someone else is signed in now'),
      ),
    );
    expect(tokens).toEqual(['csrf', 'csrf']);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText('Ready to go')).toBeVisible();
  },
);

it.each([true, false])(
  'keeps a started trip when a background refresh fails (TC-UI-12, driver: %s)',
  async (asDriver) => {
    const request = show(vi.fn(), { asDriver });
    await screen.findByText('NBC 1234');
    await choose(/^Origin/, 'Motorpool');
    await failRefresh(request);
    expect(screen.getByRole('button', { name: /^Origin/ })).toHaveTextContent(
      'Motorpool',
    );
  },
);
