// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { clearCachedPages } from '@/features/pwa/service-worker';
import { getBrowserApi } from '@/lib/api-client';
import { LoginForm, PasswordForm, ProfileForm } from './account-forms';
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
/** False when the browser would show its own warning. */
const canReload = () =>
  fireEvent(window, new Event('beforeunload', { cancelable: true }));

it('warns before unsaved profile changes are lost, not after a save (TC-UI-12)', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    request: vi.fn().mockResolvedValue({}),
    list: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProfileForm session={session} />
    </QueryClientProvider>,
  );
  await userEvent.type(screen.getByLabelText('First name'), 'er');
  expect(canReload()).toBe(false);
  await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  await vi.waitFor(() => expect(canReload()).toBe(true));
  expect(screen.getByLabelText('First name')).toHaveValue('Tester');
});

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
  expect(canReload()).toBe(false);
  await userEvent.type(screen.getByLabelText('New password'), 'new-test-value');
  await userEvent.type(
    screen.getByLabelText('Confirm new password'),
    'new-test-value',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save password' }));
  await vi.waitFor(() => expect(assign).toHaveBeenCalled());
  expect(canReload()).toBe(true);
});
