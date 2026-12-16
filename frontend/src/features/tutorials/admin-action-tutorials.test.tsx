// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryProvider } from '@/components/query-provider';
import type { Session } from '@/features/auth/session';
import type { LookupValue } from '@/features/lookups/api';
import { LookupsPage } from '@/features/lookups/lookups-page';
import { AuthenticatedShell } from '@/features/shell/shell';
import type { UserAccount } from '@/features/users/api';
import { UserActions, UserRowActions } from '@/features/users/user-actions';
import { AddUserDialog } from '@/features/users/user-form-dialog';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { TakeATourButton } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import { TutorialProvider, useTutorial } from './tutorial-provider';

// TC-45.2 and TC-45.4 (T-7.13): user, lookup, and sign out action tutorials.

setupRadixDom();
setupTutorialLayout();

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    promise: vi.fn((promise: Promise<unknown>) => ({ unwrap: () => promise })),
  },
}));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('@/features/pwa/service-worker', () => ({
  clearCachedPages: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/users',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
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
  canApproveJobOrders: false,
  mustChangePassword: false,
  driver: null,
};
const lookups: LookupValue[] = [
  {
    id: 'lookup-1',
    type: 'DEPARTMENT',
    name: 'Operations',
    isActive: true,
    sortOrder: 0,
  },
];

let request = vi.fn();
let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `admin-action-user-${userCount}`;
  request = vi.fn().mockResolvedValue({ data: [] });
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockImplementation((path: string) =>
      Promise.resolve({
        data: path.startsWith('/lookups') ? lookups : [],
        meta: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
      }),
    ),
    request,
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderWithTutorials(ui: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TutorialProvider userId={userId}>
        <TakeATourButton />
        {ui}
      </TutorialProvider>
    </QueryClientProvider>,
  );
}

const tip = (name: string) => screen.findByRole('dialog', { name });
const waitForNoTip = (name: string) =>
  waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull());

it('starts the Add user tutorial at the role, and Create login keeps its own', async () => {
  const user = userEvent.setup();
  renderWithTutorials(<AddUserDialog actorId="admin" csrfToken="csrf" />);
  await user.click(screen.getByRole('button', { name: 'Add user' }));

  expect(await tip('Choose the role')).toHaveTextContent('Step 1 of 4');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Choose the username')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('resets a password only from its own button, then starts the copy tutorial', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:user-detail');
  renderWithTutorials(
    <UserActions user={account} actorId="admin" csrfToken="csrf" />,
  );
  await user.click(screen.getByRole('button', { name: 'Reset password' }));

  expect(await tip('Check what resetting does')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Reset the password')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Reset the password');
  expect(request).not.toHaveBeenCalled();

  await user.click(
    screen.getByRole('button', { name: 'Reset and generate password' }),
  );
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe(`/users/${account.id}/reset-password`);
  expect(await tip('Copy the temporary password now')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Copy the temporary password now');
  expect(
    screen.getByRole('button', { name: 'Copy password' }),
  ).toBeInTheDocument();
});

it('deactivates from a row only through Deactivate user', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <UserRowActions user={account} actorId="admin" csrfToken="csrf" />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Actions for sample.officer' }),
  );
  await user.click(await screen.findByRole('menuitem', { name: 'Deactivate' }));

  expect(await tip('Check what deactivating does')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Check what deactivating does');
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Deactivate user' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe(`/users/${account.id}/deactivate`);
});

it('keeps a typed lookup name through the rename tutorial and its replay', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:lookups');
  renderWithTutorials(<LookupsPage csrfToken="csrf" />);
  await user.click(
    await screen.findByRole('button', { name: 'Rename Operations' }),
  );

  expect(await tip('Type the new name')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Type the new name');
  const name = screen.getByLabelText('Name for Operations');
  await user.clear(name);
  await user.type(name, 'Field operations');
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  expect(await tip('Type the new name')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(await screen.findByRole('button', { name: 'Done' }));
  await waitForNoTip('Save the name');

  expect(screen.getByLabelText('Name for Operations')).toHaveValue(
    'Field operations',
  );
  expect(request).not.toHaveBeenCalled();
});

it('switches a lookup value off only on Continue, then directly', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:lookups');
  renderWithTutorials(<LookupsPage csrfToken="csrf" />);
  const status = await screen.findByRole('switch', {
    name: 'Operations active',
  });

  await user.click(status);
  expect(await tip('Switch the value on or off')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0]).toEqual([
    '/lookups/lookup-1',
    { method: 'PATCH', json: { isActive: false }, csrfToken: 'csrf' },
  ]);

  await user.click(status);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(
    screen.queryByRole('dialog', { name: 'Switch the value on or off' }),
  ).toBeNull();
});

it('signs out from the account menu only on Continue', async () => {
  const user = userEvent.setup();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  render(
    <QueryProvider>
      <AuthenticatedShell session={officeSession()}>{null}</AuthenticatedShell>
    </QueryProvider>,
  );
  const menu = screen.getByRole('button', { name: /Account menu/ });
  await user.click(menu);
  await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));

  const signOutTip = await tip('Sign out of Ignition');
  expect(within(signOutTip).getByText(/shared computer/)).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe('/auth/logout');
  vi.unstubAllGlobals();
});

function officeSession(): Session {
  return {
    user: {
      id: userId,
      username: 'fleet.test',
      role: 'FLEET_OFFICER',
      firstName: 'Test',
      lastName: 'Officer',
      middleName: null,
      jobTitle: null,
      department: null,
      mustChangePassword: false,
      driverId: null,
      assignedVehicleId: null,
    },
    rules: [],
    counts: { expiringItems: 0, awaitingMyApproval: 0 },
    csrfToken: 'csrf',
  };
}

it('leaves Sign out out of the Take a tour menu', async () => {
  const user = userEvent.setup();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  markTutorialSeen(userId, 'page:demo');
  render(
    <QueryProvider>
      <AuthenticatedShell session={officeSession()}>
        <DemoPage />
      </AuthenticatedShell>
    </QueryProvider>,
  );
  // One page tutorial and no listed action, so Take a tour replays it directly.
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  expect(await tip('Look around')).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: 'Sign out' })).toBeNull();
  vi.unstubAllGlobals();
});

function DemoPage() {
  useTutorial({
    id: 'page:demo',
    label: 'This page',
    steps: [{ target: 'account-menu', title: 'Look around', body: '.' }],
  });
  return null;
}
