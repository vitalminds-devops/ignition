// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { UsersList } from './users-list';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { chooseSelectOption, setupRadixDom } from '@/test/radix';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ replace: vi.fn(), params: 'page=3' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));

const list = vi.fn();
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.params = 'page=3';
});

function show(): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <UsersList />
    </QueryClientProvider>,
  );
}

it('shows an empty directory and resets paging when changing a filter', async () => {
  list.mockResolvedValue({
    data: [],
    meta: { page: 3, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  show();
  expect(await screen.findByText('No users yet')).toBeTruthy();
  await chooseSelectOption('Role', 'Viewer');
  expect(navigation.replace).toHaveBeenCalledWith('/admin/users?role=VIEWER', {
    scroll: false,
  });
});

it('distinguishes no matching users from an empty directory', async () => {
  navigation.params = 'q=missing';
  list.mockResolvedValue({
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  show();
  expect(await screen.findByText('No matching users')).toBeTruthy();
});

it('offers a retry on a request error', async () => {
  list.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce({
    data: [],
    meta: { page: 3, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Try again' }),
  );
  expect(await screen.findByText('No users yet')).toBeTruthy();
});

it('renders forbidden when the API rejects directory access', async () => {
  list.mockRejectedValue(
    new ApiError(403, { code: 'FORBIDDEN', message: 'Forbidden' }),
  );
  show();
  expect(
    await screen.findByRole('heading', { name: 'Access denied' }),
  ).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'New user' })).toBeNull();
});

it('changes rows per page and returns to the first page', async () => {
  list.mockResolvedValue({
    data: [],
    meta: { page: 3, pageSize: 20, totalItems: 60, totalPages: 3 },
  });
  show();
  await chooseSelectOption('Rows per page', '50');
  expect(navigation.replace).toHaveBeenCalledWith('/admin/users?pageSize=50', {
    scroll: false,
  });
});
