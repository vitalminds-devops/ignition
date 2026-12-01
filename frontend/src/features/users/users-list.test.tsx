// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { queryFromSorting, sortingFromQuery, UsersList } from './users-list';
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
      <UsersList actorId="admin" csrfToken="csrf" />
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
  expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Role' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Viewer' }));
  expect(navigation.replace).toHaveBeenCalledWith('/admin/users?role=VIEWER', {
    scroll: false,
  });
});

it('clears the search from the no-results state', async () => {
  navigation.params = 'q=missing';
  list.mockResolvedValue({
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  });
  show();
  expect(await screen.findByText('No matching users')).toBeTruthy();
  const clearButtons = screen.getAllByRole('button', { name: 'Clear filters' });
  expect(clearButtons).toHaveLength(2);
  await userEvent.click(clearButtons[1]);
  expect(navigation.replace).toHaveBeenCalledWith('/admin/users', {
    scroll: false,
  });
});

it('clears all applied filters from the toolbar and preserves list preferences', async () => {
  navigation.params =
    'q=missing&role=VIEWER&isActive=false&canApproveJobOrders=false&sort=createdAt%3Adesc&page=3&pageSize=50';
  list.mockResolvedValue({
    data: [],
    meta: { page: 3, pageSize: 50, totalItems: 0, totalPages: 0 },
  });
  show();
  const toolbar = screen.getByRole('group', { name: 'User filters' });
  await userEvent.click(
    within(toolbar).getByRole('button', { name: 'Clear filters' }),
  );
  expect(navigation.replace).toHaveBeenCalledWith(
    '/admin/users?sort=createdAt%3Adesc&pageSize=50',
    { scroll: false },
  );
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

it('sorts by a column header and keeps the order in the URL', async () => {
  list.mockResolvedValue({
    data: [
      {
        id: 'b6c0a1f2-3d4e-4f5a-8b6c-7d8e9f0a1b2c',
        username: 'sample.viewer',
        firstName: 'Sample',
        lastName: 'Viewer',
        middleName: null,
        jobTitle: null,
        department: null,
        role: 'VIEWER',
        isActive: true,
        canApproveJobOrders: false,
        mustChangePassword: false,
        driver: null,
      },
    ],
    meta: { page: 3, pageSize: 20, totalItems: 1, totalPages: 1 },
  });
  show();
  const header = await screen.findByRole('columnheader', { name: /Username/ });
  expect(header).toHaveAttribute('aria-sort', 'none');
  await userEvent.click(within(header).getByRole('button'));
  await userEvent.click(
    await screen.findByRole('menuitem', { name: 'Descending' }),
  );
  expect(navigation.replace).toHaveBeenCalledWith(
    '/admin/users?sort=username%3Adesc',
    { scroll: false },
  );
});

it('maps the URL sort to table sorting and back', () => {
  expect(sortingFromQuery(null)).toEqual([{ id: 'name', desc: false }]);
  expect(sortingFromQuery('username:desc')).toEqual([
    { id: 'username', desc: true },
  ]);
  expect(sortingFromQuery('createdAt:desc')).toEqual([]);
  expect(queryFromSorting([{ id: 'name', desc: false }])).toBe('');
  expect(queryFromSorting([{ id: 'name', desc: true }])).toBe('lastName:desc');
  expect(queryFromSorting([])).toBe('');
});
