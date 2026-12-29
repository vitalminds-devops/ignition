// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { packRules } from '@casl/ability/extra';
import type { MongoAbility, RawRuleOf } from '@casl/ability';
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
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryProvider } from '@/components/query-provider';
import type { Session } from '@/features/auth/session';
import { createAbility } from '@/features/shell/navigation';
import { TutorialProvider } from '@/features/tutorials/tutorial-provider';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { AccountSettingsDialog } from './account-settings-dialog';
import { listSettings } from './settings-search';
import type { SettingsSection } from './settings-search';

setupRadixDom();
const route = vi.hoisted(() => ({ pathname: '/m' }));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ refresh: vi.fn() }),
}));

const tripRules: RawRuleOf<MongoAbility>[] = [
  { action: ['read', 'create'], subject: 'Checklist' },
  { action: ['read', 'create', 'update'], subject: 'CarWash' },
];
const assignedRule: RawRuleOf<MongoAbility> = {
  action: 'read',
  subject: 'Vehicle',
  conditions: { id: 'vehicle-1' },
};

beforeEach(() => {
  route.pathname = '/m';
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  localStorage.clear();
});

const onClose = vi.fn();

// No SidebarProvider: the Driver pages have no sidebar.
function show(
  section: SettingsSection,
  rules = [...tripRules, assignedRule],
): ReturnType<typeof userEvent.setup> {
  onClose.mockClear();
  const session: Session = {
    user: {
      id: 'user-1',
      username: 'sample.driver',
      role: 'DRIVER',
      firstName: 'Andres',
      middleName: null,
      lastName: 'Santos',
      jobTitle: null,
      department: null,
      mustChangePassword: false,
      driverId: 'driver-1',
      assignedVehicleId: 'vehicle-1',
    },
    csrfToken: 'csrf',
    rules: packRules(rules),
    counts: { expiringItems: 0, awaitingMyApproval: 0 },
  };
  render(
    <QueryProvider>
      <AbilityProvider value={createAbility(session.rules)}>
        <TutorialProvider userId={session.user.id}>
          <AccountSettingsDialog
            session={session}
            isOpen
            section={section}
            onSectionChange={vi.fn()}
            onClose={onClose}
            onCloseAutoFocus={vi.fn()}
          />
        </TutorialProvider>
      </AbilityProvider>
    </QueryProvider>,
  );
  return userEvent.setup();
}

// The Account panel stays mounted, hidden by CSS that jsdom doesn't load.
const textOf = (panel: string, role: string): (string | null)[] =>
  within(screen.getByRole('tabpanel', { name: panel }))
    .getAllByRole(role)
    .map((element) => element.textContent);

it('lists only a Driver’s own work', () => {
  show('access');

  expect(textOf('Your access', 'listitem')).toEqual([
    'Your tripsView and edit',
    'Your car washesView and edit',
    'Assigned vehicleView only',
  ]);
});

it('shows No access to a vehicle while none is assigned', () => {
  show('access', tripRules);

  expect(textOf('Your access', 'listitem')).toContain(
    'Assigned vehicleNo access',
  );
});

it('leaves job order approval out of Account', () => {
  show('account');

  expect(screen.getByText('Department')).toBeVisible();
  expect(screen.queryByText('Job order approval')).toBeNull();
});

it('offers only the theme under Appearance', () => {
  show('appearance');

  expect(screen.getAllByRole('radio')).toHaveLength(3);
  expect(screen.queryByRole('switch')).toBeNull();
});

it('has tours and the Outbox under Help, without office shortcuts', () => {
  show('help');

  expect(screen.getByRole('tab', { name: 'Help' })).toBeVisible();
  expect(textOf('Help', 'heading')).toEqual(['Tours', 'Outbox']);
  expect(screen.getByRole('link', { name: 'Open Outbox' })).toHaveAttribute(
    'href',
    '/m/outbox',
  );
});

it('just closes when the Outbox is the page behind the window', async () => {
  route.pathname = '/m/outbox';
  const user = show('help');
  await user.click(screen.getByRole('button', { name: 'Open Outbox' }));

  expect(onClose).toHaveBeenCalledOnce();
});

it('searches only what a Driver has', () => {
  const ability = createAbility(packRules(tripRules));
  const labels = listSettings(ability, true, true).map(({ label }) => label);

  expect(labels).toEqual([
    'Profile picture',
    'First name',
    'Middle name',
    'Last name',
    'Job title',
    'Username',
    'Role',
    'Department',
    'Password',
    'Theme',
    'Show tours again',
    'Entries on this phone',
    'Your trips',
    'Your car washes',
    'Assigned vehicle',
  ]);
});

it('keeps the draft when a save fails without signal', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    upload: vi.fn(),
  });
  // The browser knows it's offline, which pauses mutations by default.
  onlineManager.setOnline(false);
  const user = show('account');
  await user.type(screen.getByLabelText('First name'), ' Miguel');
  await user.click(screen.getByRole('button', { name: 'Save profile' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    /Unable to reach Ignition/,
  );
  expect(screen.getByLabelText('First name')).toHaveValue('Andres Miguel');
});

it('asks before Open Outbox loses a profile draft', async () => {
  const user = show('help');
  // The Account fields stay mounted behind the other sections.
  const { form } = screen.getByLabelText<HTMLInputElement>('First name');
  expect(form).not.toBeNull();
  await user.type(screen.getByLabelText('First name'), ' Miguel');
  await user.click(screen.getByRole('link', { name: 'Open Outbox' }));

  await waitFor(() =>
    expect(
      screen.getByRole('alertdialog', { name: 'Discard your changes?' }),
    ).toBeVisible(),
  );
});
