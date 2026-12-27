// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { saveOfflineCopy } from '@/features/outbox/offline-copy';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import { queueEntry, shouldQueue } from '@/features/outbox/queue-entry';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { canReload } from '@/test/can-reload';
import { setupRadixDom } from '@/test/radix';
import { signedInAsSomeoneElse } from '@/test/signed-in-again';
import type { CarWash } from './api';
import { CarWashForm } from './car-wash-form';
import { carWashFormSchema } from './schemas';

setupRadixDom();

const vehicle = {
  id: '6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10',
  plateNumber: 'TEST 321',
  brand: 'Toyota',
  model: 'Hilux',
};
const photoId = 'e265573e-0491-4017-8c47-499578050bf2';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/features/outbox/offline-copy', () => ({
  readOfflineCopy: vi.fn(),
  saveOfflineCopy: vi.fn(),
}));
vi.mock('@/features/outbox/queue-entry', async (load) => ({
  ...(await load<typeof import('@/features/outbox/queue-entry')>()),
  queueEntry: vi.fn(),
  shouldQueue: vi.fn(),
}));
const PHOTO = new File(['jpeg'], 'wash.jpg', { type: 'image/jpeg' });
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/forms/file-upload-field', () => ({
  CameraField: ({
    category,
    onChange,
    onFile,
  }: {
    category: string;
    onChange: (id: string) => void;
    onFile?: (photo: { file: File; fileId: string | null }) => void;
  }) => (
    <button
      type="button"
      onClick={() => {
        onFile?.({ file: PHOTO, fileId: null });
        onChange(photoId);
      }}
    >
      Upload {category}
    </button>
  ),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

function renderForm(
  props: ComponentProps<typeof CarWashForm>,
  asDriver = false,
) {
  vi.mocked(saveOfflineCopy).mockResolvedValue();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const form = <CarWashForm {...props} />;
  render(
    <QueryClientProvider client={client}>
      {asDriver ? (
        <DriverUserProvider userId="user-driver">{form}</DriverUserProvider>
      ) : (
        form
      )}
    </QueryClientProvider>,
  );
}

it('shows the original Manila wash day read-only and submits it after editing the queued draft', async () => {
  vi.setSystemTime(new Date('2026-12-02T04:00:00.000Z'));
  const capturedAt = '2026-11-30T16:02:00.000Z';
  const editing: QueuedEntry = {
    seq: 1,
    localId: 'wash-local',
    revision: 'original-revision',
    userId: 'user-driver',
    kind: 'CAR_WASH',
    status: 'NEEDS_ATTENTION',
    error: null,
    capturedAt,
    idempotencyKey: 'original-key',
    checklistId: null,
    startLocalId: null,
    confirmWarnings: [],
    summary: { vehicle, odometerIn: null },
    payload: {
      vehicleId: vehicle.id,
      washDate: '2026-12-01',
      location: 'Old wash location',
    },
    photos: [
      {
        field: 'photoFileId',
        category: 'CAR_WASH_PHOTO',
        fileId: photoId,
        file: PHOTO,
      },
    ],
  };
  const request = vi.fn();
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn(),
    upload: vi.fn(),
  });
  vi.mocked(queueEntry).mockResolvedValueOnce();
  renderForm(
    {
      csrfToken: 'csrf',
      mode: 'driver',
      assignedVehicle: vehicle,
      editing,
      onSaved: vi.fn(),
      onCancel: vi.fn(),
    },
    true,
  );
  expect(screen.getByText('Captured wash date (Manila)')).toBeVisible();
  expect(screen.getByText('1 Dec 2026')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Wash date' })).toBeNull();
  await userEvent.type(screen.getByLabelText('Location'), ' corrected');
  await userEvent.click(
    screen.getByRole('button', { name: 'Record car wash' }),
  );
  expect(queueEntry).toHaveBeenCalledExactlyOnceWith(
    'user-driver',
    expect.objectContaining({
      payload: expect.objectContaining({
        washDate: '2026-12-01',
        location: 'Old wash location corrected',
      }),
      photos: editing.photos,
    }),
    editing,
    capturedAt,
  );
  expect(request).not.toHaveBeenCalled();
});

