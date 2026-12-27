// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { filterPastSelectedOption, setupRadixDom } from '@/test/radix';
import type { JobOrder } from './api';
import { JobOrderForm, jobOrderPayload, formDefaults } from './job-order-form';

setupRadixDom();

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const money = (amount: string) => ({ amount, currency: 'PHP' as const });
const part = {
  id: 'part-1',
  code: 'OIL-01',
  name: 'Engine oil 15W-40',
  unit: 'LITER',
  lastUnitPrice: money('450.50'),
  isActive: true,
};
const order: JobOrder = {
  id: 'jo-1',
  number: 'JO-2026-0001',
  status: 'APPROVED',
  serviceType: 'MAINTENANCE',
  vehicle: {
    id: 'vehicle-1',
    plateNumber: 'NBC 1234',
    brand: 'Mitsubishi',
    model: 'L300',
  },
  mechanic: null,
  dateRequested: '2026-11-20',
  complaint: 'Change oil',
  totalCost: money('0.00'),
  submittedAt: null,
  createdAt: '2026-11-20T01:00:00.000Z',
  driver: null,
  sourceChecklistId: null,
  dateStarted: null,
  dateCompleted: null,
  odometer: null,
  diagnosis: null,
  workDescription: null,
  materials: [],
  materialsCost: money('0.00'),
  otherCost: money('0.00'),
  remarks: null,
  returnNote: null,
  holdReason: null,
  cancelReason: null,
  createdBy: { id: 'user-1', name: 'Ana Reyes' },
  submittedBy: null,
  approvedBy: null,
  approvedAt: null,
  completedBy: null,
  completedAt: null,
  receiptCount: 0,
  allowedActions: ['update'],
  updatedAt: '2026-11-20T01:00:00.000Z',
};
const request = vi.fn();
const list = vi.fn().mockImplementation((path: string) => {
  const data = path.startsWith('/spare-parts') ? [part] : [];
  return Promise.resolve({
    data,
    meta: { page: 1, pageSize: 100, totalItems: data.length, totalPages: 1 },
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  request.mockReset();
  vi.useRealTimers();
});

function show(
  props: {
    order?: JobOrder;
    prefill?: Parameters<typeof JobOrderForm>[0]['prefill'];
  } = {},
  listApi = list,
): void {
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
      <JobOrderForm {...props} csrfToken="csrf" />
    </QueryClientProvider>,
  );
}

it('submits a page-two vehicle and its assigned driver even when the driver is outside the picker results', async () => {
  const assigned = { id: 'driver-2', name: 'Juan D. Cruz' };
  const loadedVehicle = { ...order.vehicle, currentDriver: assigned };
  const paginated = vi.fn().mockImplementation((path: string) => {
    const url = new URL(path, 'http://x');
    if (url.pathname !== '/vehicles') return list(path);
    return Promise.resolve({
      data: url.searchParams.get('page') === '2' ? [loadedVehicle] : [],
      meta: { totalPages: 2 },
    });
  });
  request.mockResolvedValueOnce(order);
  show({}, paginated);
  await userEvent.click(
    await screen.findByRole('button', { name: /^Vehicle/ }),
  );
  await userEvent.click(
    await screen.findByRole('option', { name: /NBC 1234/ }),
  );
  expect(screen.getByRole('button', { name: /^Driver/ })).toHaveTextContent(
    assigned.name,
  );
  await userEvent.type(screen.getByLabelText('Complaint'), 'Change oil');
  await userEvent.click(
    screen.getByRole('button', { name: /Create job order/ }),
  );
  expect(request).toHaveBeenCalledWith(
    '/job-orders',
    expect.objectContaining({
      json: expect.objectContaining({
        vehicleId: loadedVehicle.id,
        driverId: assigned.id,
      }),
    }),
  );
});

it('keeps both existing job-order selections when their records are outside the picker options', async () => {
  const existing = {
    ...order,
    status: 'DRAFT' as const,
    driver: { id: 'driver-2', name: 'Juan D. Cruz' },
  };
  request.mockResolvedValueOnce(existing);
  show({ order: existing });
  await filterPastSelectedOption(
    await screen.findByRole('button', { name: /^Vehicle/ }),
    'NBC 1234',
  );
  await filterPastSelectedOption(
    await screen.findByRole('button', { name: /^Driver/ }),
    'Juan D. Cruz',
  );
  await userEvent.type(
    screen.getByLabelText(/^Remarks/),
    'Keep the linked records',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/job-orders/jo-1',
    expect.objectContaining({
      json: { remarks: 'Keep the linked records' },
    }),
  );
});

it('keeps a manually selected driver when the vehicle changes', async () => {
  const alternate = {
    ...order.vehicle,
    id: 'vehicle-2',
    plateNumber: 'XYZ 5678',
    currentDriver: { id: 'auto-driver', name: 'Alternate assigned driver' },
  };
  const manual = {
    id: 'manual-driver',
    firstName: 'Juan',
    middleName: null,
    lastName: 'Cruz',
  };
  const lookup = vi.fn().mockImplementation((path: string) => {
    const second = new URL(path, 'http://x').searchParams.get('page') === '2';
    if (path.startsWith('/vehicles'))
      return Promise.resolve({
        data: second ? [alternate] : [order.vehicle],
        meta: { totalPages: 2 },
      });
    if (path.startsWith('/drivers'))
      return Promise.resolve({
        data: second ? [manual] : [],
        meta: { totalPages: 2 },
      });
    return list(path);
  });
  request.mockResolvedValueOnce(order);
  show({ order: { ...order, status: 'DRAFT' } }, lookup);
  await userEvent.click(await screen.findByRole('button', { name: /^Driver/ }));
  await userEvent.click(
    await screen.findByRole('option', { name: 'Juan Cruz' }),
  );
  await filterPastSelectedOption(
    screen.getByRole('button', { name: /^Driver/ }),
    'Juan Cruz',
  );
  await userEvent.click(screen.getByRole('button', { name: /^Vehicle/ }));
  await userEvent.click(
    await screen.findByRole('option', { name: /XYZ 5678/ }),
  );
  await filterPastSelectedOption(
    screen.getByRole('button', { name: /^Vehicle/ }),
    'XYZ 5678 · Mitsubishi L300',
  );
  expect(screen.getByRole('button', { name: /^Driver/ })).toHaveTextContent(
    'Juan Cruz',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledWith(
    '/job-orders/jo-1',
    expect.objectContaining({
      method: 'PATCH',
      json: expect.objectContaining({
        vehicleId: alternate.id,
        driverId: manual.id,
      }),
    }),
  );
});

it('fills a line from the picked part and totals the materials live', async () => {
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Add material' }));
  const line = screen.getByRole('group', { name: 'Material line 1' });
  const picker = within(line).getByRole('button', { name: /^Spare part/ });
  await vi.waitFor(() => expect(picker).toBeEnabled());
  await userEvent.click(picker);
  await userEvent.click(
    await screen.findByRole('option', { name: 'OIL-01 · Engine oil 15W-40' }),
  );
  expect(within(line).getByLabelText('Material')).toHaveValue(
    'Engine oil 15W-40',
  );
  expect(within(line).getByLabelText('Unit')).toHaveValue('Liter');
  expect(within(line).getByLabelText('Unit price (PHP)')).toHaveValue('450.50');
  await userEvent.type(within(line).getByLabelText('Quantity'), '0.33');
  expect(within(line).getByLabelText('Line 1 total')).toHaveTextContent(
    '₱148.67',
  );
  await userEvent.type(screen.getByLabelText(/^Other cost/), '100');
  const totals = screen.getByLabelText('Totals');
  expect(totals).toHaveTextContent('₱148.67');
  expect(totals).toHaveTextContent('₱248.67');
});

it('keeps the order and material drafts while checking every text limit', async () => {
  show({ order: { ...order, status: 'DRAFT' } });
  request.mockResolvedValueOnce(order);
  await userEvent.click(screen.getByRole('button', { name: 'Add material' }));
  const line = within(screen.getByRole('group', { name: 'Material line 1' }));
  fireEvent.change(line.getByLabelText('Quantity'), { target: { value: '1' } });
  fireEvent.change(line.getByLabelText('Unit price (PHP)'), {
    target: { value: '2' },
  });
  const save = () =>
    userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const fields = [
    [screen.getByLabelText('Complaint'), 'complaint', 5000],
    [screen.getByLabelText(/^Diagnosis/), 'diagnosis', 5000],
    [screen.getByLabelText(/^Work description/), 'workDescription', 5000],
    [
      screen.getByPlaceholderText('Anything the approver should know'),
      'remarks',
      5000,
    ],
    [line.getByLabelText('Material'), 'description', 200],
    [line.getByLabelText('Unit'), 'unit', 20],
    [line.getByLabelText(/^Remarks/), 'remarks', 500],
  ] as const;
  const exact = (limit: number) => 'X'.repeat(limit);
  for (const [input, , limit] of fields) {
    expect(input).toHaveAccessibleDescription(
      `Use ${limit.toLocaleString('en-US')} characters or fewer.`,
    );
    fireEvent.change(input, { target: { value: `  ${exact(limit)}  ` } });
  }
  for (const [input, , limit] of fields) {
    const invalid = `  ${exact(limit)}Y  `;
    fireEvent.change(input, { target: { value: invalid } });
    await save();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveFocus();
    expect(input).toHaveValue(invalid);
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: `  ${exact(limit)}  ` } });
  }
  await save();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/job-orders/jo-1',
    expect.objectContaining({
      json: {
        ...Object.fromEntries(
          fields.slice(0, 4).map(([, key, limit]) => [key, exact(limit)]),
        ),
        materials: [
          expect.objectContaining(
            Object.fromEntries(
              fields.slice(4).map(([, key, limit]) => [key, exact(limit)]),
            ),
          ),
        ],
      },
    }),
  );
});

