// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { ComplianceRow } from './api';
import { boardQuery, ComplianceBoard } from './compliance-board';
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
