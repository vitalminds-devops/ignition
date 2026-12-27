// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { chooseSelectOption, setupRadixDom } from '@/test/radix';
import type { Vehicle } from './api';
import { tabWithError, VehicleForm, vehiclePayload } from './vehicle-form';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const onSaved = vi.fn();

const ids = {
  company: '11111111-1111-4111-8111-111111111111',
  category: '22222222-2222-4222-8222-222222222222',
  oldCategory: '33333333-3333-4333-8333-333333333333',
  department: '44444444-4444-4444-8444-444444444444',
};
const lookups: Record<string, { id: string; name: string }[]> = {
  VEHICLE_COMPANY: [{ id: ids.company, name: 'Motorpool' }],
  VEHICLE_CATEGORY: [{ id: ids.category, name: 'Pickup' }],
  PARTNER: [],
  DEPARTMENT: [{ id: ids.department, name: 'Calapan' }],
};
const request = vi.fn();
const upload = vi.fn();
const list = vi.fn().mockImplementation((path: string) => {
  const type = new URL(path, 'http://x').searchParams.get('type') ?? '';
  const data = lookups[type] ?? [];
  return Promise.resolve({
    data,
    meta: { page: 1, pageSize: 100, totalItems: data.length, totalPages: 1 },
  });
});

const existing: Vehicle = {
  id: 'vehicle-1',
  ownership: 'COMPANY',
  plateNumber: 'NBC 1234',
  brand: 'Mitsubishi',
  model: 'L300',
  company: { id: ids.company, name: 'Motorpool' },
  category: { id: ids.oldCategory, name: 'Retired category' },
  partner: null,
  mvNumber: null,
  orNumber: null,
  hasTopLoad: false,
  owner: null,
  status: 'AVAILABLE',
  manualStatusReason: null,
  currentDriver: null,
  compliance: null,
  latestOdometer: null,
  createdAt: '2026-11-24T01:30:00.000Z',
  updatedAt: '2026-11-24T01:30:00.000Z',
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  request.mockReset();
  upload.mockReset();
  vi.useRealTimers();
});