it.each(['falls', 'rises'] as const)(
  'uses the server total when the linked price %s after the preview',
  async (change) => {
    const unitPrice = change === 'falls' ? '5000000000000000.00' : '3.45';
    const linked = { ...part, lastUnitPrice: money(unitPrice) };
    const options = vi.fn((path: string) =>
      path.startsWith('/spare-parts')
        ? Promise.resolve({ data: [linked], meta: { totalPages: 1 } })
        : list(path),
    );
    const API_MESSAGE = 'Material line 1 exceeds the supported total.';
    if (change === 'falls') {
      request.mockResolvedValueOnce({ ...order, totalCost: money('6.90') });
    } else {
      request.mockRejectedValueOnce(
        new ApiError(400, {
          code: 'VALIDATION_FAILED',
          message: 'Invalid materials.',
          details: [{ field: 'materials', message: API_MESSAGE }],
        }),
      );
    }
    show({ order: { ...order, status: 'DRAFT' } }, options);
    await userEvent.click(screen.getByRole('button', { name: 'Add material' }));
    const line = screen.getByRole('group', { name: 'Material line 1' });
    const picker = within(line).getByRole('button', { name: /^Spare part/ });
    await vi.waitFor(() => expect(picker).toBeEnabled());
    await userEvent.click(picker);
    await userEvent.click(
      await screen.findByRole('option', { name: /Engine oil/ }),
    );
    const quantity = within(line).getByLabelText('Quantity');
    await userEvent.clear(quantity);
    await userEvent.type(quantity, '2');
    const advisory = /current part price is checked when you save/i;
    if (change === 'falls') expect(screen.getByText(advisory)).toBeVisible();
    else expect(screen.queryByText(advisory)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/job-orders/jo-1',
      expect.objectContaining({
        method: 'PATCH',
        json: {
          materials: [
            expect.objectContaining({
              sparePartId: linked.id,
              quantity: '2',
              unitPrice,
            }),
          ],
        },
      }),
    );
    if (change === 'falls') {
      expect(push).toHaveBeenCalledWith('/job-orders/jo-1');
    } else {
      expect(screen.getByLabelText('Materials and cost')).toHaveFocus();
      expect(screen.getByText(API_MESSAGE)).toBeVisible();
      expect(quantity).toHaveValue('2');
      expect(quantity).toBeEnabled();
      expect(push).not.toHaveBeenCalled();
    }
  },
);

