// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { queueEntry, shouldQueue } from '@/features/outbox/queue-entry';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { EndTripForm } from './end-trip-form';

setupRadixDom();

const push = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock('@/components/forms/file-upload-field', () => ({
  CameraField: ({
    label,
    onChange,
    onFile,
  }: {
    label: string;
    onChange: (id: string) => void;
    onFile?: (photo: { file: File; fileId: string | null }) => void;
  }) => (
    <button
      type="button"
      onClick={() => {
        onFile?.({ file: PHOTO, fileId: null });
        onChange('photo-out');
      }}
    >
      {label}
    </button>
  ),
}));
vi.mock('@/features/outbox/queue-entry', async (load) => ({
  ...(await load<typeof import('@/features/outbox/queue-entry')>()),
  queueEntry: vi.fn(),
  shouldQueue: vi.fn(),
}));

const PHOTO = new File(['jpeg'], 'odometer.jpg', { type: 'image/jpeg' });
const vehicle = {
  id: 'vehicle-1',
  plateNumber: 'NBC 1234',
  brand: 'Toyota',
  model: 'Hilux',
};

function show(request: (path: string, options?: unknown) => unknown) {
  vi.mocked(getBrowserApi).mockReturnValue({
    request: vi.fn().mockImplementation(request),
    list: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EndTripForm
        csrfToken="csrf"
        trip={{ id: 'trip-1', odometerIn: '48231.5' }}
      />
    </QueryClientProvider>,
  );
}

async function enter(reading: string): Promise<void> {
  await userEvent.type(screen.getByLabelText(/^Odometer out/), reading);
  await userEvent.click(
    screen.getByRole('button', { name: 'Photo of the odometer' }),
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it('shows the distance as the reading is typed', async () => {
  show(vi.fn());
  await userEvent.type(screen.getByLabelText(/^Odometer out/), '48302');
  expect(screen.getByText('70.5 km')).toBeTruthy();
});

it('asks to confirm a trip over 1,000 km, then ends it (TRIP_DISTANCE_HIGH)', async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError(422, {
        code: 'CONFIRMATION_REQUIRED',
        message: 'Please confirm to continue.',
        details: [
          {
            field: 'odometerOut',
            code: 'TRIP_DISTANCE_HIGH',
            message:
              'This trip is 1768.5 km, over 1,000 km. Check the odometer out.',
          },
        ],
      }),
    )
    .mockResolvedValueOnce({ id: 'trip-1' });
  show(request);
  await enter('50000');
  await userEvent.click(screen.getByRole('button', { name: 'End trip' }));
  expect(await screen.findByText(/over 1,000 km/)).toBeTruthy();
  await userEvent.click(
    screen.getByRole('button', { name: 'Confirm and save' }),
  );
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/m/trips/trip-1'));
  expect(request).toHaveBeenLastCalledWith('/checklists/trip-1/complete', {
    method: 'POST',
    csrfToken: 'csrf',
    json: {
      odometerOut: '50000',
      odometerOutPhotoId: 'photo-out',
      confirmWarnings: ['TRIP_DISTANCE_HIGH'],
    },
    headers: { 'Idempotency-Key': expect.any(String) },
  });
});

it('shows ODOMETER_OUT_BELOW_IN on the reading', async () => {
  show(
    vi.fn().mockRejectedValue(
      new ApiError(422, {
        code: 'ODOMETER_OUT_BELOW_IN',
        message: "The odometer out can't be below the odometer in.",
        details: [
          { field: 'odometerOut', message: 'Enter at least the odometer in.' },
        ],
      }),
    ),
  );
  await enter('48300');
  await userEvent.click(screen.getByRole('button', { name: 'End trip' }));
  expect(
    await screen.findByText('Enter at least the odometer in.'),
  ).toBeTruthy();
});

function showOffline(trip: {
  id: string | null;
  odometerIn: string;
  startedAt?: string;
}) {
  vi.mocked(shouldQueue).mockResolvedValue(true);
  vi.mocked(queueEntry).mockResolvedValue();
  const request = vi.fn();
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DriverUserProvider userId="user-driver">
        <EndTripForm
          csrfToken="csrf"
          trip={trip}
          queue={{ startLocalId: trip.id ? null : 'start-1', vehicle }}
        />
      </DriverUserProvider>
    </QueryClientProvider>,
  );
  return request;
}

it('keeps a new early offline end draft and queues it when the local clock reaches the start', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const startedAt = '2026-12-20T01:04:00.000Z';
  vi.setSystemTime(new Date('2026-12-20T01:00:00.000Z'));
  const request = showOffline({ id: null, odometerIn: '48231.5', startedAt });
  await enter('48302');
  const save = screen.getByRole('button', { name: 'End trip' });
  await userEvent.click(save);
  expect(
    await screen.findByText(/when the recorded trip starts/),
  ).toBeVisible();
  expect(screen.getByLabelText(/^Odometer out/)).toHaveValue('48302');
  expect(queueEntry).not.toHaveBeenCalled();

  vi.setSystemTime(new Date(startedAt));
  await userEvent.click(save);
  expect(queueEntry).toHaveBeenCalledWith(
    'user-driver',
    expect.objectContaining({
      startLocalId: 'start-1',
      payload: { odometerOut: '48302' },
      photos: [expect.objectContaining({ file: PHOTO })],
    }),
    undefined,
    startedAt,
  );
  expect(request).not.toHaveBeenCalled();
});

it('keeps an end trip on the phone without signal, waiting for its queued start', async () => {
  const request = showOffline({ id: null, odometerIn: '48231.5' });
  await enter('48302');

  await userEvent.click(screen.getByRole('button', { name: 'End trip' }));

  await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/m'));
  expect(request).not.toHaveBeenCalled();
  expect(queueEntry).toHaveBeenCalledWith(
    'user-driver',
    {
      kind: 'END_TRIP',
      payload: { odometerOut: '48302' },
      photos: [
        {
          field: 'odometerOutPhotoId',
          category: 'ODOMETER_PHOTO',
          file: PHOTO,
          fileId: null,
        },
      ],
      summary: { vehicle, odometerIn: '48231.5' },
      idempotencyKey: expect.any(String),
      confirmWarnings: [],
      checklistId: null,
      startLocalId: 'start-1',
    },
    undefined,
    expect.any(String),
  );
});

it('confirms a trip over 1,000 km on the phone before queueing it', async () => {
  showOffline({ id: 'trip-1', odometerIn: '48231.5' });
  await enter('50000');

  await userEvent.click(screen.getByRole('button', { name: 'End trip' }));
  expect(
    await screen.findByText(
      'This trip is 1768.5 km, over 1,000 km. Check the odometer out.',
    ),
  ).toBeTruthy();
  expect(queueEntry).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole('button', { name: 'Confirm and save' }),
  );

  await vi.waitFor(() =>
    expect(queueEntry).toHaveBeenCalledWith(
      'user-driver',
      expect.objectContaining({
        checklistId: 'trip-1',
        confirmWarnings: ['TRIP_DISTANCE_HIGH'],
      }),
      undefined,
      expect.any(String),
    ),
  );
});

it('refuses an odometer out below the odometer in on the phone', async () => {
  showOffline({ id: 'trip-1', odometerIn: '48231.5' });
  await enter('48000');

  await userEvent.click(screen.getByRole('button', { name: 'End trip' }));

  expect(
    await screen.findByText('Enter at least the odometer in, 48,231.5 km.'),
  ).toBeTruthy();
  expect(queueEntry).not.toHaveBeenCalled();
});
