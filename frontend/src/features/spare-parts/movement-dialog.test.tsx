// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { SparePart } from './api';
import { RecordMovementButton } from './movement-dialog';

setupRadixDom();
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const request = vi.fn();
const part: SparePart = {
  id: 'part-1',
  code: 'SP-00001',
  name: 'Test oil',
  unit: 'LITER',
  source: 'PURCHASED',
  condition: 'NEW',
  minimumStock: '1.00',
  currentStock: '3.00',
  isLowStock: false,
  lastUnitPrice: null,
  defaultVendor: null,
  remarks: null,
  isActive: true,
};

function show(currentStock = part.currentStock) {
  const list = vi.fn().mockImplementation((path: string) =>
    Promise.resolve({
      data: path.startsWith('/vehicles')
        ? [{ id: 'v1', plateNumber: 'TEST STOCK' }]
        : [],
      meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 0 },
    }),
  );
  vi.mocked(getBrowserApi).mockReturnValue({ request, list, upload: vi.fn() });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RecordMovementButton part={{ ...part, currentStock }} csrfToken="csrf" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

async function receive() {
  await userEvent.click(
    screen.getByRole('button', { name: 'Record movement' }),
  );
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Record movement' }),
  );
  const panel = within(dialog.getByRole('tabpanel', { name: 'Receive' }));
  await userEvent.type(
    panel.getByLabelText('Quantity', { exact: true }),
    '1.25',
  );
  await userEvent.type(panel.getByLabelText('Unit price'), '10.00');
  return dialog.getByRole('button', { name: 'Save movement' });
}

it.each([
  [
    'Receive',
    'Unit price',
    'Enter a nonnegative price with up to two decimal places.',
  ],
  [
    'Issue',
    'Quantity',
    'Enter a positive quantity with up to two decimal places.',
  ],
  [
    'Return',
    'Quantity',
    'Enter a positive quantity with up to two decimal places.',
  ],
  ['Adjust', 'Reason', 'Enter a reason.'],
])(
  'validates fields in the %s form before calling the API',
  async (tab, field, message) => {
    show();
    await userEvent.click(
      screen.getByRole('button', { name: 'Record movement' }),
    );
    await userEvent.click(screen.getByRole('tab', { name: tab }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Save movement' }),
    );
    const panel = within(screen.getByRole('tabpanel', { name: tab }));
    expect(
      panel.getByLabelText(field, { exact: true }),
    ).toHaveAccessibleDescription(message);
    expect(request).not.toHaveBeenCalled();
  },
);

it('retains tab values and keeps a request key for a retry, then renews it for the next movement', async () => {
  request
    .mockRejectedValueOnce(new TypeError('Network down'))
    .mockResolvedValue({});
  show();
  const save = await receive();
  await userEvent.click(screen.getByRole('tab', { name: 'Issue' }));
  await userEvent.click(screen.getByRole('tab', { name: 'Receive' }));
  expect(
    within(screen.getByRole('tabpanel', { name: 'Receive' })).getByLabelText(
      'Quantity',
      { exact: true },
    ),
  ).toHaveValue('1.25');
  await userEvent.click(save);
  expect(
    await screen.findByText('Unable to record the movement. Try again.'),
  ).toBeVisible();
  await userEvent.click(save);
  expect(screen.queryByRole('dialog', { name: 'Record movement' })).toBeNull();
  await userEvent.click(await receive());
  const keys = request.mock.calls.map(
    ([, options]) =>
      (options as { headers: Record<string, string> }).headers[
        'Idempotency-Key'
      ],
  );
  expect(keys).toHaveLength(3);
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).not.toBe(keys[1]);
});

it('shows server stock changes on the quantity field and retains the entered issue', async () => {
  request.mockRejectedValue(
    new ApiError(422, {
      code: 'INSUFFICIENT_STOCK',
      message: 'Available stock: 0.80.',
      details: [{ field: 'quantity', message: 'Available stock: 0.80.' }],
    }),
  );
  show();
  await userEvent.click(
    screen.getByRole('button', { name: 'Record movement' }),
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Issue' }));
  const panel = within(screen.getByRole('tabpanel', { name: 'Issue' }));
  const quantity = panel.getByLabelText('Quantity', { exact: true });
  await userEvent.type(quantity, '1.00');
  await userEvent.click(panel.getByRole('button', { name: 'Company vehicle' }));
  await userEvent.click(
    await screen.findByRole('option', { name: 'TEST STOCK' }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save movement' }));
  expect(quantity).toHaveAccessibleDescription('Available stock: 0.80.');
  expect(quantity).toHaveValue('1.00');
});

it('shows the limit for a stale balance and lets the server accept the receipt', async () => {
  request.mockResolvedValueOnce({});
  show('9999999998.75');
  const save = await receive();
  expect(screen.getByText(/with the displayed balance/i)).toBeVisible();
  expect(save).toBeEnabled();
  await userEvent.click(save);
  expect(request).toHaveBeenCalledWith(
    '/stock-movements',
    expect.objectContaining({
      json: expect.objectContaining({ quantity: '1.25', type: 'RECEIVED' }),
    }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('shows a transaction-time upper limit error and retains the receipt', async () => {
  const message = 'The resulting stock cannot exceed 9,999,999,999.99.';
  request.mockRejectedValueOnce(
    new ApiError(400, {
      code: 'VALIDATION_FAILED',
      message,
      details: [{ field: 'quantity', message }],
    }),
  );
  show('9999999998.74');
  const save = await receive();
  expect(screen.queryByText(/with the displayed balance/i)).toBeNull();
  await userEvent.click(save);
  const panel = within(screen.getByRole('tabpanel', { name: 'Receive' }));
  const quantity = panel.getByLabelText('Quantity', { exact: true });
  expect(quantity).toHaveValue('1.25');
  expect(quantity).toHaveAccessibleDescription(message);
});

it('asks before a typed movement is discarded, not when nothing was typed (TC-UI-12)', async () => {
  show();
  const open = () =>
    userEvent.click(screen.getByRole('button', { name: 'Record movement' }));
  await open();
  await userEvent.click(screen.getByRole('tab', { name: 'Adjust' }));
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();

  await open();
  await userEvent.click(screen.getByRole('tab', { name: 'Adjust' }));
  const reason = screen.getByLabelText('Reason');
  await userEvent.type(reason, 'Count');
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(reason).toHaveValue('Count');
  await userEvent.clear(reason);
  await userEvent.type(screen.getByLabelText('Quantity change'), '2');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'Discard changes' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});
