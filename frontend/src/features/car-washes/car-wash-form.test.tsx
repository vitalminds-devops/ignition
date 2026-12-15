// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { saveOfflineCopy } from '@/features/outbox/offline-copy';
import { queueEntry, shouldQueue } from '@/features/outbox/queue-entry';
import { getBrowserApi } from '@/lib/api-client';
import { CarWashForm } from './car-wash-form';
import { carWashFormSchema } from './schemas';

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
  cleanup();
  vi.clearAllMocks();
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

  await user.type(screen.getByLabelText('Location'), 'Motorpool');
  await user.click(
    screen.getByRole('button', { name: 'Upload CAR_WASH_PHOTO' }),
  );
  await user.click(screen.getByRole('button', { name: 'Record car wash' }));

  await waitFor(() => expect(push).toHaveBeenCalledWith('/m'));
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
  );
});
