// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { DirectoryList } from './directory-list';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const list = vi.fn();
const request = vi.fn();

function show(canManage: boolean) {
  list.mockResolvedValue({
    data: [
      {
        id: 'vendor-id',
        code: 'V-0001',
        name: 'Test Supply',
        isActive: true,
        address: null,
        contactNumber: null,
      },
    ],
    meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DirectoryList
        directory="vendors"
        canManage={canManage}
        csrfToken="csrf"
      />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('shows active vendors to a read-only Viewer without mutation controls', async () => {
  show(false);
  expect(await screen.findByText('Test Supply')).toBeVisible();
  expect(list).toHaveBeenCalledWith(
    '/vendors?isActive=true',
    expect.anything(),
  );
  expect(screen.queryByRole('button', { name: 'New vendor' })).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Actions for Test Supply' }),
  ).toBeNull();
});

it('shows the duplicate error on Name and keeps the edited values', async () => {
  const conflict = 'A vendor with this name already exists.';
  request.mockRejectedValue(
    new ApiError(409, {
      code: 'CONFLICT',
      message: conflict,
      details: [{ field: 'name', message: conflict }],
    }),
  );
  show(true);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Actions for Test Supply' }),
  );
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Edit vendor' }),
  );
  const name = dialog.getByLabelText('Name', { exact: true });
  await userEvent.clear(name);
  await userEvent.type(name, 'Already Taken');
  await userEvent.type(dialog.getByLabelText(/^Address/), 'Test address');
  await userEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
  expect(name).toHaveAccessibleDescription(conflict);
  expect(name).toHaveValue('Already Taken');
  expect(dialog.getByLabelText(/^Address/)).toHaveValue('Test address');
});