it('defaults to the assigned vehicle and preserves the photo and key on retry', async () => {
  const user = userEvent.setup();
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValue({ id: 'wash-1' });
  const list = vi.fn().mockResolvedValue({
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({ request, list, upload: vi.fn() });
  const onSaved = vi.fn();
  renderForm({
    csrfToken: 'csrf',
    mode: 'driver',
    assignedVehicle: vehicle,
    onSaved,
    onCancel: vi.fn(),
  });

  expect(screen.getByText(/TEST 321/)).toBeVisible();
  await user.type(screen.getByLabelText('Location'), 'Motorpool');
  await user.click(
    screen.getByRole('button', { name: 'Upload CAR_WASH_PHOTO' }),
  );
  await user.click(screen.getByRole('button', { name: 'Record car wash' }));
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(screen.getByLabelText('Location')).toHaveValue('Motorpool');
  await user.click(screen.getByRole('button', { name: 'Record car wash' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  const [, options] = request.mock.calls[0];
  expect(options.json).toMatchObject({
    vehicleId: vehicle.id,
    location: 'Motorpool',
    photoFileId: photoId,
  });
  expect(options.json).not.toHaveProperty('driverId');
  expect(request.mock.calls[1][1]).toEqual(options);
});

it('requires the photo and rejects a future wash date', () => {
  const result = carWashFormSchema('2026-12-01', false).safeParse({
    vehicleId: vehicle.id,
    driverId: '',
    washDate: '2026-12-02',
    location: 'Motorpool',
    notes: '',
    photoFileId: '',
  });
  expect(result.error?.issues.map(({ path }) => path[0])).toEqual([
    'washDate',
    'photoFileId',
  ]);
});

it.each([200, 401, 400])(
  'keeps the original attempt across Manila midnight for a save response with status %i',
  async (status) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const attemptedAt = '2026-12-20T15:59:58.000Z';
    vi.setSystemTime(new Date(attemptedAt));
    vi.mocked(shouldQueue).mockResolvedValue(false);
    vi.mocked(queueEntry).mockResolvedValue();
    const message = 'Correct the location.';
    const request = vi.fn().mockImplementation(async () => {
      vi.setSystemTime(new Date('2026-12-20T16:00:01.000Z'));
      throw new ApiError(status, {
        code: status === 400 ? 'VALIDATION_FAILED' : 'INVALID_RESPONSE',
        message,
        details: status === 400 ? [{ field: 'location', message }] : [],
      });
    });
    vi.mocked(getBrowserApi).mockReturnValue({
      request,
      list: vi.fn().mockResolvedValue({ data: [], meta: { totalPages: 0 } }),
      upload: vi.fn(),
    });
    renderForm(
      {
        mode: 'driver',
        assignedVehicle: vehicle,
        csrfToken: 'csrf',
        onSaved: vi.fn(),
        onCancel: vi.fn(),
      },
      true,
    );
    await userEvent.type(screen.getByLabelText('Location'), 'Motorpool');
    await userEvent.click(
      screen.getByRole('button', { name: 'Upload CAR_WASH_PHOTO' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Record car wash' }),
    );

    const key = request.mock.calls[0][1].headers['Idempotency-Key'];
    if (status === 200) {
      expect(queueEntry).toHaveBeenCalledWith(
        'user-driver',
        expect.objectContaining({
          idempotencyKey: key,
          payload: expect.objectContaining({ washDate: '2026-12-20' }),
        }),
        undefined,
        attemptedAt,
      );
    } else {
      expect(queueEntry).not.toHaveBeenCalled();
      expect(screen.getByLabelText('Location')).toHaveValue('Motorpool');
      if (status === 401)
        expect(screen.getByRole('link', { name: 'Sign in' })).toBeVisible();
      else expect(screen.getByText(message)).toBeVisible();
    }
  },
);

it('updates a legacy wash without rewriting its date or photo, then corrects the date across Manila midnight', async () => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  vi.setSystemTime(new Date('2026-12-20T15:59:00Z'));
  const person = {
    id: 'dd8dc1df-5a33-4f08-96bc-8c43c4857f1b',
    name: 'Juan Cruz',
  };
  const wash: CarWash = {
    id: 'wash-1',
    vehicle,
    driver: person,
    washDate: '2026-12-22',
    location: 'Yard',
    notes: null,
    photo: {
      id: photoId,
      originalName: 'wash.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 100,
      category: 'CAR_WASH_PHOTO',
      hasThumbnail: false,
    },
    createdBy: person,
    createdAt: '2026-12-20T11:00:00Z',
    updatedAt: '2026-12-20T11:00:00Z',
  };
  const request = vi.fn().mockResolvedValue(wash);
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn().mockResolvedValue({ data: [], meta: { totalPages: 0 } }),
    upload: vi.fn(),
  });
  renderForm({
    mode: 'office',
    wash,
    csrfToken: 'csrf',
    onSaved: vi.fn(),
    onCancel: vi.fn(),
  });
  const location = screen.getByLabelText('Location');
  await user.clear(location);
  await user.type(location, 'Motorpool');
  const save = screen.getByRole('button', { name: 'Save changes' });
  await user.click(save);
  expect(request).toHaveBeenLastCalledWith(
    '/car-washes/wash-1',
    expect.objectContaining({
      method: 'PATCH',
      json: { location: 'Motorpool' },
    }),
  );
  await user.click(screen.getByRole('button', { name: 'Wash date' }));
  const nextDay = () =>
    screen.getByRole('button', { name: /December 21st, 2026/ });
  expect(nextDay()).toBeDisabled();
  act(() => vi.advanceTimersByTime(120_000));
  expect(nextDay()).toBeEnabled();
  await user.click(nextDay());
  await user.click(save);
  expect(request).toHaveBeenLastCalledWith(
    '/car-washes/wash-1',
    expect.objectContaining({
      method: 'PATCH',
      json: { location: 'Motorpool', washDate: '2026-12-21' },
    }),
  );
});

it('keeps the car wash and its photo on the phone without signal', async () => {
  const user = userEvent.setup();
  vi.mocked(shouldQueue).mockResolvedValue(true);
  vi.mocked(queueEntry).mockResolvedValue();
  const request = vi.fn();
  const list = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.mocked(getBrowserApi).mockReturnValue({ request, list, upload: vi.fn() });
  renderForm(
    {
      csrfToken: 'csrf',
      mode: 'driver',
      assignedVehicle: vehicle,
      onSaved: vi.fn(),
      onCancel: vi.fn(),
    },
    true,
  );

  expect(canReload()).toBe(true);
  await user.type(screen.getByLabelText('Location'), 'Motorpool');
  await user.click(
    screen.getByRole('button', { name: 'Upload CAR_WASH_PHOTO' }),
  );
  expect(canReload()).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Record car wash' }));

  await waitFor(() => expect(push).toHaveBeenCalledWith('/m'));
  // Queued, so leaving loses nothing (TC-UI-12).
  expect(canReload()).toBe(true);
  expect(request).not.toHaveBeenCalled();
  expect(queueEntry).toHaveBeenCalledWith(
    'user-driver',
    {
      kind: 'CAR_WASH',
      payload: {
        vehicleId: vehicle.id,
        washDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        location: 'Motorpool',
        notes: null,
      },
      photos: [
        {
          field: 'photoFileId',
          category: 'CAR_WASH_PHOTO',
          file: PHOTO,
          fileId: null,
        },
      ],
      summary: { vehicle, odometerIn: null },
      idempotencyKey: expect.any(String),
      confirmWarnings: [],
      checklistId: null,
      startLocalId: null,
    },
    undefined,
    expect.any(String),
  );
});

it('sends nothing for someone else who signed in after "Sign in to save" (TC-CSRF-02)', async () => {
  const { tokens, client } = signedInAsSomeoneElse();
  vi.mocked(getBrowserApi).mockReturnValue({ ...client, list: vi.fn() });
  const onSaved = vi.fn();
  renderForm({
    csrfToken: 'csrf',
    mode: 'driver',
    assignedVehicle: vehicle,
    onSaved,
    onCancel: vi.fn(),
  });
  await userEvent.type(screen.getByLabelText('Location'), 'Motorpool');
  await userEvent.click(
    screen.getByRole('button', { name: 'Upload CAR_WASH_PHOTO' }),
  );
  const save = screen.getByRole('button', { name: 'Record car wash' });
  await userEvent.click(save);
  await screen.findByRole('link', { name: 'Sign in' });
  await userEvent.click(save);
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining('Someone else is signed in now'),
    ),
  );
  expect(tokens).toEqual(['csrf', 'csrf']);
  expect(onSaved).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Location')).toHaveValue('Motorpool');
});

it('asks before a typed car wash is canceled, not when nothing was typed (TC-UI-12)', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    request: vi.fn(),
    list: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    upload: vi.fn(),
  });
  const onCancel = vi.fn();
  renderForm({
    csrfToken: 'csrf',
    mode: 'driver',
    assignedVehicle: vehicle,
    onSaved: vi.fn(),
    onCancel,
  });
  const cancel = screen.getByRole('button', { name: 'Cancel' });
  await userEvent.click(cancel);
  expect(onCancel).toHaveBeenCalledOnce();

  await userEvent.type(screen.getByLabelText('Location'), 'Motorpool');
  await userEvent.click(cancel);
  expect(onCancel).toHaveBeenCalledOnce();
  await userEvent.click(
    screen.getByRole('button', { name: 'Discard changes' }),
  );
  expect(onCancel).toHaveBeenCalledTimes(2);
});
