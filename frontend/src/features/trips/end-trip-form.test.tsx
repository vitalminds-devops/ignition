// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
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
  }: {
    label: string;
    onChange: (id: string) => void;
  }) => (
    <button type="button" onClick={() => onChange('photo-out')}>
      {label}
    </button>
  ),
}));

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