function show(vehicle?: Vehicle): void {
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <VehicleForm
        vehicle={vehicle}
        csrfToken="csrf"
        onSaved={onSaved}
        onCancel={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

it('switches field sets by ownership', async () => {
  show();
  expect(
    await screen.findByRole('combobox', { name: 'Category' }),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText('First name')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('radio', { name: 'Personal' }));
  expect(screen.getByLabelText('First name')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: /^Department/ }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('combobox', { name: 'Category' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/MV number/)).not.toBeInTheDocument();
});

it('requires the fields of the chosen ownership', async () => {
  show();
  await userEvent.click(await screen.findByRole('radio', { name: 'Personal' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'Register vehicle' }),
  );
  expect(
    await screen.findByText("Enter the owner's first name."),
  ).toBeInTheDocument();
  expect(screen.getByText('Choose a department.')).toBeInTheDocument();
  expect(screen.queryByText('Choose a category.')).not.toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it.each(['COMPANY', 'PERSONAL'] as const)(
  'checks and trims text at the %s vehicle limits',
  async (ownership) => {
    const vehicle: Vehicle =
      ownership === 'COMPANY'
        ? existing
        : {
            ...existing,
            ownership,
            owner: {
              firstName: 'Ana',
              middleName: null,
              lastName: 'Reyes',
              department: { id: ids.department, name: 'Calapan' },
            },
          };
    show(vehicle);
    request.mockResolvedValueOnce(vehicle);
    const fields = [
      ['Plate number', 'plateNumber', 20],
      ['Brand', 'brand', 60],
      ['Model', 'model', 60],
      ...(ownership === 'COMPANY'
        ? ([
            ['MV number', 'mvNumber', 30],
            ['OR number', 'orNumber', 30],
          ] as const)
        : ([
            ['First name', 'ownerFirstName', 100],
            ['Middle name', 'ownerMiddleName', 100],
            ['Last name', 'ownerLastName', 100],
          ] as const)),
    ] as const;
    const save = () =>
      userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    for (const [label, , limit] of fields) {
      const input = screen.getByLabelText(new RegExp(`^${label}`));
      expect(input).toHaveAccessibleDescription(
        `Use ${limit} characters or fewer.`,
      );
      const exact = 'X'.repeat(limit);
      const invalid = `  ${exact}Y  `;
      fireEvent.change(input, { target: { value: invalid } });
      await save();
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveFocus();
      expect(input).toHaveValue(invalid);
      expect(request).not.toHaveBeenCalled();
      fireEvent.change(input, { target: { value: `  ${exact}  ` } });
    }
    await save();
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/vehicles/vehicle-1',
      expect.objectContaining({
        json: expect.objectContaining(
          Object.fromEntries(
            fields.map(([, key, limit]) => [key, 'X'.repeat(limit)]),
          ),
        ),
      }),
    );
  },
);

it('focuses each invalid initial period reference and submits both trimmed references', async () => {
  upload.mockResolvedValue({ id: 'b3285cd9-897b-4e76-a45e-eb0be9e9ea2d' });
  request.mockResolvedValueOnce(existing);
  show();
  fireEvent.change(screen.getByLabelText('Plate number'), {
    target: { value: 'NEW 999' },
  });
  fireEvent.change(screen.getByLabelText('Brand'), {
    target: { value: 'Toyota' },
  });
  fireEvent.change(screen.getByLabelText('Model'), {
    target: { value: 'Hilux' },
  });
  await userEvent.click(screen.getByRole('button', { name: /^Company/ }));
  await userEvent.click(
    await screen.findByRole('option', { name: 'Motorpool' }),
  );
  await chooseSelectOption('Category', 'Pickup');
  const tab = (name: string) =>
    userEvent.click(screen.getByRole('tab', { name }));
  const save = () =>
    userEvent.click(screen.getByRole('button', { name: 'Register vehicle' }));
  const exact = 'X'.repeat(50);
  for (const [name, label, files] of [
    ['Registration', 'Registration number', ['OR', 'CR']],
    ['Insurance', 'Policy number', ['Document']],
  ] as const) {
    await tab(name);
    await userEvent.click(
      screen.getByRole('switch', {
        name: `Add the first ${name.toLowerCase()}`,
      }),
    );
    const input = screen.getByLabelText(label);
    expect(input).toHaveAccessibleDescription('Use 50 characters or fewer.');
    for (const file of files) {
      await userEvent.upload(
        screen.getByLabelText(file, { exact: true }),
        new File(['%PDF'], `${file}.pdf`, { type: 'application/pdf' }),
      );
      await screen.findByText(`${file}.pdf`);
    }
    const invalid = `  ${exact}Y  `;
    fireEvent.change(input, { target: { value: invalid } });
    await tab('Vehicle');
    await save();
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveValue(invalid);
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: `  ${exact}  ` } });
  }
  await save();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/vehicles',
    expect.objectContaining({
      json: expect.objectContaining({
        initialPeriods: [
          expect.objectContaining({
            type: 'REGISTRATION',
            referenceNumber: exact,
          }),
          expect.objectContaining({
            type: 'INSURANCE',
            referenceNumber: exact,
          }),
        ],
      }),
    }),
  );
});

