// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { clearCachedPages } from '@/features/pwa/service-worker';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { canReload } from '@/test/can-reload';
import { LoginForm, PasswordForm } from './account-forms';
import type { Session } from './session';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('@/features/pwa/service-worker', () => ({ clearCachedPages: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('clears cached driver pages before landing, so a previous driver’s pages never open', async () => {
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  const calls: string[] = [];
  vi.mocked(clearCachedPages).mockImplementation(async () => {
    calls.push('clear');
  });
  assign.mockImplementation(() => calls.push('assign'));
  const request = vi.fn().mockImplementation((path: string) =>
    path === '/auth/me'
      ? Promise.resolve({
          user: { role: 'DRIVER', mustChangePassword: false },
        })
      : Promise.resolve(undefined),
  );
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LoginForm />
    </QueryClientProvider>,
  );

  await userEvent.type(screen.getByLabelText('Username'), 'driver.one');
  await userEvent.type(screen.getByLabelText('Password'), 'a-long-password');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/m'));
  expect(calls).toEqual(['clear', 'assign']);
});

const session = {
  user: { username: 'fleet.test', firstName: 'Test', lastName: 'Officer' },
  csrfToken: 'csrf',
} as Session;

it('leaves after a password change without a warning (TC-UI-12)', async () => {
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  vi.mocked(getBrowserApi).mockReturnValue({
    request: vi.fn().mockResolvedValue({
      user: { role: 'VIEWER', mustChangePassword: false },
    }),
    list: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PasswordForm session={session} />
    </QueryClientProvider>,
  );
  await userEvent.type(
    screen.getByLabelText('Current password'),
    'old-test-value',
  );
  // A browser can fill this one in, so on its own it isn't a change (#415).
  expect(canReload()).toBe(true);
  await userEvent.type(screen.getByLabelText('New password'), 'new-test-value');
  expect(canReload()).toBe(false);
  await userEvent.type(
    screen.getByLabelText('Confirm new password'),
    'new-test-value',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save password' }));
  await vi.waitFor(() => expect(assign).toHaveBeenCalled());
  expect(canReload()).toBe(true);
});

it('focuses the current password when the server refuses it (#412)', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    // Slow enough for the form to show that it's saving.
    request: vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      throw new ApiError(422, {
        code: 'WRONG_CURRENT_PASSWORD',
        message: 'Wrong current password',
      });
    }),
    list: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PasswordForm session={session} />
    </QueryClientProvider>,
  );
  const current = screen.getByLabelText('Current password');
  await userEvent.type(current, 'old-test-value');
  await userEvent.type(screen.getByLabelText('New password'), 'new-test-value');
  await userEvent.type(
    screen.getByLabelText('Confirm new password'),
    'new-test-value',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save password' }));
  expect(
    await screen.findByText('The current password is incorrect.'),
  ).toBeVisible();
  expect(current).toHaveFocus();
});
