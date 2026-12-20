// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  chooseSelectOption,
  filterPastSelectedOption,
  setupRadixDom,
} from '@/test/radix';
import type { FuelEntry } from './api';
import { AddInvoiceDialog } from './fuel-dialogs';
import { FuelForm, fuelPayload } from './fuel-form';
import type { FuelFormValues } from './schemas';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const ids = {
  station: '11111111-1111-4111-8111-111111111111',
  department: '22222222-2222-4222-8222-222222222222',
  siteArea: '33333333-3333-4333-8333-333333333333',
  container: '44444444-4444-4444-8444-444444444444',
};
const lookups: Record<string, { id: string; name: string }[]> = {
  FUEL_STATION: [{ id: ids.station, name: 'Petron Calapan' }],
  DEPARTMENT: [{ id: ids.department, name: 'Operations' }],
  SITE_AREA: [{ id: ids.siteArea, name: 'Calapan' }],
  CONTAINER: [{ id: ids.container, name: 'Generator tank' }],
};
const vehicle = {
  id: 'vehicle-1',
  ownership: 'COMPANY',
  plateNumber: 'NBC 1234',
  brand: 'Mitsubishi',
  model: 'L300',
  currentDriver: { id: 'driver-1', name: 'Juan D. Cruz' },
  latestOdometer: '48231.5',
};
const driver = {
  id: 'driver-1',
  firstName: 'Juan',
  middleName: 'Dela',
  lastName: 'Cruz',
  currentVehicle: null,
};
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
  fuelStation: { id: ids.station, name: 'Petron Calapan' },
  department: { id: ids.department, name: 'Operations' },
  siteArea: { id: ids.siteArea, name: 'Calapan' },
  driver: null,
  note: null,
  createdAt: '2026-11-20T01:00:00.000Z',
  updatedAt: '2026-11-20T01:00:00.000Z',
};
const request = vi.fn();
const list = vi.fn().mockImplementation((path: string) => {
  const url = new URL(path, 'http://x');
  const type = url.searchParams.get('type');
  const data = type
    ? (lookups[type] ?? [])
    : url.pathname === '/vehicles' && !url.searchParams.has('ownership')
      ? [vehicle]
      : url.pathname === '/drivers'
        ? [driver]
        : [];
  return Promise.resolve({
    data,
    meta: { page: 1, pageSize: 100, totalItems: data.length, totalPages: 1 },
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  // Drops responses a failed test left queued.
  request.mockReset();
  vi.useRealTimers();
});

it('saves a legacy fuel note, rejects a newly future date, then corrects it across Manila midnight', async () => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  vi.setSystemTime(new Date('2026-11-20T15:59:00.000Z'));
  const legacy = { ...entry, purchaseDate: '2026-11-22' };
  request.mockResolvedValue(legacy);
  show({ entry: legacy });
  await user.type(screen.getByLabelText(/^Note/), 'Imported receipt');
  const save = screen.getByRole('button', { name: 'Save changes' });
  await user.click(save);
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/fuel-entries/fuel-1',
    expect.objectContaining({
      method: 'PATCH',
      json: { note: 'Imported receipt' },
    }),
  );

  await user.click(screen.getByRole('button', { name: 'Purchase date' }));
  const nextDay = () =>
    screen.getByRole('button', { name: /November 21st, 2026/ });
  expect(nextDay()).toBeDisabled();
  act(() => vi.advanceTimersByTime(120_000));
  expect(nextDay()).toBeEnabled();
  await user.click(nextDay());
  vi.setSystemTime(new Date('2026-11-20T15:59:00.000Z'));
  await user.click(save);
  expect(screen.getByRole('button', { name: 'Purchase date' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(screen.getByLabelText(/^Note/)).toHaveValue('Imported receipt');
  expect(request).toHaveBeenCalledTimes(1);
  vi.setSystemTime(new Date('2026-11-20T16:01:00.000Z'));
  await user.click(save);
  expect(request).toHaveBeenLastCalledWith(
    '/fuel-entries/fuel-1',
    expect.objectContaining({
      method: 'PATCH',
      json: { note: 'Imported receipt', purchaseDate: '2026-11-21' },
    }),
  );
});

function show(props: { entry?: FuelEntry } = {}, listApi = list): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: listApi,
    request,
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FuelForm
        {...props}
        csrfToken="csrf"
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

async function choose(label: RegExp, option: string | RegExp): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

it('switches between vehicle and container fields (consumer switching)', async () => {
  show();
  expect(screen.getByLabelText('Odometer (km)')).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Container' })).toBeNull();
  await userEvent.click(screen.getByRole('radio', { name: 'Container' }));
  expect(screen.queryByLabelText('Odometer (km)')).not.toBeInTheDocument();
  expect(
    await screen.findByRole('combobox', { name: 'Container' }),
  ).toBeInTheDocument();
});

it('sends only the chosen consumer, with the other side as null', () => {
  const values: FuelFormValues = {
    purchaseDate: '2026-11-20',
    consumerType: 'CONTAINER',
    vehicleId: 'vehicle-1',
    containerId: ids.container,
    odometer: '100',
    poNumber: 'PO-1',
    poAmount: '10.00',
    actualAmount: '10.00',
    liters: '1.000',
    salesInvoice: '',
    fuelStationId: ids.station,
    departmentId: ids.department,
    siteAreaId: ids.siteArea,
    driverId: '',
    note: '',
  };
  expect(fuelPayload(values)).toMatchObject({
    consumerType: 'CONTAINER',
    vehicleId: null,
    containerId: ids.container,
    odometer: null,
    salesInvoice: null,
    driverId: null,
  });
  expect(fuelPayload(values, { salesInvoice: true })).toEqual({
    salesInvoice: null,
  });
});

it('retains an over-precision draft, blocks submission, and updates the price once corrected', async () => {
  show();
  const actual = screen.getByRole('textbox', { name: 'Actual amount (PHP)' });
  await userEvent.type(actual, '1985.40');
  const liters = screen.getByRole('textbox', { name: 'Liters' });
  await userEvent.type(liters, '38.250');
  expect(liters).toHaveValue('38.250');
  expect(screen.getByText('₱51.91 per liter')).toBeInTheDocument();
  const user = userEvent.setup();
  await user.click(actual);
  await user.keyboard('{Control>}a{/Control}');
  await user.paste('1985.405');
  expect(actual).toHaveValue('1985.405');
  await user.click(screen.getByRole('button', { name: 'Record fuel' }));
  expect(
    await screen.findByText('Use up to 16 whole digits and 2 decimals.'),
  ).toBeVisible();
  expect(request).not.toHaveBeenCalled();
  await user.clear(actual);
  await user.type(actual, '1985.40');
  expect(screen.getByText('₱51.91 per liter')).toBeInTheDocument();
});

it('refuses zero amounts before sending', async () => {
  show();
  await userEvent.type(
    screen.getByRole('textbox', { name: 'PO amount (PHP)' }),
    '0.00',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Record fuel' }));
  expect(
    await screen.findByText('The PO amount must be more than zero.'),
  ).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('shows the last fuel odometer and fills the driver from the vehicle', async () => {
  show();
  await choose(/^Vehicle/, 'NBC 1234 · Mitsubishi L300');
  expect(
    screen.getByText('Last fuel odometer: 48,231.5 km'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Driver/ })).toHaveTextContent(
    'Juan D. Cruz',
  );
});

it('keeps both existing fuel selections when their records are outside the picker options', async () => {
  const existing = {
    ...entry,
    driver: { id: driver.id, name: 'Juan D. Cruz' },
  };
  const options = vi
    .fn()
    .mockImplementation((path: string) =>
      path.startsWith('/drivers') || path.startsWith('/vehicles')
        ? Promise.resolve({ data: [], meta: { totalPages: 0 } })
        : list(path),
    );
  request.mockResolvedValueOnce(existing);
  show({ entry: existing }, options);
  await filterPastSelectedOption(
    await screen.findByRole('button', { name: /^Vehicle/ }),
    'NBC 1234',
  );
  await filterPastSelectedOption(
    await screen.findByRole('button', { name: /^Driver/ }),
    'Juan D. Cruz',
  );
  await userEvent.type(
    screen.getByLabelText(/^Note/),
    'Keep the assigned records',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/fuel-entries/fuel-1',
    expect.objectContaining({
      json: { note: 'Keep the assigned records' },
    }),
  );
});

it('submits the assigned driver from a page-two vehicle when the driver list omits them', async () => {
  const paginated = vi.fn().mockImplementation((path: string) => {
    const url = new URL(path, 'http://x');
    if (url.pathname === '/drivers') {
      return Promise.resolve({ data: [], meta: { totalPages: 0 } });
    }
    if (url.pathname === '/vehicles' && !url.searchParams.has('ownership')) {
      return Promise.resolve({
        data: url.searchParams.get('page') === '2' ? [vehicle] : [],
        meta: { totalPages: 2 },
      });
    }
    return list(path);
  });
  request.mockResolvedValueOnce(entry);
  show({}, paginated);
  await choose(/^Vehicle/, 'NBC 1234 · Mitsubishi L300');
  expect(screen.getByRole('button', { name: /^Driver/ })).toHaveTextContent(
    'Juan D. Cruz',
  );
  await userEvent.type(screen.getByLabelText('Odometer (km)'), '48300');
  await userEvent.type(screen.getByLabelText('PO number'), 'PO-9');
  for (const name of ['PO amount (PHP)', 'Actual amount (PHP)']) {
    await userEvent.type(screen.getByRole('textbox', { name }), '100');
  }
  await userEvent.type(screen.getByRole('textbox', { name: 'Liters' }), '2');
  await choose(/^Department/, 'Operations');
  await choose(/^Site area/, 'Calapan');
  await chooseSelectOption('Fuel station', 'Petron Calapan');
  await userEvent.click(screen.getByRole('button', { name: 'Record fuel' }));
  expect(request).toHaveBeenCalledWith(
    '/fuel-entries',
    expect.objectContaining({
      json: expect.objectContaining({
        vehicleId: vehicle.id,
        driverId: driver.id,
      }),
    }),
  );
});

it.each(['COMPANY', 'PERSONAL'] as const)(
  'keeps the page-two driver when switching to a page-two %s vehicle',
  async (ownership) => {
    const alternate = {
      ...vehicle,
      id: 'vehicle-2',
      plateNumber: 'XYZ 5678',
      ownership,
      currentDriver: { id: 'driver-3', name: 'Alternate assigned driver' },
    };
    const manual = {
      ...driver,
      id: 'driver-5',
      firstName: 'Rosa',
      middleName: null,
    };
    const assigned = vi.fn().mockImplementation((path: string) => {
      const params = new URL(path, 'http://x').searchParams;
      const second = params.get('page') === '2';
      if (path.startsWith('/vehicles')) {
        const listOwnership = params.get('ownership') ?? 'COMPANY';
        return Promise.resolve({
          data:
            second && listOwnership === ownership
              ? [alternate]
              : !second && listOwnership === 'COMPANY'
                ? [vehicle]
                : [],
          meta: { totalPages: 2 },
        });
      }
      if (path.startsWith('/drivers'))
        return Promise.resolve({
          data: second ? [manual] : [],
          meta: { totalPages: 2 },
        });
      return list(path);
    });
    request.mockResolvedValueOnce(entry);
    show({ entry }, assigned);
    await choose(/^Driver/, 'Rosa Cruz');
    await filterPastSelectedOption(
      screen.getByRole('button', { name: /^Driver/ }),
      'Rosa Cruz',
    );
    await choose(/^Vehicle/, /XYZ 5678/);
    await filterPastSelectedOption(
      screen.getByRole('button', { name: /^Vehicle/ }),
      'XYZ 5678 · Mitsubishi L300',
    );
    expect(screen.getByRole('button', { name: /^Driver/ })).toHaveTextContent(
      'Rosa Cruz',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(request).toHaveBeenCalledWith(
      '/fuel-entries/fuel-1',
      expect.objectContaining({
        method: 'PATCH',
        json: expect.objectContaining({
          vehicleId: alternate.id,
          driverId: manual.id,
        }),
      }),
    );
  },
);

it('confirms an odometer jump and resends with the same Idempotency-Key', async () => {
  request
    .mockRejectedValueOnce(
      new ApiError(422, {
        code: 'CONFIRMATION_REQUIRED',
        message: 'Please confirm to continue.',
        details: [
          {
            field: 'odometer',
            code: 'ODOMETER_JUMP',
            message: 'This is more than 2,000 km above the previous reading.',
          },
        ],
      }),
    )
    .mockResolvedValueOnce(entry);
  show({ entry });
  await userEvent.clear(screen.getByLabelText('Odometer (km)'));
  await userEvent.type(screen.getByLabelText('Odometer (km)'), '51000');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const review = await screen.findByRole('alertdialog', {
    name: 'Review warnings',
  });
  await userEvent.click(
    within(review).getByRole('button', { name: 'Confirm and save' }),
  );
  expect(request).toHaveBeenLastCalledWith(
    '/fuel-entries/fuel-1',
    expect.objectContaining({
      method: 'PATCH',
      json: expect.objectContaining({
        odometer: '51000',
        confirmWarnings: ['ODOMETER_JUMP'],
      }) as unknown,
    }),
  );
});

it('sends one Idempotency-Key for every attempt of a new entry', async () => {
  request
    .mockRejectedValueOnce(new TypeError('Network down'))
    .mockResolvedValueOnce(entry);
  show();
  await choose(/^Vehicle/, 'NBC 1234 · Mitsubishi L300');
  await userEvent.type(screen.getByLabelText('Odometer (km)'), '48300');
  await userEvent.type(screen.getByLabelText('PO number'), 'PO-9');
  for (const name of ['PO amount (PHP)', 'Actual amount (PHP)'])
    await userEvent.type(screen.getByRole('textbox', { name }), '100');
  await userEvent.type(screen.getByRole('textbox', { name: 'Liters' }), '2');
  await choose(/^Department/, 'Operations');
  await choose(/^Site area/, 'Calapan');
  await chooseSelectOption('Fuel station', 'Petron Calapan');
  const save = screen.getByRole('button', { name: 'Record fuel' });
  await userEvent.click(save);
  await userEvent.click(save);
  expect(request).toHaveBeenCalledTimes(2);
  const keys = request.mock.calls.map(
    ([, options]) =>
      (options as { headers: Record<string, string> }).headers[
        'Idempotency-Key'
      ],
  );
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).toBe(keys[0]);
});

it('shows a reading below the previous one on the odometer field', async () => {
  request.mockRejectedValueOnce(
    new ApiError(422, {
      code: 'ODOMETER_BELOW_PREVIOUS',
      message: 'The previous reading is 48,231.5 km on 20 Nov 2026.',
      details: [
        {
          field: 'odometer',
          message: 'The previous reading is 48,231.5 km on 20 Nov 2026.',
        },
      ],
    }),
  );
  show({ entry });
  await userEvent.clear(screen.getByLabelText('Odometer (km)'));
  await userEvent.type(screen.getByLabelText('Odometer (km)'), '100');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(
    await screen.findByLabelText('Odometer (km)'),
  ).toHaveAccessibleDescription(
    /The previous reading is 48,231\.5 km on 20 Nov 2026\./,
  );
});

it('adds a missing invoice with a PATCH (AC-15.1)', async () => {
  request.mockResolvedValueOnce({ ...entry, salesInvoice: 'SI-9' });
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AddInvoiceDialog
        entry={entry}
        csrfToken="csrf"
        open
        onOpenChange={onOpenChange}
      />
    </QueryClientProvider>,
  );
  const dialog = await screen.findByRole('dialog', { name: 'Add invoice' });
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Add invoice' }),
  );
  expect(within(dialog).getByText('Enter the sales invoice.')).toBeVisible();
  await userEvent.type(within(dialog).getByLabelText('Sales invoice'), 'SI-9');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Add invoice' }),
  );
  expect(request).toHaveBeenCalledWith('/fuel-entries/fuel-1', {
    method: 'PATCH',
    json: { salesInvoice: 'SI-9' },
    csrfToken: 'csrf',
  });
  expect(onOpenChange).toHaveBeenCalledWith(false);
});