it('confirms APPROVAL_WILL_RESET and resends only the change', async () => {
  request
    .mockRejectedValueOnce(
      new ApiError(422, {
        code: 'CONFIRMATION_REQUIRED',
        message: 'Please confirm.',
        details: [
          {
            code: 'APPROVAL_WILL_RESET',
            field: 'status',
            message: 'Saving sends this job order back for approval.',
          },
        ],
      }),
    )
    .mockResolvedValueOnce({ ...order, status: 'DRAFT' });
  show({ order });
  await userEvent.clear(screen.getByLabelText(/^Other cost/));
  await userEvent.type(screen.getByLabelText(/^Other cost/), '500');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent(
    'Saving sends this job order back for approval.',
  );
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Confirm and save' }),
  );
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/job-orders/jo-1'));
  expect(request).toHaveBeenLastCalledWith('/job-orders/jo-1', {
    method: 'PATCH',
    json: { otherCost: '500', confirmWarnings: ['APPROVAL_WILL_RESET'] },
    csrfToken: 'csrf',
  });
});

it('changes a legacy order without resaving its dates, then validates a correction', async () => {
  vi.setSystemTime(new Date('2026-12-21T01:00:00.000Z'));
  const legacy = {
    ...order,
    status: 'DRAFT' as const,
    dateStarted: '2026-12-24',
    dateCompleted: '2026-12-20',
  };
  const saved = { ...legacy, remarks: 'Saved independently' };
  request.mockResolvedValueOnce(saved);
  show({ order: legacy });
  const save = () =>
    userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await userEvent.type(screen.getByLabelText(/^Remarks/), saved.remarks);
  await save();
  expect(request).toHaveBeenCalledExactlyOnceWith('/job-orders/jo-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { remarks: saved.remarks },
  });

  cleanup();
  request
    .mockClear()
    .mockResolvedValueOnce({ ...saved, dateStarted: '2026-12-19' });
  show({ order: saved });
  const start = screen.getByRole('button', { name: 'Date started (optional)' });
  const chooseDay = async (name: RegExp) => {
    await userEvent.click(start);
    await userEvent.click(screen.getByRole('button', { name }));
  };
  await chooseDay(/December 25th, 2026/);
  await save();
  expect(screen.getByText(/Choose today or an earlier date/)).toBeVisible();
  expect(start).toHaveFocus();
  expect(request).not.toHaveBeenCalled();

  await chooseDay(/December 21st, 2026/);
  await save();
  expect(
    screen.getByText(/Choose a start date on or before the completion date/),
  ).toBeVisible();
  expect(start).toHaveFocus();
  expect(screen.getByLabelText(/^Remarks/)).toHaveValue(saved.remarks);
  expect(request).not.toHaveBeenCalled();

  await chooseDay(/December 19th, 2026/);
  await save();
  expect(request).toHaveBeenCalledExactlyOnceWith('/job-orders/jo-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { dateStarted: '2026-12-19' },
  });
});

