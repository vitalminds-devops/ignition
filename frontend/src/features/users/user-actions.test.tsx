// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import type { UserAccount } from './api';
import { UserActions } from './user-actions';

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
  department: null,
  role: 'ADMIN',
  isActive: true,
  canApproveJobOrders: false,
  mustChangePassword: false,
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
  await userEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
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
  await userEvent.click(screen.getByRole('button', { name: 'Activate' }));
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
