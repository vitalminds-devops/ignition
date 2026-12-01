// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { UserAccount } from './api';
import { UserActions, UserRowActions } from './user-actions';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const request = vi.fn();
const account: UserAccount = {
  id: 'account',
  username: 'sample.admin',
  firstName: 'Sample',
  lastName: 'Admin',
  middleName: null,
  jobTitle: null,
  email: null,
  department: null,
  role: 'ADMIN',
  isActive: true,
  canApproveJobOrders: false,
  mustChangePassword: false,
  driver: null,
};

function show(user = account, actorId = 'actor'): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UserActions user={user} csrfToken="csrf" actorId={actorId} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('keeps the deactivation dialog open with a LAST_ADMIN error', async () => {
  request.mockRejectedValue(
    new ApiError(422, {
      code: 'LAST_ADMIN',
      message: 'Keep one active Admin.',
    }),
  );
  show();
  await chooseStatusAction('Deactivate');
  const dialog = await screen.findByRole('alertdialog');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Deactivate user' }),
  );
  expect(
    await within(dialog).findByText('Keep one active Admin.'),
  ).toBeTruthy();
});

it('activates an inactive user after confirmation', async () => {
  request.mockResolvedValue(account);
  show({ ...account, isActive: false });
  await chooseStatusAction('Activate');
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Activate user',
    }),
  );
  expect(request).toHaveBeenCalledWith('/users/account/activate', {
    method: 'POST',
    csrfToken: 'csrf',
  });
});

it('reveals a temporary password after success and clears it when closed', async () => {
  request.mockResolvedValue(undefined);
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).queryByLabelText('New temporary password')).toBeNull();
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Reset and generate password' }),
  );
  const field = await within(dialog).findByLabelText<HTMLInputElement>(
    'New temporary password',
  );
  expect(field.value.length).toBeGreaterThanOrEqual(10);
  expect(request).toHaveBeenCalledWith('/users/account/reset-password', {
    method: 'POST',
    csrfToken: 'csrf',
    json: { temporaryPassword: field.value },
  });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
  expect(
    within(await screen.findByRole('dialog')).queryByLabelText(
      'New temporary password',
    ),
  ).toBeNull();
});

it('shows a reset failure without revealing a password', async () => {
  request.mockRejectedValue(
    new ApiError(429, { code: 'RATE_LIMITED', message: 'Try again later.' }),
  );
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Reset and generate password' }),
  );
  expect(await within(dialog).findByText('Try again later.')).toBeTruthy();
  expect(within(dialog).queryByLabelText('New temporary password')).toBeNull();
});

it('keeps the self-reset password visible until the Admin acknowledges sign-out', async () => {
  request.mockResolvedValue(undefined);
  show(account, account.id);
  await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Reset and generate password' }),
  );
  await within(dialog).findByLabelText('New temporary password');
  await userEvent.keyboard('{Escape}');
  expect(within(dialog).getByLabelText('New temporary password')).toBeTruthy();
  expect(refresh).not.toHaveBeenCalled();
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Done and sign out' }),
  );
  expect(refresh).toHaveBeenCalledTimes(1);
});

function showRow(user = account): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn().mockResolvedValue([]),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UserRowActions user={user} csrfToken="csrf" actorId="actor" />
    </QueryClientProvider>,
  );
}

async function openRowMenu(): Promise<HTMLElement> {
  const menuButton = screen.getByRole('button', {
    name: 'Actions for sample.admin',
  });
  menuButton.focus();
  await userEvent.keyboard('{Enter}');
  await screen.findByRole('menu');
  return menuButton;
}

it('offers the account actions in the row menu (TC-UI-02)', async () => {
  showRow();
  await openRowMenu();
  const menu = screen.getByRole('menu');
  expect(
    within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent?.trim()),
  ).toEqual(['Edit', 'Reset password', 'View details', 'Deactivate']);
  expect(
    within(menu).getByRole('menuitem', { name: 'View details' }),
  ).toHaveAttribute('href', '/admin/users/account');
});

it('opens reset password from the row menu and returns focus to the menu button (TC-UI-02)', async () => {
  showRow();
  const menuButton = await openRowMenu();
  await userEvent.click(
    screen.getByRole('menuitem', { name: 'Reset password' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Reset password for sample.admin',
  });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await vi.waitFor(() => expect(menuButton).toHaveFocus());
});

it('opens the edit dialog from the row menu (TC-UI-02)', async () => {
  showRow();
  await openRowMenu();
  await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
  expect(
    await screen.findByRole('dialog', { name: 'Edit Sample Admin' }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Username')).toHaveValue('sample.admin');
});

it('confirms deactivation from the row menu (TC-UI-02)', async () => {
  request.mockResolvedValue({ ...account, isActive: false });
  showRow();
  await openRowMenu();
  await userEvent.click(screen.getByRole('menuitem', { name: 'Deactivate' }));
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Deactivate user',
    }),
  );
  expect(request).toHaveBeenCalledWith('/users/account/deactivate', {
    method: 'POST',
    csrfToken: 'csrf',
  });
});

async function chooseStatusAction(name: string): Promise<void> {
  screen.getByRole('button', { name: 'More actions' }).focus();
  await userEvent.keyboard('{Enter}');
  await userEvent.click(await screen.findByRole('menuitem', { name }));
}
