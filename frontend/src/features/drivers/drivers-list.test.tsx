// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { driversQuery } from './api';
import { DriversList } from './drivers-list';
import { maskedDriver } from './test-fixtures';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ replace: vi.fn(), params: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));

const list = vi.fn();
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.params = '';
});

function show(canUpdate: boolean): void {
  list.mockImplementation((path: string) =>
    Promise.resolve({
      data: path.startsWith('/drivers') ? [maskedDriver()] : [],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    }),
  );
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
      <DriversList canCreate={canUpdate} canUpdate={canUpdate} csrfToken="c" />
    </QueryClientProvider>,
  );
}

it('lists drivers with the license as the API sends it and a row menu', async () => {
  show(false);
  expect(
    await screen.findByRole('link', { name: 'Juan D. Cruz' }),
  ).toHaveAttribute('href', '/drivers/driver-1');
  expect(screen.getByText('••••6789')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'New driver' })).toBeNull();
  await userEvent.click(
    screen.getByRole('button', { name: 'Actions for Juan D. Cruz' }),
  );
  expect(
    await screen.findByRole('menuitem', { name: 'View details' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull();
});

it('offers New driver and Edit to roles that can change drivers', async () => {
  show(true);
  expect(
    await screen.findByRole('button', { name: 'New driver' }),
  ).toBeInTheDocument();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Actions for Juan D. Cruz' }),
  );
  expect(
    await screen.findByRole('menuitem', { name: 'Edit' }),
  ).toBeInTheDocument();
});

it('keeps only valid filters in the query', () => {
  expect(
    driversQuery(
      new URLSearchParams(
        'q= cruz &isActive=maybe&licenseStatus=EXPIRED&partnerId=x&sort=birthdate:asc&page=2',
      ),
    ).toString(),
  ).toBe('q=cruz&licenseStatus=EXPIRED&page=2');
});

it('asks before a typed driver is discarded, not when nothing was typed (TC-UI-12)', async () => {
  show(true);
  const open = async () =>
    userEvent.click(await screen.findByRole('button', { name: 'New driver' }));
  await open();
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).toBeNull();

  await open();
  await userEvent.type(await screen.findByLabelText('First name'), 'Test');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'Discard changes' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});
