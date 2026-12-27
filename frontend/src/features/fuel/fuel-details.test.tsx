// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import type { FuelEntry } from './api';
import { FuelDetails } from './fuel-details';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const entry: FuelEntry = {
  id: 'fuel-1',
  purchaseDate: '2026-11-20',
  consumerType: 'VEHICLE',
  vehicle: {
    id: 'v1',
    plateNumber: 'TEST 321',
    brand: 'Toyota',
    model: 'Hilux',
  },
  container: null,
  odometer: '48210',
  poNumber: 'PO-1',
  poAmount: { amount: '3000.00', currency: 'PHP' },
  actualAmount: { amount: '2950.00', currency: 'PHP' },
  liters: '50.000',
  pricePerLiter: { amount: '59.00', currency: 'PHP' },
  salesInvoice: null,
  fuelStation: { id: 's1', name: 'Sample Station' },
  department: { id: 'd1', name: 'Sample Department' },
  siteArea: { id: 'a1', name: 'Sample Area' },
  driver: null,
  note: 'First line\nSecond line',
  createdAt: '2026-11-20T01:00:00.000Z',
  updatedAt: '2026-11-20T01:00:00.000Z',
};

afterEach(cleanup);

function value(label: string): Element | null {
  return screen.getByText(label, { selector: 'dt' }).nextElementSibling;
}

it('shows a fuel entry without repeating its header (TC-UI-07)', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request: vi.fn().mockResolvedValue(entry),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FuelDetails fuelEntryId="fuel-1" csrfToken="csrf" canUpdate={false} />
    </QueryClientProvider>,
  );

  const heading = await screen.findByRole('heading', { level: 1 });
  expect(heading).toHaveTextContent('₱2,950.00');
  expect(heading.parentElement).toHaveTextContent('20 Nov 2026');
  expect(heading.parentElement).toHaveTextContent('₱59.00 per liter');
  for (const label of [
    'Purchase date',
    'Actual amount',
    'Liters',
    'Price per liter',
  ])
    expect(screen.queryByText(label, { selector: 'dt' })).toBeNull();
  expect(value('PO amount')).toHaveTextContent('₱3,000.00');
  expect(value('Sales invoice')).toHaveTextContent('Missing');
  expect(value('Driver')).toHaveTextContent('—');
  expect(value('Note')?.textContent).toBe(entry.note);
  expect(value('Note')).toHaveClass('whitespace-pre-wrap');
});
