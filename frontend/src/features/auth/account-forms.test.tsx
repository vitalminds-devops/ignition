// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { clearCachedPages } from '@/features/pwa/service-worker';
import { getBrowserApi } from '@/lib/api-client';
import { LoginForm } from './account-forms';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('@/features/pwa/service-worker', () => ({ clearCachedPages: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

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
