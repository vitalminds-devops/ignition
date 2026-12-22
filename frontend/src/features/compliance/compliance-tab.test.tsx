// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import type { ApiPage } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { complianceKeys } from './api';
import type { CompliancePeriod } from './api';
import { ComplianceTab } from './compliance-tab';

vi.mock('@/lib/env', () => ({
  getPublicEnv: () => ({ NEXT_PUBLIC_API_URL: '/api/v1' }),
}));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

setupRadixDom();

afterEach(cleanup);

function topLoadPeriod(): CompliancePeriod {
  return {
    id: 'top-load',
    vehicleId: 'vehicle',
    type: 'TOP_LOAD',
    referenceNumber: 'TL-01',
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    status: 'ACTIVE',
    coverage: 'ACTIVE',
    document: {
      id: 'top-load-document',
      originalName: 'top-load.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 100,
    },
    crDocument: null,
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
  };
}

function showTopLoad(hasTopLoad: boolean): void {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(complianceKeys.periods('vehicle'), {
    pages: [{ data: [topLoadPeriod()], meta: { totalPages: 1 } }],
    pageParams: [1],
  });
  render(
    <QueryClientProvider client={client}>
      <ComplianceTab
        vehicleId="vehicle"
        csrfToken="csrf"
        isDisposed={false}
        hasTopLoad={hasTopLoad}
        permissions={{ canCreate: true, canUpdate: true, canVoid: true }}
      />
    </QueryClientProvider>,
  );
}

test('a vehicle with a top load gets a Top load section with one document (TC-46.1)', () => {
  showTopLoad(true);
  const topLoad = within(screen.getByRole('region', { name: 'Top load' }));
  expect(
    topLoad.getByRole('button', { name: 'Add top load period' }),
  ).toBeInTheDocument();
  expect(
    topLoad.getByRole('link', { name: 'Download document' }),
  ).toHaveAttribute('href', '/api/v1/files/top-load-document');
  expect(topLoad.queryByText(/CR/)).not.toBeInTheDocument();
  expect(topLoad.queryByText(/Not applicable/)).not.toBeInTheDocument();
});