it('opens Insurance and focuses the start date for an Insurance-only API error', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));
  const documentId = 'b3285cd9-897b-4e76-a45e-eb0be9e9ea2d';
  const message = 'Use a date from year 0001 through 9999.';
  upload.mockResolvedValueOnce({ id: documentId });
  request.mockRejectedValueOnce(
    new ApiError(400, {
      code: 'VALIDATION_FAILED',
      message: 'Some fields are invalid.',
      details: [{ field: 'initialPeriods.0.startDate', message }],
    }),
  );
  show();
  await userEvent.type(screen.getByLabelText('Plate number'), 'NEW 999');
  await userEvent.type(screen.getByLabelText('Brand'), 'Toyota');
  await userEvent.type(screen.getByLabelText('Model'), 'Hilux');
  await userEvent.click(screen.getByRole('button', { name: /^Company/ }));
  await userEvent.click(
    await screen.findByRole('option', { name: 'Motorpool' }),
  );
  await chooseSelectOption('Category', 'Pickup');
  await userEvent.click(screen.getByRole('tab', { name: 'Insurance' }));
  await userEvent.click(
    screen.getByRole('switch', { name: 'Add the first insurance' }),
  );
  await userEvent.type(screen.getByLabelText('Policy number'), 'POL-999');
  await userEvent.upload(
    screen.getByLabelText('Document'),
    new File(['%PDF'], 'insurance.pdf', { type: 'application/pdf' }),
  );
  await screen.findByText('Uploaded');
  await userEvent.click(screen.getByRole('tab', { name: 'Vehicle' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'Register vehicle' }),
  );

  expect(request).toHaveBeenCalledWith(
    '/vehicles',
    expect.objectContaining({
      json: expect.objectContaining({
        initialPeriods: [
          expect.objectContaining({
            type: 'INSURANCE',
            startDate: '2026-12-20',
            documentFileId: documentId,
          }),
        ],
      }),
    }),
  );
  const start = await screen.findByRole('button', { name: 'Start date' });
  await waitFor(() => expect(start).toHaveFocus());
  expect(start).toHaveAccessibleDescription(expect.stringContaining(message));
  expect(screen.getByText('insurance.pdf')).toBeVisible();
});

it('registers a Company vehicle and shows a taken plate on its field', async () => {
  request.mockRejectedValueOnce(
    new ApiError(409, {
      code: 'CONFLICT',
      message: 'Plate number already registered to NBC 1234 (Mitsubishi L300)',
      details: [
        {
          field: 'plateNumber',
          message:
            'Plate number already registered to NBC 1234 (Mitsubishi L300)',
        },
      ],
    }),
  );
  show();
  await userEvent.type(
    await screen.findByLabelText('Plate number'),
    'nbc-1234',
  );
  await userEvent.type(screen.getByLabelText('Brand'), 'Toyota');
  await userEvent.type(screen.getByLabelText('Model'), 'Hilux');
  await userEvent.click(screen.getByRole('button', { name: /^Company/ }));
  await userEvent.click(
    await screen.findByRole('option', { name: 'Motorpool' }),
  );
  await chooseSelectOption('Category', 'Pickup');
  await userEvent.click(
    screen.getByRole('button', { name: 'Register vehicle' }),
  );
  expect(
    await screen.findByText(
      'Plate number already registered to NBC 1234 (Mitsubishi L300)',
    ),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Plate number')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(request).toHaveBeenCalledWith('/vehicles', {
    method: 'POST',
    csrfToken: 'csrf',
    json: {
      ownership: 'COMPANY',
      plateNumber: 'NBC-1234',
      brand: 'Toyota',
      model: 'Hilux',
      companyId: ids.company,
      categoryId: ids.category,
      partnerId: null,
      mvNumber: null,
      orNumber: null,
      hasTopLoad: false,
    },
  });
});

it('locks ownership on edit and sends only changed fields (TC-05.2)', async () => {
  request.mockResolvedValueOnce({ ...existing, model: 'L300 FB' });
  show(existing);
  expect(await screen.findByRole('radio', { name: 'Company' })).toBeDisabled();
  expect(screen.getByRole('radio', { name: 'Personal' })).toBeDisabled();
  expect(screen.getByRole('combobox', { name: 'Category' })).toHaveTextContent(
    'Retired category',
  );
  await userEvent.clear(screen.getByLabelText('Model'));
  await userEvent.type(screen.getByLabelText('Model'), 'L300 FB');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledWith('/vehicles/vehicle-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { model: 'L300 FB' },
  });
  expect(onSaved).toHaveBeenCalledWith(
    expect.objectContaining({ model: 'L300 FB' }),
  );
});

