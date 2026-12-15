// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { JobOrder } from './api';
import { JobOrderActions } from './job-order-actions';
import { JobOrderReceipts } from './job-order-receipts';

setupRadixDom();

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    promise: vi.fn((promise: Promise<unknown>) => ({ unwrap: () => promise })),
  },
}));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const money = (amount: string) => ({ amount, currency: 'PHP' as const });
function order(status: JobOrder['status'], allowedActions: string[]): JobOrder {
  return {
    id: 'jo-1',
    number: 'JO-2026-0007',
    status,
    serviceType: 'REPAIR',
    vehicle: {
      id: 'vehicle-1',
      plateNumber: 'NBC 1234',
      brand: 'Mitsubishi',
      model: 'L300',
    },
    mechanic: null,
    dateRequested: '2026-11-20',
    complaint: 'Brakes',
    totalCost: money('900.00'),
    submittedAt: null,
    createdAt: '2026-11-20T01:00:00.000Z',
    driver: null,
    sourceChecklistId: null,
    dateStarted: '2026-11-21',
    dateCompleted: null,
    odometer: null,
    diagnosis: null,
    workDescription: null,
    materials: [
      {
        id: 'line-1',
        lineNo: 1,
        description: 'Brake pads',
        quantity: '2.00',
        unit: 'Set',
        unitPrice: money('450.00'),
        lineTotal: money('900.00'),
        sparePart: { id: 'part-1', code: 'BRK-01', name: 'Brake pads' },
        remarks: null,
      },
    ],
    materialsCost: money('900.00'),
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
    allowedActions,
    updatedAt: '2026-11-20T01:00:00.000Z',
  };
}
const request = vi.fn();
let client: QueryClient;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  request.mockReset();
  vi.unstubAllEnvs();
});

function show(record: JobOrder, Actions = JobOrderActions): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <Actions order={record} csrfToken="csrf" />
    </QueryClientProvider>,
  );
}

it('previews a receipt in the job order and exposes a separate original download', async () => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', '/api/v1');
  request.mockResolvedValueOnce([
    {
      id: 'receipt',
      file: {
        id: 'receipt-image',
        originalName: 'receipt.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        hasThumbnail: false,
      },
      uploadedBy: { id: 'uploader', name: 'Fleet Officer' },
      createdAt: '2026-11-20T01:00:00.000Z',
    },
  ]);
  show(order('COMPLETED', []), JobOrderReceipts);

  expect(await screen.findByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    '/api/v1/files/receipt-image',
  );
  await userEvent.click(screen.getByRole('button', { name: 'View receipt' }));
  const preview = within(screen.getByRole('dialog', { name: 'receipt.png' }));
  expect(preview.getByRole('img', { name: 'receipt.png' })).toHaveAttribute(
    'src',
    '/api/v1/files/receipt-image/preview',
  );
});

it('shows only the actions the server allows', () => {
  show(order('FOR_APPROVAL', ['approve', 'return']));
  expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Return' })).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Submit for approval' }),
  ).toBeNull();
  expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
});

it('tells the user someone else acted first and reloads the job order (409)', async () => {
  request.mockRejectedValueOnce(
    new ApiError(409, {
      code: 'JOB_ORDER_STATE_CHANGED',
      message: 'This job order was already approved.',
    }),
  );
  show(order('FOR_APPROVAL', ['approve']));
  await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await vi.waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'This job order was already approved.',
    ),
  );
  expect(request).toHaveBeenCalledWith('/job-orders/jo-1/approve', {
    method: 'POST',
    json: {},
    csrfToken: 'csrf',
  });
  expect(client.invalidateQueries).toHaveBeenCalledWith({
    queryKey: ['job-orders'],
  });
});

it('lists the parts to issue and every short part when stock is insufficient', async () => {
  request.mockRejectedValueOnce(
    new ApiError(422, {
      code: 'INSUFFICIENT_STOCK',
      message: 'Some parts are short.',
      details: [
        {
          field: 'materials.0',
          message: 'BRK-01: available 1.00, needed 2.00.',
        },
        {
          field: 'materials.1',
          message: 'OIL-01: available 0.00, needed 4.00.',
        },
      ],
    }),
  );
  show(order('IN_PROGRESS', ['complete']));
  await userEvent.click(screen.getByRole('button', { name: 'Complete' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Complete job order',
  });
  expect(dialog).toHaveTextContent('BRK-01 Brake pads · 2.00 Set');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Complete job order' }),
  );
  expect(
    await within(dialog).findByText('BRK-01: available 1.00, needed 2.00.'),
  ).toBeInTheDocument();
  expect(dialog).toHaveTextContent('OIL-01: available 0.00, needed 4.00.');
  expect(request.mock.calls[0]?.[1]).toMatchObject({
    json: { dateCompleted: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
  });
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

it('requires a reason before cancelling', async () => {
  show(order('DRAFT', ['cancel']));
  await userEvent.click(
    screen.getByRole('button', { name: 'Cancel job order' }),
  );
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Cancel job order' }),
  );
  expect(
    await within(dialog).findByText('Enter a reason.'),
  ).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});
