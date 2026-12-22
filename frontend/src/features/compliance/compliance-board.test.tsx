// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { CompliancePeriod, ComplianceRow } from './api';
import { boardQuery, ComplianceBoard } from './compliance-board';
import { ComplianceTab } from './compliance-tab';
import { ReasonDialog } from './reason-dialog';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ replace: vi.fn(), params: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));

const list = vi.fn();
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.params = '';
});

const row: ComplianceRow = {
  vehicle: {
    id: 'v1',
    plateNumber: 'NBC 1234',
    brand: 'Mitsubishi',
    model: 'L300',
  },
  overall: 'EXPIRING_SOON',
  registration: {
    status: 'EXPIRING_SOON',
    endDate: '2026-12-10',
    daysLeft: 10,
  },
  insurance: { status: 'ACTIVE', endDate: '2027-06-30', daysLeft: 212 },
  topLoad: { status: 'NOT_APPLICABLE', endDate: null, daysLeft: null },
};

function show(): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ComplianceBoard csrfToken="csrf" canCreate />
    </QueryClientProvider>,
  );
}

it('lists vehicles with each type as a dated fact and links to the Compliance tab', async () => {
  list.mockResolvedValue({
    data: [row],
    meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
  });
  show();
  expect(await screen.findByRole('link', { name: 'NBC 1234' })).toHaveAttribute(
    'href',
    '/vehicles/v1?tab=compliance',
  );
  expect(screen.getByText('Expires in 10 days')).toBeInTheDocument();
  expect(screen.getByText('Valid to 30 Jun 2027')).toBeInTheDocument();
  expect(list).toHaveBeenCalledWith('/compliance', expect.anything());
});

