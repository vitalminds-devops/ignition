// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuditLog } from '@/features/audit/audit-log';
import { PasswordForm, ProfileForm } from '@/features/auth/account-forms';
import type { Session } from '@/features/auth/session';
import { LookupsPage } from '@/features/lookups/lookups-page';
import type { SystemSettings } from '@/features/settings/api';
import { SettingsPage } from '@/features/settings/settings-form';
import type { UserAccount } from '@/features/users/api';
import { UserDetails } from '@/features/users/user-details';
import { UsersList } from '@/features/users/users-list';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { TutorialReplayLink } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { TutorialProvider } from './tutorial-provider';

// TC-44.2 (T-7.7) and TC-44.6: administration and account page tutorials.

setupRadixDom();
setupTutorialLayout();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('@/features/pwa/service-worker', () => ({ clearCachedPages: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/users',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let userCount = 0;
let userId = '';
const request = vi.fn();
beforeEach(() => {
  userCount += 1;
  userId = `admin-user-${userCount}`;
  request.mockResolvedValue({ data: [] });
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    }),
    request,
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

function renderWithTutorials(children: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TutorialProvider userId={userId}>{children}</TutorialProvider>
    </QueryClientProvider>,
  );
}

function session(mustChangePassword: boolean): Session {
  return {
    user: {
      id: userId,
      username: 'sample.driver',
      role: 'DRIVER',
      firstName: 'Sample',
      lastName: 'Driver',
      middleName: null,
      jobTitle: null,
      department: null,
      mustChangePassword,
      driverId: null,
      assignedVehicleId: null,
    },
    rules: [],
    counts: { expiringItems: 0, awaitingMyApproval: 0 },
    csrfToken: 'csrf',
  };
}

it('starts the Users tutorial at Add a user', async () => {
  renderWithTutorials(<UsersList actorId="admin" csrfToken="csrf" />);
  expect(
    await screen.findByRole('dialog', { name: 'Add a user' }),
  ).toHaveTextContent('Step 1 of 2');
});

it('starts the user detail tutorial at Reset the password once the user loads', async () => {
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
  request.mockResolvedValue(account);
  renderWithTutorials(
    <UserDetails userId={account.id} actorId="admin" csrfToken="csrf" />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Reset the password' }),
  ).toHaveTextContent('Step 1 of 4');
});

it('skips Sort A–Z on an empty lookup list', async () => {
  renderWithTutorials(<LookupsPage csrfToken="csrf" />);
  expect(
    await screen.findByRole('dialog', { name: 'Pick a list' }),
  ).toHaveTextContent('Step 1 of 2');
});

it('starts the Settings tutorial once the settings load', async () => {
  const settings: SystemSettings = {
    reminderWindowDays: 30,
    reminderSendTime: '07:00',
    lastReminderRun: null,
  };
  request.mockResolvedValue(settings);
  renderWithTutorials(<SettingsPage csrfToken="csrf" />);
  expect(
    await screen.findByRole('dialog', { name: 'Set the reminders' }),
  ).toHaveTextContent('Step 1 of 3');
});

it('keeps the audit entries step while the log is loading', async () => {
  request.mockReturnValue(new Promise(() => {}));
  renderWithTutorials(<AuditLog />);
  expect(
    await screen.findByRole('dialog', { name: 'Narrow the entries' }),
  ).toHaveTextContent('Step 1 of 2');
});

it('starts the Profile tutorial at Update your name', async () => {
  // The page puts the Person anchor on the card around the form.
  renderWithTutorials(
    <div data-tour="profile-person">
      <ProfileForm session={session(false)} />
    </div>,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Update your name' }),
  ).toBeInTheDocument();
});

it('lets a required password change dismiss its tutorial, fill the form, and replay it', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <>
      <PasswordForm session={session(true)} />
      <TutorialReplayLink id="page:change-password" />
    </>,
  );
  const tip = await screen.findByRole('dialog', {
    name: 'Enter your current password',
  });
  expect(tip).toHaveTextContent('Step 1 of 3');

  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  const current = screen.getByLabelText('Current password');
  await user.type(current, 'temporary-pass');
  expect(current).toHaveValue('temporary-pass');

  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  expect(
    await screen.findByRole('dialog', { name: 'Enter your current password' }),
  ).toHaveTextContent('Step 1 of 3');
  expect(current).toHaveValue('temporary-pass');
});
