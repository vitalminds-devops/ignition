// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { UserAccount } from './api';
import { UserDetails } from './user-details';

setupRadixDom();

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const account: UserAccount = {
  id: '6d2f4c1a-8b3e-4f6a-9c2d-1e5b7a9f0c34',
  username: 'sample.officer',
  firstName: 'Sample',
  lastName: 'Officer',
  middleName: null,
  jobTitle: null,
  email: null,
  department: null,
  role: 'FLEET_OFFICER',
  isActive: true,
  canApproveJobOrders: true,
  mustChangePassword: true,
  driver: null,
};

function show(): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn().mockResolvedValue([]),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <UserDetails userId={account.id} actorId="admin" csrfToken="csrf" />
    </QueryClientProvider>,
  );
}

function rowValue(label: string): HTMLElement {
  const term = screen.getByText(label, { selector: 'dt' });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error('No value for ' + label);
  return value;
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('shows the account as read-only sections (TC-UI-04)', async () => {
  request.mockResolvedValue(account);
  show();

  expect(
    await screen.findByRole('heading', { name: 'Sample Officer' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Person' })).toBeInTheDocument();
  expect(rowValue('Full name')).toHaveTextContent(/^Sample Officer$/);
  expect(rowValue('Job title')).toHaveTextContent('—');
  expect(rowValue('Department')).toHaveTextContent('—');
  expect(rowValue('Password')).toHaveTextContent(
    'Temporary, must change at next sign-in',
  );
  expect(rowValue('Job order approval')).toHaveTextContent('Can approve');
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('includes the middle name in the full name (TC-UI-04)', async () => {
  request.mockResolvedValue({ ...account, middleName: 'Middle' });
  show();
  await screen.findByRole('heading', { name: 'Sample Officer' });
  expect(rowValue('Full name')).toHaveTextContent('Sample Middle Officer');
});

it('edits in a dialog and shows the saved values (TC-UI-04)', async () => {
  request
    .mockResolvedValueOnce(account)
    .mockResolvedValueOnce({ ...account, jobTitle: 'Dispatcher' });
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Edit user' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Edit Sample Officer',
  });
  await userEvent.type(
    within(dialog).getByLabelText(/^Job title/),
    'Dispatcher',
  );
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Save changes' }),
  );

  await vi.waitFor(() =>
    expect(rowValue('Job title')).toHaveTextContent('Dispatcher'),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps Deactivate in the More actions menu (TC-UI-04)', async () => {
  request.mockResolvedValue(account);
  show();
  await screen.findByRole('heading', { name: 'Sample Officer' });

  expect(screen.queryByRole('button', { name: 'Deactivate' })).toBeNull();
  screen.getByRole('button', { name: 'More actions' }).focus();
  await userEvent.keyboard('{Enter}');
  expect(
    await screen.findByRole('menuitem', { name: 'Deactivate' }),
  ).toBeInTheDocument();
});

it('says when the user does not exist', async () => {
  request.mockRejectedValue(
    new ApiError(404, { code: 'NOT_FOUND', message: 'Not found' }),
  );
  show();

  expect(await screen.findByText('User not found')).toBeInTheDocument();
});