it('saves an unrelated edit to an imported plate and validates a replacement', async () => {
  const imported = { ...existing, plateNumber: '---' };
  request.mockResolvedValueOnce({ ...imported, model: 'L300 FB' });
  show(imported);
  const model = await screen.findByLabelText('Model');
  await userEvent.clear(model);
  await userEvent.type(model, 'L300 FB');
  const save = screen.getByRole('button', { name: 'Save changes' });
  await userEvent.click(save);
  expect(request).toHaveBeenCalledExactlyOnceWith('/vehicles/vehicle-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { model: 'L300 FB' },
  });
  const plate = screen.getByLabelText('Plate number');
  await userEvent.clear(plate);
  await userEvent.type(plate, '...');
  await userEvent.click(save);
  expect(plate).toHaveAttribute('aria-invalid', 'true');
  expect(request).toHaveBeenCalledTimes(1);
  await userEvent.clear(plate);
  await userEvent.type(plate, 'ABC 123');
  request.mockResolvedValueOnce({
    ...imported,
    plateNumber: 'ABC 123',
    model: 'L300 FB',
  });
  await userEvent.click(save);
  expect(request).toHaveBeenLastCalledWith(
    '/vehicles/vehicle-1',
    expect.objectContaining({
      json: expect.objectContaining({ plateNumber: 'ABC 123' }),
    }),
  );
});

it('never sends ownership or the other ownership fields on edit', () => {
  const values = {
    ownership: 'PERSONAL' as const,
    plateNumber: 'ABC 1',
    brand: 'B',
    model: 'M',
    companyId: ids.company,
    categoryId: '',
    partnerId: '',
    mvNumber: '',
    orNumber: '',
    hasTopLoad: false,
    ownerFirstName: 'A',
    ownerMiddleName: '',
    ownerLastName: 'B',
    ownerDepartmentId: ids.department,
    firstPeriods: {
      REGISTRATION: {
        include: false,
        referenceNumber: '',
        startDate: '',
        endDate: '',
        documentFileId: '',
        crDocumentFileId: '',
      },
      INSURANCE: {
        include: false,
        referenceNumber: '',
        startDate: '',
        endDate: '',
        documentFileId: '',
        crDocumentFileId: '',
      },
      TOP_LOAD: {
        include: false,
        referenceNumber: '',
        startDate: '',
        endDate: '',
        documentFileId: '',
        crDocumentFileId: '',
      },
    },
  };
  expect(
    vehiclePayload(values, {
      ownership: true,
      companyId: true,
      ownerMiddleName: true,
    }),
  ).toEqual({ ownerMiddleName: null });
});

it('sends included first periods with a new Company vehicle (AC-04.4)', () => {
  const draft = (include: boolean) => ({
    include,
    referenceNumber: 'REG-1',
    startDate: '2026-06-01',
    endDate: '2027-05-31',
    documentFileId: 'doc-1',
    crDocumentFileId: 'doc-2',
  });
  const values = {
    ownership: 'COMPANY' as const,
    plateNumber: 'ABC 1',
    brand: 'B',
    model: 'M',
    companyId: ids.company,
    categoryId: ids.category,
    partnerId: '',
    mvNumber: '',
    orNumber: '',
    hasTopLoad: false,
    ownerFirstName: '',
    ownerMiddleName: '',
    ownerLastName: '',
    ownerDepartmentId: '',
    // A top load draft left over from switching Has top load off isn't sent (BR-40).
    firstPeriods: {
      REGISTRATION: draft(true),
      INSURANCE: draft(false),
      TOP_LOAD: draft(true),
    },
  };
  expect(vehiclePayload(values)).toMatchObject({
    initialPeriods: [
      {
        type: 'REGISTRATION',
        referenceNumber: 'REG-1',
        startDate: '2026-06-01',
        endDate: '2027-05-31',
        documentFileId: 'doc-1',
        crDocumentFileId: 'doc-2',
      },
    ],
  });
  const insuranceOnly = vehiclePayload({
    ...values,
    firstPeriods: {
      REGISTRATION: draft(false),
      INSURANCE: draft(true),
      TOP_LOAD: draft(false),
    },
  });
  expect(insuranceOnly.initialPeriods).toEqual([
    {
      type: 'INSURANCE',
      referenceNumber: 'REG-1',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
      documentFileId: 'doc-1',
    },
  ]);
  expect(vehiclePayload(values, { model: true })).not.toHaveProperty(
    'initialPeriods',
  );
  const topLoad = vehiclePayload({
    ...values,
    hasTopLoad: true,
    firstPeriods: {
      REGISTRATION: draft(false),
      INSURANCE: draft(false),
      TOP_LOAD: draft(true),
    },
  });
  expect(topLoad.initialPeriods).toEqual([
    {
      type: 'TOP_LOAD',
      referenceNumber: 'REG-1',
      startDate: '2026-06-01',
      endDate: '2027-05-31',
      documentFileId: 'doc-1',
    },
  ]);
});

