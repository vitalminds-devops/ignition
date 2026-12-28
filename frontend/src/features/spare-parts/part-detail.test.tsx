// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import type { SparePart } from './api';
import { PartDetail } from './part-detail';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('./stock-ledger', () => ({ StockLedger: () => null }));

const part: SparePart = {
  id: 'p1',
  code: 'OIL-01',
  name: 'Oil filter',
  unit: 'PIECES',
  source: 'PURCHASED',
  condition: 'NEW',
  minimumStock: '2.00',
  currentStock: '5.00',
  isLowStock: false,
  lastUnitPrice: null,
  defaultVendor: null,
  remarks: null,
  isActive: true,
};

afterEach(cleanup);

it.each([
  ['a dash for empty remarks', null, '—'],
  [
    'the line breaks of remarks',
    'First line\nSecond line',
    'First line\nSecond line',
  ],
])('shows the part details with %s (TC-UI-07)', async (_, remarks, shown) => {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request: vi.fn().mockResolvedValue({ ...part, remarks }),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PartDetail id="p1" csrfToken="csrf" canEdit={false} canRecord={false} />
    </QueryClientProvider>,
  );
  const details = within(
    await screen.findByRole('region', { name: 'Part details' }),
  );
  const value = (label: string) =>
    details.getByText(label, { selector: 'dt' }).nextElementSibling;
  expect(value('Current stock')).toHaveTextContent('5.00');
  expect(value('Default vendor')).toHaveTextContent('—');
  expect(value('Last unit price')).toHaveTextContent('—');
  expect(value('Remarks')?.textContent).toBe(shown);
  expect(value('Remarks')).toHaveClass('whitespace-pre-wrap');
});

it('makes the error the main heading when the part fails to load (TC-UI-11)', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request: vi.fn().mockRejectedValue(new Error('offline')),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PartDetail id="p1" csrfToken="csrf" canEdit={false} canRecord={false} />
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: 'Something went wrong',
    }),
  ).toBeInTheDocument();
});