test('without a top load the section is Not applicable but keeps its periods editable (TC-46.2, TC-46.3)', () => {
  showTopLoad(false);
  const topLoad = within(screen.getByRole('region', { name: 'Top load' }));
  expect(
    topLoad.getByText('Not applicable: this vehicle has no top load.'),
  ).toBeInTheDocument();
  expect(
    topLoad.queryByRole('button', { name: 'Add top load period' }),
  ).not.toBeInTheDocument();
  expect(topLoad.getByText('TL-01')).toBeInTheDocument();
  expect(topLoad.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  expect(topLoad.getByRole('button', { name: 'Void' })).toBeInTheDocument();
});

test('a voided insurance period keeps separate image preview and download actions', async () => {
  const period: CompliancePeriod = {
    id: 'period',
    vehicleId: 'vehicle',
    type: 'INSURANCE',
    referenceNumber: 'INS-01',
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    status: 'VOIDED',
    coverage: null,
    document: {
      id: 'document',
      originalName: 'policy.png',
      mimeType: 'image/png',
      sizeBytes: 100,
    },
    crDocument: null,
    voidReason: 'Replaced',
    voidedAt: '2026-06-01',
    voidedBy: null,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(complianceKeys.periods('vehicle'), {
    pages: [{ data: [period], meta: { totalPages: 1 } }],
    pageParams: [1],
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <ComplianceTab
        vehicleId="vehicle"
        csrfToken="csrf"
        isDisposed={false}
        hasTopLoad={false}
        permissions={{ canCreate: false, canUpdate: false, canVoid: false }}
      />
    </QueryClientProvider>,
  );

  const insurance = within(screen.getByRole('region', { name: 'Insurance' }));
  expect(
    insurance.getByRole('link', { name: 'Download policy' }),
  ).toHaveAttribute('href', '/api/v1/files/document');
  await user.click(insurance.getByRole('button', { name: 'View policy' }));
  const dialog = within(screen.getByRole('dialog', { name: 'policy.png' }));
  expect(dialog.getByRole('img', { name: 'policy.png' })).toHaveAttribute(
    'src',
    '/api/v1/files/document/preview',
  );
});

const file = (id: string) => ({
  id,
  originalName: id + '.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 100,
});

test('reopens the historical day from the period history and preserves it when saving', async () => {
  const period: CompliancePeriod = {
    id: 'historical-policy',
    vehicleId: 'vehicle',
    type: 'INSURANCE',
    referenceNumber: 'OLD',
    startDate: '1800-05-17',
    endDate: '1801-05-16',
    status: 'ACTIVE',
    coverage: 'EXPIRED',
    document: file('original-photo'),
    crDocument: null,
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(complianceKeys.periods('vehicle'), {
    pages: [{ data: [period], meta: { totalPages: 1 } }],
    pageParams: [1],
  });
  const request = vi
    .fn()
    .mockResolvedValue({ ...period, referenceNumber: 'OLD-1' });
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={client}>
      <ComplianceTab
        vehicleId="vehicle"
        csrfToken="csrf"
        isDisposed={false}
        hasTopLoad={false}
        permissions={{ canCreate: false, canUpdate: true, canVoid: false }}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByText(/17 May 1800/)).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
  const editor = within(
    screen.getByRole('dialog', { name: 'Edit insurance period' }),
  );
  expect(editor.getByRole('button', { name: 'Start date' })).toHaveTextContent(
    '17 May 1800',
  );
  await userEvent.type(editor.getByLabelText('Policy number'), '-1');
  await userEvent.click(editor.getByRole('button', { name: 'Save period' }));
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/compliance-periods/historical-policy',
    expect.objectContaining({
      json: { referenceNumber: 'OLD-1' },
    }),
  );
  expect(screen.getByText(/17 May 1800/)).toBeVisible();
});

test('loads older history and initializes renewal from the filtered latest period just once', async () => {
  const active: CompliancePeriod = {
    id: 'insurance-active',
    vehicleId: 'vehicle',
    type: 'INSURANCE',
    referenceNumber: 'OLDER-POLICY',
    startDate: '2024-05-15',
    endDate: '2025-05-14',
    status: 'ACTIVE',
    coverage: 'EXPIRED',
    document: file('insurance'),
    crDocument: null,
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
  };
  const first = Array.from({ length: 100 }, (_, index): CompliancePeriod => ({
    ...active,
    id: 'voided-' + index,
    referenceNumber: 'VOIDED-' + index,
    status: 'VOIDED',
    coverage: null,
  }));
  const latest = Promise.withResolvers<ApiPage<CompliancePeriod>>();
  const page = (
    data: CompliancePeriod[],
    number: number,
    totalPages: number,
  ) => ({
    data,
    meta: { page: number, pageSize: 100, totalItems: 101, totalPages },
  });
  const list = vi.fn().mockImplementation((path: string) => {
    const query = new URL(path, 'http://x').searchParams;
    if (query.get('status') === 'ACTIVE') return latest.promise;
    return Promise.resolve(
      query.get('page') === '2' ? page([active], 2, 2) : page(first, 1, 2),
    );
  });
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <ComplianceTab
        vehicleId="vehicle"
        csrfToken="csrf"
        isDisposed={false}
        hasTopLoad={false}
        permissions={{ canCreate: true, canUpdate: false, canVoid: false }}
      />
    </QueryClientProvider>,
  );

  await userEvent.click(
    await screen.findByRole('button', { name: 'Load older periods' }),
  );
  expect(await screen.findByText('OLDER-POLICY')).toBeVisible();
  await userEvent.click(
    screen.getByRole('button', { name: 'Add insurance period' }),
  );
  expect(screen.queryByLabelText('Policy number')).toBeNull();
  await act(async () => latest.resolve(page([active], 1, 1)));
  const number = await screen.findByLabelText('Policy number');
  await userEvent.type(number, 'NEXT-POLICY');
  expect(screen.getByRole('button', { name: 'Start date' })).toHaveTextContent(
    '15 May 2025',
  );
  expect(list).toHaveBeenCalledWith(
    expect.stringContaining(
      'type=INSURANCE&status=ACTIVE&sort=startDate%3Adesc&pageSize=1',
    ),
    expect.anything(),
  );

  act(() =>
    client.setQueryData(complianceKeys.latestPeriod('vehicle', 'INSURANCE'), {
      ...active,
      endDate: '2026-05-14',
    }),
  );
  expect(number).toHaveValue('NEXT-POLICY');
  expect(screen.getByRole('button', { name: 'Start date' })).toHaveTextContent(
    '15 May 2025',
  );
});

test('immediately renews from the preceding active period after voiding the newest', async () => {
  const preceding: CompliancePeriod = {
    id: 'preceding',
    vehicleId: 'vehicle',
    type: 'INSURANCE',
    referenceNumber: 'PRECEDING',
    startDate: '2024-01-01',
    endDate: '2024-12-31',
    status: 'ACTIVE',
    coverage: 'EXPIRED',
    document: file('preceding'),
    crDocument: null,
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
  };
  const newest = {
    ...preceding,
    id: 'newest',
    referenceNumber: 'NEWEST',
    startDate: '2025-01-01',
    endDate: '2025-12-31',
  };
  const page = (data: CompliancePeriod[]) => ({
    data,
    meta: { page: 1, pageSize: 100, totalItems: data.length, totalPages: 1 },
  });
  let voided = false;
  const latest = Promise.withResolvers<ApiPage<CompliancePeriod>>();
  const request = vi.fn().mockImplementation(async () => {
    voided = true;
  });
  const list = vi.fn().mockImplementation(async (path: string) => {
    if (new URL(path, 'http://x').searchParams.get('status') === 'ACTIVE')
      return voided ? latest.promise : page([newest]);
    return page([
      voided
        ? {
            ...newest,
            status: 'VOIDED',
            coverage: null,
            voidReason: 'Duplicate policy',
          }
        : newest,
      preceding,
    ]);
  });
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ComplianceTab
        vehicleId="vehicle"
        csrfToken="csrf"
        isDisposed={false}
        hasTopLoad={false}
        permissions={{ canCreate: true, canUpdate: true, canVoid: true }}
      />
    </QueryClientProvider>,
  );
  const add = await screen.findByRole('button', {
    name: 'Add insurance period',
  });
  await userEvent.click(add);
  expect(
    await screen.findByRole('button', { name: 'Start date' }),
  ).toHaveTextContent('1 Jan 2026');
  await userEvent.keyboard('{Escape}');
  const row = screen.getByText('NEWEST').closest('[role="listitem"]');
  expect(row).toBeTruthy();
  await userEvent.click(
    within(row as HTMLElement).getByRole('button', { name: 'Void' }),
  );
  await userEvent.type(screen.getByLabelText('Reason'), 'Duplicate policy');
  await userEvent.click(screen.getByRole('button', { name: 'Void period' }));
  expect(await screen.findByText('Voided: Duplicate policy')).toBeVisible();
  await userEvent.click(add);
  expect(screen.getByLabelText('Loading periods')).toBeVisible();
  expect(screen.queryByLabelText('Policy number')).toBeNull();
  await act(async () => latest.resolve(page([preceding])));
  expect(
    await screen.findByRole('button', { name: 'Start date' }),
  ).toHaveTextContent('1 Jan 2025');
  expect(screen.getByRole('button', { name: 'End date' })).toHaveTextContent(
    '31 Dec 2025',
  );
});