it('offers a first top load only with Has top load on (US-46)', async () => {
  show();
  await screen.findByRole('tab', { name: 'Registration' });
  expect(
    screen.queryByRole('tab', { name: 'Top load' }),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('switch', { name: 'Has top load' }));
  await userEvent.click(screen.getByRole('tab', { name: 'Top load' }));
  await userEvent.click(
    screen.getByRole('switch', { name: /Add the first top load/ }),
  );
  expect(screen.getByLabelText('Reference number')).toBeInTheDocument();
  expect(screen.getByLabelText('Document')).toBeInTheDocument();
  expect(screen.queryByLabelText('CR')).not.toBeInTheDocument();
});

it('offers Has top load only for a Company vehicle (BR-40)', async () => {
  show();
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Has top load' }),
  );
  await userEvent.click(screen.getByRole('radio', { name: 'Personal' }));
  expect(
    screen.queryByRole('switch', { name: 'Has top load' }),
  ).not.toBeInTheDocument();
});

it('puts first periods on tabs only when creating a Company vehicle', async () => {
  show();
  await userEvent.click(
    await screen.findByRole('tab', { name: 'Registration' }),
  );
  await userEvent.click(
    screen.getByRole('switch', { name: /Add the first registration/ }),
  );
  expect(screen.getByLabelText('Registration number')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'Vehicle' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Personal' }));
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  expect(screen.queryByText('First registration')).not.toBeInTheDocument();
  cleanup();
  show(existing);
  await screen.findByRole('radio', { name: 'Company' });
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
});

it('asks for the OR and the CR on the first registration (AC-09.5)', async () => {
  show();
  await userEvent.click(
    await screen.findByRole('tab', { name: 'Registration' }),
  );
  await userEvent.click(
    screen.getByRole('switch', { name: /Add the first registration/ }),
  );
  expect(screen.getByLabelText('OR')).toBeInTheDocument();
  expect(screen.getByLabelText('CR')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'Insurance' }));
  await userEvent.click(
    screen.getByRole('switch', { name: /Add the first insurance/ }),
  );
  expect(screen.getByLabelText('Document')).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole('button', { name: 'Register vehicle' }),
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Registration' }));
  expect(await screen.findByText('Attach the OR.')).toBeInTheDocument();
  expect(screen.getByText('Attach the CR.')).toBeInTheDocument();
});

it('opens the tab with the first invalid field on submit', async () => {
  show();
  await userEvent.click(await screen.findByRole('tab', { name: 'Insurance' }));
  await userEvent.click(
    screen.getByRole('switch', { name: /Add the first insurance/ }),
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Register vehicle' }),
  );
  expect(screen.getByRole('tab', { name: 'Vehicle' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(tabWithError({ firstPeriods: { INSURANCE: {} } })).toBe('INSURANCE');
  expect(
    tabWithError({ firstPeriods: { REGISTRATION: {}, INSURANCE: {} } }),
  ).toBe('REGISTRATION');
});