it('sends every line in full and empty optional fields as null', () => {
  const values = {
    ...formDefaults(order),
    materials: [
      {
        sparePartId: '',
        description: 'Rag',
        quantity: '2',
        unit: 'Pieces',
        unitPrice: '10',
        remarks: '',
      },
    ],
  };
  expect(jobOrderPayload(values, { materials: true })).toEqual({
    materials: [
      {
        description: 'Rag',
        quantity: '2',
        unit: 'Pieces',
        unitPrice: '10',
        sparePartId: null,
        remarks: null,
      },
    ],
  });
  expect(jobOrderPayload({ ...values, otherCost: '' })).toMatchObject({
    driverId: null,
    otherCost: '0',
  });
  expect(jobOrderPayload(values)).not.toHaveProperty('dateStarted');
});

const line = (description: string, lineNo: number) => ({
  lineNo,
  id: 'line-' + description,
  sparePart: null,
  description,
  quantity: '1',
  unit: 'Pieces',
  unitPrice: money('10.00'),
  lineTotal: money('10.00'),
  remarks: null,
});

// jsdom has no layout; give each material line a 100 px tall row so the
// keyboard sensor can find its neighbors.
function layOutMaterialLines(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const row = this.closest('li');
      const index = row?.parentElement
        ? Array.from(row.parentElement.children).indexOf(row)
        : 0;
      const top = index * 100;
      return DOMRect.fromRect({ x: 0, y: top, width: 800, height: 100 });
    },
  );
}