function renderRegistration(period: Partial<CompliancePeriod>) {
  const registration: CompliancePeriod = {
    id: 'registration',
    vehicleId: 'vehicle',
    type: 'REGISTRATION',
    referenceNumber: 'REG-01',
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    status: 'ACTIVE',
    coverage: 'ACTIVE',
    document: file('or'),
    crDocument: file('cr'),
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
    ...period,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(complianceKeys.periods('vehicle'), {
    pages: [{ data: [registration], meta: { totalPages: 1 } }],
    pageParams: [1],
  });
  render(
    <QueryClientProvider client={client}>
      <ComplianceTab
        vehicleId="vehicle"
        csrfToken="csrf"
        isDisposed={false}
        hasTopLoad={false}
        permissions={{ canCreate: false, canUpdate: false, canVoid: false }}
      />
    </QueryClientProvider>,
  );
  return within(screen.getByRole('region', { name: 'Registration' }));
}

test('a registration period has its own View and Download for the OR and the CR (AC-12.5)', () => {
  const registration = renderRegistration({});
  expect(
    registration.getByRole('button', { name: 'View OR' }),
  ).toBeInTheDocument();
  expect(
    registration.getByRole('button', { name: 'View CR' }),
  ).toBeInTheDocument();
  expect(
    registration.getByRole('link', { name: 'Download OR' }),
  ).toHaveAttribute('href', '/api/v1/files/or');
  expect(
    registration.getByRole('link', { name: 'Download CR' }),
  ).toHaveAttribute('href', '/api/v1/files/cr');
});

test('each document is one split button: its label views it and an icon downloads it', () => {
  const registration = renderRegistration({});
  const [or, cr] = registration.getAllByRole('group');
  expect(within(or).getByRole('button', { name: 'View OR' })).toHaveTextContent(
    /^OR$/,
  );
  expect(
    within(or).getByRole('link', { name: 'Download OR' }),
  ).toHaveTextContent(/^$/);
  expect(within(cr).getByRole('button', { name: 'View CR' })).toHaveTextContent(
    /^CR$/,
  );
});

test('a voided registration period keeps both document actions (AC-12.5)', () => {
  const registration = renderRegistration({
    status: 'VOIDED',
    coverage: null,
    voidReason: 'Replaced',
  });
  expect(
    registration.getByRole('link', { name: 'Download OR' }),
  ).toBeInTheDocument();
  expect(
    registration.getByRole('link', { name: 'Download CR' }),
  ).toBeInTheDocument();
});

test('a registration period saved without a CR says so (AC-09.5)', () => {
  const registration = renderRegistration({ crDocument: null });
  expect(registration.getByText('CR not uploaded')).toBeInTheDocument();
  expect(
    registration.queryByRole('button', { name: 'View CR' }),
  ).not.toBeInTheDocument();
  expect(
    registration.getByRole('button', { name: 'View OR' }),
  ).toBeInTheDocument();
});
