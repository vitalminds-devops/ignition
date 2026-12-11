// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { createMongoAbility } from '@casl/ability';
import type { MongoAbility, RawRuleOf } from '@casl/ability';
import { packRules } from '@casl/ability/extra';
import { AbilityProvider } from '@casl/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SidebarProvider } from '@/components/ui/sidebar';
import { QueryProvider } from '@/components/query-provider';
import type { Session } from '@/features/auth/session';
import { AuthenticatedShell, OfficeNavigation } from './shell';
import { createAbility } from './navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/m' }));
vi.stubGlobal(
  'matchMedia',
  vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
);
afterEach(cleanup);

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

it('shows Driver tabs and keeps the office sidebar out of the phone shell', () => {
  const session: Session = {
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
  render(
    <QueryProvider>
      <AuthenticatedShell session={session}>Home content</AuthenticatedShell>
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
