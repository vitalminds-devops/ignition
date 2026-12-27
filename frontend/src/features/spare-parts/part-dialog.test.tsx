// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { SparePart } from './api';
import { PartDialog } from './part-dialog';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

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
  defaultVendor: { id: 'v1', name: 'Test Supply' },
  remarks: 'First line\r\nSecond line',
  isActive: true,
};
const request = vi.fn();
const close = vi.fn();

beforeEach(() => {
  request.mockResolvedValue({});
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 0 },
    }),
    request,
    upload: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function openDialog(): (latest: SparePart) => void {
  const client = new QueryClient();
  const dialog = (current: SparePart) => (
    <QueryClientProvider client={client}>
      <PartDialog
        part={current}
        csrfToken="csrf"
        close={close}
        returnFocus={vi.fn()}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(dialog(part));
  return (latest) => rerender(dialog(latest));
}

const save = () =>
  userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

it('sends only the changed fields, even when the part was updated meanwhile (TC-UI-10)', async () => {
  const refresh = openDialog();
  const minimum = screen.getByLabelText('Minimum stock');
  await userEvent.clear(minimum);
  await userEvent.type(minimum, '4.00');
  refresh({ ...part, name: 'Renamed by someone else', isActive: false });
  await save();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining('p1'),
    { method: 'PATCH', csrfToken: 'csrf', json: { minimumStock: '4.00' } },
  );
  expect(close).toHaveBeenCalledOnce();
});

it('sends an emptied field as null (TC-UI-10)', async () => {
  openDialog();
  await userEvent.clear(screen.getByLabelText(/^Remarks/));
  await save();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    expect.objectContaining({ json: { remarks: null } }),
  );
});

it('closes without saving when nothing changed (TC-UI-10)', async () => {
  openDialog();
  await save();
  expect(request).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});

it('asks before typed changes are discarded, not when the part was updated meanwhile (TC-UI-12)', async () => {
  const refresh = openDialog();
  refresh({ ...part, unit: 'LITER', isActive: false });
  await userEvent.keyboard('{Escape}');
  expect(close).toHaveBeenCalledOnce();

  const remarks = screen.getByLabelText(/^Remarks/);
  await userEvent.type(remarks, '!');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(close).toHaveBeenCalledOnce();

  await userEvent.type(remarks, '{Backspace}');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(close).toHaveBeenCalledTimes(2);
});
