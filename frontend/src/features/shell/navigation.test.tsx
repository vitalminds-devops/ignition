// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { createMongoAbility } from '@casl/ability';
import type { MongoAbility, RawRuleOf } from '@casl/ability';
import { packRules } from '@casl/ability/extra';
import { AbilityProvider } from '@casl/react';
import { onlineManager } from '@tanstack/react-query';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { SidebarProvider } from '@/components/ui/sidebar';
import { UnsavedChanges } from '@/components/forms/unsaved-changes';
import { QueryProvider } from '@/components/query-provider';
import type { Session } from '@/features/auth/session';
import { getBrowserApi } from '@/lib/api-client';
import { canReload } from '@/test/can-reload';
import { countUnsentEntries } from '@/features/outbox/unsent-entries-dialog';
import { markTutorialSeen } from '@/features/tutorials/tutorial-memory';
import { AuthenticatedShell, OfficeNavigation } from './shell';
import { createAbility } from './navigation';

vi.mock('@/features/outbox/unsent-entries-dialog', async (load) => ({
  ...(await load<typeof import('@/features/outbox/unsent-entries-dialog')>()),
  countUnsentEntries: vi.fn(),
}));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/m',
  useSearchParams: () => new URLSearchParams(),
}));
vi.stubGlobal(
  'matchMedia',
  vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
);
vi.stubGlobal(
  'ResizeObserver',
  vi.fn(function mockResizeObserver() {
    return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
  }),
);
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.clearAllMocks();
});

const counts = { expiringItems: 2, awaitingMyApproval: 3 };

it.each([
  {
    role: 'Admin',
    allowed: ['Dashboard', 'FuelEntry', 'JobOrder', 'SparePart', 'User'],
    visible: ['Dashboard', 'Fuel', 'Job orders', 'Spare parts', 'Users'],
    hidden: ['Vendors', 'Awaiting my approval'],
  },
  {
    role: 'Fleet Officer',
    allowed: ['Dashboard', 'FuelEntry'],
    visible: ['Dashboard', 'Fuel'],
    hidden: ['Job orders', 'Spare parts', 'Users'],
  },
  {
    role: 'Maintenance Officer',
    allowed: ['Dashboard', 'JobOrder', 'SparePart'],
    visible: ['Dashboard', 'Job orders', 'Spare parts'],
    hidden: ['Fuel', 'Users'],
  },
  {
    role: 'Viewer',
    allowed: ['Dashboard', 'FuelEntry', 'JobOrder'],
    visible: ['Dashboard', 'Fuel', 'Job orders'],
    hidden: ['Users', 'Awaiting my approval'],
  },
])(
  'filters the office links for $role using the session grants',
  ({ allowed, visible, hidden }) => {
    const rules = packRules<RawRuleOf<MongoAbility>>([
      { action: 'read', subject: allowed },
      ...(allowed.includes('User')
        ? [{ action: 'manage', subject: 'User' }]
        : []),
    ]);
    render(
      <AbilityProvider value={createAbility(rules)}>
        <SidebarProvider>
          <OfficeNavigation counts={counts} pathname="/dashboard" />
        </SidebarProvider>
      </AbilityProvider>,
    );
    const nav = within(
      screen.getByRole('navigation', { name: 'Office navigation' }),
    );
    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual(
      visible,
    );
    expect(hidden.every((name) => !nav.queryByRole('link', { name }))).toBe(
      true,
    );
  },
);

it('uses the approval grant to show the approval count', () => {
  const ability = createMongoAbility([
    { action: 'approve', subject: 'JobOrder' },
    {
      action: 'approve',
      subject: 'JobOrder',
      inverted: true,
      conditions: { submittedById: 'me' },
    },
  ]);
  render(
    <AbilityProvider value={ability}>
      <SidebarProvider>
        <OfficeNavigation counts={counts} pathname="/dashboard" />
      </SidebarProvider>
    </AbilityProvider>,
  );
  expect(
    screen.getByRole('link', { name: /Awaiting my approval.*3/ }),
  ).toBeVisible();
});

const driverSession: Session = {
  user: {
    id: 'driver',
    username: 'driver.test',
    role: 'DRIVER',
    firstName: 'Test',
    lastName: 'Driver',
    middleName: null,
    jobTitle: null,
    department: null,
    mustChangePassword: false,
    driverId: null,
    assignedVehicleId: null,
  },
  rules: [],
  counts,
  csrfToken: 'test',
};

it('shows Driver tabs and keeps the office sidebar out of the phone shell', () => {
  render(
    <QueryProvider>
      <AuthenticatedShell session={driverSession}>
        Home content
      </AuthenticatedShell>
    </QueryProvider>,
  );
  const nav = within(
    screen.getByRole('navigation', { name: 'Driver navigation' }),
  );
  expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Home',
    'Trips',
    'Wash',
    'My vehicle',
  ]);
  expect(
    screen.queryByRole('navigation', { name: 'Office navigation' }),
  ).toBeNull();
});

it('still warns before a reload when sign-out does not go through (TC-UI-12)', async () => {
  markTutorialSeen('driver', 'action:account.sign-out');
  vi.mocked(countUnsentEntries).mockResolvedValue(1);
  const request = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  render(
    <QueryProvider>
      <AuthenticatedShell session={driverSession}>
        <UnsavedChanges when />
      </AuthenticatedShell>
    </QueryProvider>,
  );
  const press = async (name: string | RegExp) =>
    userEvent.click(await screen.findByRole('button', { name }));
  const signOut = async () => {
    await press(/Account menu/);
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Sign out' }),
    );
    await press('Discard changes');
  };
  await signOut();
  await press('Stay signed in');
  expect(canReload()).toBe(false);

  await signOut();
  await press('Sign out');
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  expect(canReload()).toBe(false);
});

it('says so when there is no signal to sign out, and does not sign out later (#432)', async () => {
  markTutorialSeen('driver', 'action:account.sign-out');
  vi.mocked(countUnsentEntries).mockResolvedValue(0);
  const request = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  onlineManager.setOnline(false);
  render(
    <QueryProvider>
      <AuthenticatedShell session={driverSession}>Home</AuthenticatedShell>
    </QueryProvider>,
  );
  const openMenu = () =>
    userEvent.click(screen.getByRole('button', { name: /Account menu/ }));
  await openMenu();
  await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'Unable to sign out.',
      expect.anything(),
    ),
  );
  request.mockClear();
  onlineManager.setOnline(true);
  await openMenu();
  expect(
    screen.getByRole('menuitem', { name: 'Sign out' }),
  ).not.toHaveAttribute('aria-disabled');
  expect(request).not.toHaveBeenCalled();
});