it('moves a line with the keyboard and saves the new order', async () => {
  layOutMaterialLines();
  request.mockResolvedValueOnce(order);
  show({
    order: { ...order, materials: [line('Rag', 1), line('Grease', 2)] },
  });
  const handle = screen.getByRole('button', { name: 'Reorder line 1' });
  handle.focus();
  await userEvent.keyboard(' ');
  await userEvent.keyboard('{ArrowDown}');
  await userEvent.keyboard(' ');
  await vi.waitFor(() =>
    expect(
      within(
        screen.getByRole('group', { name: 'Material line 1' }),
      ).getByLabelText('Material'),
    ).toHaveValue('Grease'),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
  const [, { json }] = request.mock.calls[0] as [
    string,
    { json: { materials: { description: string }[] } },
  ];
  expect(json.materials.map(({ description }) => description)).toEqual([
    'Grease',
    'Rag',
  ]);
  vi.restoreAllMocks();
});

it('starts from a flagged checklist and links back to it (TC-29.2)', async () => {
  request.mockResolvedValueOnce({ ...order, id: 'jo-2', status: 'DRAFT' });
  show({
    prefill: {
      vehicleId: 'vehicle-1',
      driverId: 'driver-1',
      odometer: '48302.0',
      complaint: 'From trip checklist 24 Nov 2026: Brakes: Bad',
      sourceChecklistId: 'trip-1',
    },
  });
  expect(
    screen.getByRole('link', { name: 'Linked to trip checklist' }),
  ).toHaveAttribute('href', '/checklists/trip-1');
  expect(screen.getByLabelText(/^Complaint/)).toHaveValue(
    'From trip checklist 24 Nov 2026: Brakes: Bad',
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Create job order' }),
  );
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/job-orders/jo-2'));
  expect(request).toHaveBeenCalledWith('/job-orders', {
    method: 'POST',
    csrfToken: 'csrf',
    json: expect.objectContaining({
      serviceType: 'REPAIR',
      vehicleId: 'vehicle-1',
      driverId: 'driver-1',
      odometer: '48302.0',
      complaint: 'From trip checklist 24 Nov 2026: Brakes: Bad',
      sourceChecklistId: 'trip-1',
    }) as unknown,
    headers: { 'Idempotency-Key': expect.any(String) as string },
  });
});

it('sends the same key when a create is retried after a lost reply (AC-17.7)', async () => {
  request
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ ...order, id: 'jo-2' });
  show({
    prefill: {
      vehicleId: 'vehicle-1',
      complaint: 'Brakes squeal',
    },
  });
  const save = screen.getByRole('button', { name: 'Create job order' });
  await userEvent.click(save);
  await vi.waitFor(() => expect(save).toBeEnabled());
  await userEvent.click(save);
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/job-orders/jo-2'));

  const keys = (
    request.mock.calls as [string, { headers: Record<string, string> }][]
  ).map(([, options]) => options.headers['Idempotency-Key']);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

it('sends an entered JO number as numberSeq and omits a blank one', () => {
  const values = formDefaults();
  expect(jobOrderPayload({ ...values, numberSeq: '0137' })).toMatchObject({
    numberSeq: 137,
  });
  expect(jobOrderPayload(values)).not.toHaveProperty('numberSeq');
});

it('shows a duplicate JO number on the field', async () => {
  const message = 'This JO number is already in use.';
  request.mockRejectedValueOnce(
    new ApiError(409, {
      code: 'CONFLICT',
      message,
      details: [{ field: 'numberSeq', message }],
    }),
  );
  show({ prefill: { vehicleId: 'vehicle-1' } });
  const input = screen.getByLabelText(/^JO number/);
  expect(screen.getByText(/^JO-\d{4}-$/)).toBeInTheDocument();
  await userEvent.type(input, '0137');
  await userEvent.type(screen.getByLabelText('Complaint'), 'Paper JO');
  await userEvent.click(
    screen.getByRole('button', { name: 'Create job order' }),
  );
  await vi.waitFor(() => expect(input).toHaveAccessibleDescription(message));
  expect(request).toHaveBeenCalledWith(
    '/job-orders',
    expect.objectContaining({
      json: expect.objectContaining({ numberSeq: 137 }) as unknown,
    }),
  );
});

it('hides the JO number field when editing', () => {
  show({ order });
  expect(screen.queryByLabelText(/^JO number/)).not.toBeInTheDocument();
});

it('asks before a changed job order is left, even after a failed save, not after a save (TC-UI-12)', async () => {
  const canReload = () =>
    fireEvent(window, new Event('beforeunload', { cancelable: true }));
  request
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ ...order, id: 'jo-2' });
  show({ prefill: { vehicleId: 'vehicle-1', complaint: 'Brakes squeal' } });
  const cancel = screen.getByRole('button', { name: 'Cancel' });
  await userEvent.click(cancel);
  expect(push).toHaveBeenCalledWith('/job-orders');
  push.mockClear();

  await userEvent.type(screen.getByLabelText(/^Complaint/), ' on stops');
  const save = screen.getByRole('button', { name: 'Create job order' });
  await userEvent.click(save);
  await vi.waitFor(() => expect(save).toBeEnabled());
  expect(canReload()).toBe(false);
  await userEvent.click(cancel);
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(push).not.toHaveBeenCalled();

  await userEvent.click(save);
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/job-orders/jo-2'));
  expect(canReload()).toBe(true);
});
