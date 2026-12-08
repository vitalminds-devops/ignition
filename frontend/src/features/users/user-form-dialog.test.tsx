// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { chooseSelectOption, setupRadixDom } from '@/test/radix';
import type { UserAccount } from './api';
import { AddUserDialog, EditUserDialog } from './user-form-dialog';

setupRadixDom();

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const created: UserAccount = {
  id: '4c8b6a0e-2f3b-4b8e-9d2a-0d6f1b7e5a10',
  username: 'sample.officer',
  firstName: 'Sample',
  lastName: 'Officer',
  middleName: null,
  jobTitle: null,
  email: null,
  department: null,
  role: 'FLEET_OFFICER',
  isActive: true,
  canApproveJobOrders: false,
  mustChangePassword: true,
  driver: null,
};

function renderWithApi(ui: React.ReactNode): void {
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
      {ui}
    </QueryClientProvider>,
  );
}

async function fillNewUser(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add user' });
  await userEvent.type(
    within(dialog).getByLabelText('Username'),
    'sample.officer',
  );
  await userEvent.type(within(dialog).getByLabelText('First name'), 'Sample');
  await userEvent.type(within(dialog).getByLabelText('Last name'), 'Officer');
  await userEvent.type(
    within(dialog).getByLabelText('Temporary password'),
    'Temporary-pass-42',
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('creates a user and shows the temporary password once (TC-UI-01)', async () => {
  request.mockResolvedValue(created);
  renderWithApi(<AddUserDialog actorId="admin" csrfToken="csrf" />);
  await fillNewUser();
  await userEvent.click(screen.getByRole('button', { name: 'Create user' }));

  const dialog = await screen.findByRole('dialog', { name: 'User created' });
  expect(within(dialog).getByLabelText('Temporary password')).toHaveValue(
    'Temporary-pass-42',
  );
  expect(
    within(dialog).getByRole('link', { name: 'Open user' }),
  ).toHaveAttribute('href', '/admin/users/' + created.id);
  expect(request).toHaveBeenCalledWith('/users', {
    method: 'POST',
    csrfToken: 'csrf',
    json: expect.objectContaining({
      username: 'sample.officer',
      temporaryPassword: 'Temporary-pass-42',
    }),
  });

  await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
  expect(
    await screen.findByRole('dialog', { name: 'Add user' }),
  ).toBeInTheDocument();
  expect(screen.queryByDisplayValue('Temporary-pass-42')).toBeNull();
});

it('keeps the entered values and marks the username when it is taken (TC-UI-01)', async () => {
  request.mockRejectedValue(
    new ApiError(409, { code: 'CONFLICT', message: 'Username already taken' }),
  );
  renderWithApi(<AddUserDialog actorId="admin" csrfToken="csrf" />);
  await fillNewUser();
  await userEvent.click(screen.getByRole('button', { name: 'Create user' }));

  const dialog = screen.getByRole('dialog', { name: 'Add user' });
  expect(
    await within(dialog).findByText('Username already taken'),
  ).toBeInTheDocument();
  expect(within(dialog).getByLabelText('Username')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(within(dialog).getByLabelText('First name')).toHaveValue('Sample');
});

it('saves only changed fields and keeps the dialog open on LAST_ADMIN (TC-UI-03)', async () => {
  request.mockRejectedValue(
    new ApiError(422, {
      code: 'LAST_ADMIN',
      message: 'Keep one active Admin.',
    }),
  );
  const onOpenChange = vi.fn();
  renderWithApi(
    <EditUserDialog
      user={{ ...created, role: 'ADMIN' }}
      actorId="admin"
      csrfToken="csrf"
      open
      onOpenChange={onOpenChange}
    />,
  );
  await chooseSelectOption('Role', 'Viewer');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  expect(await screen.findByText('Keep one active Admin.')).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith('/users/' + created.id, {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { role: 'VIEWER' },
  });
  expect(onOpenChange).not.toHaveBeenCalled();
});

it('closes the edit dialog after a successful save (TC-UI-03)', async () => {
  request.mockResolvedValue({ ...created, jobTitle: 'Dispatcher' });
  const onOpenChange = vi.fn();
  renderWithApi(
    <EditUserDialog
      user={created}
      actorId="admin"
      csrfToken="csrf"
      open
      onOpenChange={onOpenChange}
    />,
  );
  await userEvent.type(screen.getByLabelText(/^Job title/), 'Dispatcher');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

  expect(request).toHaveBeenCalledWith('/users/' + created.id, {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { jobTitle: 'Dispatcher' },
  });
  await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});

it('focuses the dialog, not a field, when it opens; Tab reaches the first field', async () => {
  renderWithApi(
    <EditUserDialog
      user={created}
      actorId="admin"
      csrfToken="csrf"
      open
      onOpenChange={vi.fn()}
    />,
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Edit Sample Officer',
  });
  await vi.waitFor(() => expect(dialog).toHaveFocus());
  const role = screen.getByRole('combobox', { name: 'Role' });
  expect(role).not.toHaveFocus();

  // Access comes first: the role decides what the rest of the form needs.
  await userEvent.tab();
  expect(role).toHaveFocus();
});