it('switches the status tab through the URL', async () => {
  navigation.params = 'overall=EXPIRED&page=2';
  list.mockResolvedValue({
    data: [],
    meta: { page: 2, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  show();
  expect(await screen.findByText('No vehicles match')).toBeInTheDocument();
  expect(list).toHaveBeenCalledWith(
    '/compliance?overall=EXPIRED&page=2',
    expect.anything(),
  );
  await userEvent.click(screen.getByRole('tab', { name: 'All' }));
  expect(navigation.replace).toHaveBeenCalledWith('/compliance', {
    scroll: false,
  });
  await userEvent.click(screen.getByRole('tab', { name: 'Missing' }));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    '/compliance?overall=MISSING',
    { scroll: false },
  );
});

it('shows the empty, error, and forbidden states', async () => {
  list.mockResolvedValueOnce({
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  show();
  expect(
    await screen.findByText('No company vehicles yet.'),
  ).toBeInTheDocument();
  cleanup();
  list.mockRejectedValueOnce(
    new ApiError(500, { code: 'INTERNAL_ERROR', message: 'x' }),
  );
  show();
  expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
  cleanup();
  list.mockRejectedValueOnce(
    new ApiError(403, { code: 'FORBIDDEN', message: 'x' }),
  );
  show();
  expect(await screen.findByText('Access denied')).toBeInTheDocument();
});

it('keeps only valid board query values', () => {
  expect(
    boardQuery(
      new URLSearchParams('overall=ALL&q=%20nbc%20&page=1&pageSize=7'),
    ).toString(),
  ).toBe('q=nbc');
  expect(
    boardQuery(
      new URLSearchParams(
        'type=INSURANCE&status=NOT_APPLICABLE&overall=MISSING',
      ),
    ).toString(),
  ).toBe('type=INSURANCE');
  expect(
    boardQuery(new URLSearchParams('type=CAR&status=EXPIRED')).toString(),
  ).toBe('');
});

it('shows a Top load column and offers top load only where it applies (TC-46.2)', async () => {
  const withTopLoad: ComplianceRow = {
    ...row,
    vehicle: { ...row.vehicle, id: 'v2', plateNumber: 'TOP 5678' },
    topLoad: { status: 'ACTIVE', endDate: '2027-01-31', daysLeft: 62 },
  };
  list.mockResolvedValue({
    data: [row, withTopLoad],
    meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
  });
  show();
  expect(
    await screen.findByRole('columnheader', { name: 'Top load' }),
  ).toBeInTheDocument();
  expect(await screen.findByText('Not applicable')).toBeInTheDocument();
  expect(screen.getByText('Valid to 31 Jan 2027')).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole('button', { name: 'Actions for NBC 1234' }),
  );
  expect(
    screen.queryByRole('menuitem', { name: 'Add top load period' }),
  ).not.toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  await userEvent.click(
    screen.getByRole('button', { name: 'Actions for TOP 5678' }),
  );
  expect(
    screen.getByRole('menuitem', { name: 'Add top load period' }),
  ).toBeInTheDocument();
});

it('filters one type with the status tabs (TC-12.1, TC-46.4)', async () => {
  navigation.params = 'overall=EXPIRED';
  list.mockResolvedValue({
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  show();
  await screen.findByText('No vehicles match');
  expect(
    screen.queryByRole('tab', { name: 'Not applicable' }),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('combobox', { name: 'Type' }));
  await userEvent.click(
    await screen.findByRole('option', { name: 'Top load' }),
  );
  expect(navigation.replace).toHaveBeenLastCalledWith(
    '/compliance?type=TOP_LOAD&status=EXPIRED',
    { scroll: false },
  );
  cleanup();
  navigation.params = 'type=TOP_LOAD&status=NOT_APPLICABLE';
  show();
  await screen.findByText('No vehicles match');
  expect(list).toHaveBeenLastCalledWith(
    '/compliance?type=TOP_LOAD&status=NOT_APPLICABLE',
    expect.anything(),
  );
  expect(screen.getByRole('tab', { name: 'Not applicable' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Missing' }));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    '/compliance?type=TOP_LOAD&status=MISSING',
    { scroll: false },
  );
});

it('renews from the preceding active period on the board immediately after void', async () => {
  const preceding: CompliancePeriod = {
    id: 'previous',
    vehicleId: 'v1',
    type: 'INSURANCE',
    referenceNumber: 'OLD',
    startDate: '2024-01-01',
    endDate: '2024-12-31',
    status: 'ACTIVE',
    coverage: 'EXPIRED',
    document: {
      id: 'doc',
      originalName: 'period.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 10,
    },
    crDocument: null,
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
  };
  const newest = {
    ...preceding,
    id: 'newest',
    referenceNumber: 'NEW',
    startDate: '2025-01-01',
    endDate: '2025-12-31',
  };
  const page = <T,>(data: T[]) => ({
    data,
    meta: { page: 1, pageSize: 20, totalItems: data.length, totalPages: 1 },
  });
  const refreshed =
    Promise.withResolvers<ReturnType<typeof page<CompliancePeriod>>>();
  let voided = false;
  list.mockImplementation(async (path: string) => {
    if (path.startsWith('/compliance')) return page([row]);
    if (new URL(path, 'http://test').searchParams.get('status') === 'ACTIVE')
      return voided ? refreshed.promise : page([newest]);
    const history = voided
      ? { ...newest, status: 'VOIDED', coverage: null, voidReason: 'Duplicate' }
      : newest;
    return page([history, preceding]);
  });
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn().mockImplementation(async () => {
      voided = true;
    }),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ComplianceBoard csrfToken="csrf" canCreate />
      <ComplianceTab
        vehicleId="v1"
        csrfToken="csrf"
        isDisposed={false}
        hasTopLoad={false}
        permissions={{ canCreate: true, canUpdate: true, canVoid: true }}
      />
    </QueryClientProvider>,
  );
  const openRenewal = async () => {
    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions for NBC 1234' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Add insurance period' }),
    );
  };
  await openRenewal();
  expect(
    await screen.findByRole('button', { name: 'Start date' }),
  ).toHaveTextContent('1 Jan 2026');
  await userEvent.keyboard('{Escape}');

  const newestRow = screen
    .getByText('NEW', { exact: true })
    .closest('[role="listitem"]') as HTMLElement;
  await userEvent.click(
    within(newestRow).getByRole('button', { name: 'Void' }),
  );
  await userEvent.type(screen.getByLabelText('Reason'), 'Duplicate');
  await userEvent.click(screen.getByRole('button', { name: 'Void period' }));
  expect(await screen.findByText('Voided: Duplicate')).toBeVisible();
  await openRenewal();
  expect(screen.getByLabelText('Loading periods')).toBeVisible();
  expect(screen.queryByLabelText('Policy number')).toBeNull();
  await act(async () => refreshed.resolve(page([preceding])));
  expect(
    await screen.findByRole('button', { name: 'Start date' }),
  ).toHaveTextContent('1 Jan 2025');
  expect(screen.getByRole('button', { name: 'End date' })).toHaveTextContent(
    '31 Dec 2025',
  );
});

function VoidHarness({
  onConfirm,
}: {
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  return (
    <ReasonDialog
      title="Void this period?"
      description="It stays in history as Voided."
      confirmLabel="Void period"
      destructive
      open={open}
      onOpenChange={setOpen}
      onConfirm={onConfirm}
    />
  );
}

it('needs a reason before voiding, and shows a refusal in the dialog', async () => {
  const onConfirm = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError(422, {
        code: 'VEHICLE_HAS_OPEN_WORK',
        message: "Can't dispose a vehicle with open work.",
      }),
    )
    .mockResolvedValueOnce(undefined);
  render(<VoidHarness onConfirm={onConfirm} />);
  await userEvent.click(screen.getByRole('button', { name: 'Void period' }));
  expect(await screen.findByText('Enter a reason.')).toBeInTheDocument();
  expect(onConfirm).not.toHaveBeenCalled();
  await userEvent.type(screen.getByLabelText('Reason'), '  Wrong vehicle ');
  await userEvent.click(screen.getByRole('button', { name: 'Void period' }));
  expect(
    await screen.findByText("Can't dispose a vehicle with open work."),
  ).toBeInTheDocument();
  expect(onConfirm).toHaveBeenCalledWith('Wrong vehicle');
  await userEvent.click(screen.getByRole('button', { name: 'Void period' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
