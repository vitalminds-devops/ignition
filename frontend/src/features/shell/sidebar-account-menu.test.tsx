// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { MongoAbility, RawRuleOf } from '@casl/ability';
import { packRules } from '@casl/ability/extra';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSX, ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryProvider } from '@/components/query-provider';
import type { Role, Session } from '@/features/auth/session';
import { outboxStore } from '@/features/outbox/outbox-store';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import { setupRadixDom } from '@/test/radix';
import { AuthenticatedShell } from './shell';

setupRadixDom();
const route = vi.hoisted(() => ({ pathname: '/vehicles', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.search),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const rules: RawRuleOf<MongoAbility>[] = [
  { action: 'read', subject: 'Vehicle' },
];

beforeEach(() => {
  route.pathname = '/vehicles';
  route.search = '';
  vi.spyOn(outboxStore, 'list').mockResolvedValue([]);
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

function show(
  role: Role = 'FLEET_OFFICER',
  children?: ReactNode,
): ReturnType<typeof userEvent.setup> & { goTo: (path: string) => void } {
  const session: Session = {
    user: {
      id: 'user-1',
      username: 'sample.officer',
      role,
      firstName: 'Juan',
      middleName: null,
      lastName: 'Dela Cruz',
      jobTitle: null,
      department: { id: 'department-1', name: 'Fleet office' },
      mustChangePassword: false,
      driverId: null,
      assignedVehicleId: null,
    },
    csrfToken: 'csrf',
    rules: packRules(rules),
    counts: { expiringItems: 0, awaitingMyApproval: 0 },
  };
  const tree = (): JSX.Element => (
    <QueryProvider>
      <AuthenticatedShell session={session}>{children}</AuthenticatedShell>
    </QueryProvider>
  );
  const { rerender } = render(tree());
  return {
    ...userEvent.setup(),
    goTo: (path) => {
      route.pathname = path;
      rerender(tree());
    },
  };
}

const accountButton = (): HTMLElement =>
  screen.getByRole('button', { name: /Account menu/ });

it('has one account menu, at the bottom of the sidebar', async () => {
  const user = show();

  expect(
    accountButton().closest('[data-slot="sidebar-footer"]'),
  ).not.toBeNull();
  expect(accountButton()).toHaveTextContent('Juan · Fleet Officer');
  await user.click(accountButton());
  expect(screen.getByRole('menu')).toHaveTextContent('sample.officer');
  expect(screen.getByRole('menu')).toHaveTextContent(
    'Juan Dela CruzFleet Officer · Fleet office',
  );
});

it('switches the theme without closing the menu', async () => {
  const user = show();
  await user.click(accountButton());
  await user.click(screen.getByRole('menuitemradio', { name: 'Dark theme' }));

  expect(document.documentElement).toHaveClass('dark');
  expect(
    screen.getByRole('menuitemradio', { name: 'Dark theme' }),
  ).toBeChecked();
});

it.each([
  ['Account settings', 'Profile'],
  ['Your access', 'Fleet'],
  ['Shortcuts and tours', 'Keyboard shortcuts'],
])('opens %s from the menu', async (item, heading) => {
  const user = show();
  await user.click(accountButton());
  await user.click(screen.getByRole('menuitem', { name: new RegExp(item) }));

  expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
});

it('returns focus to the account button when settings close', async () => {
  const user = show();
  await user.click(accountButton());
  await user.click(screen.getByRole('menuitem', { name: /Account settings/ }));
  await user.click(await screen.findByRole('button', { name: 'Close' }));

  await waitFor(() => expect(accountButton()).toHaveFocus());
});

it('opens settings with Ctrl+Shift+,', async () => {
  const user = show();
  await user.keyboard('{Control>}{Shift>}[Comma]{/Shift}{/Control}');

  expect(
    await screen.findByRole('dialog', { name: 'Account settings' }),
  ).toBeVisible();
});

it('does not open settings over another dialog', async () => {
  const user = show(
    'FLEET_OFFICER',
    <div role="dialog" data-state="open" aria-label="Edit vehicle" />,
  );
  await user.keyboard('{Control>}{Shift>}[Comma]{/Shift}{/Control}');

  expect(screen.queryByRole('dialog', { name: 'Account settings' })).toBeNull();
});

it('closes settings and drops the draft when the page changes', async () => {
  const user = show();
  await user.click(accountButton());
  await user.click(screen.getByRole('menuitem', { name: /Account settings/ }));
  await user.type(await screen.findByLabelText('First name'), ' Miguel');
  user.goTo('/drivers');

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await user.click(accountButton());
  await user.click(screen.getByRole('menuitem', { name: /Account settings/ }));
  expect(await screen.findByLabelText('First name')).toHaveValue('Juan');
});

it('does not open plate search over settings', async () => {
  const user = show();
  await user.keyboard('{Control>}{Shift>}[Comma]{/Shift}{/Control}');
  await screen.findByRole('dialog', { name: 'Account settings' });
  await user.keyboard('{Control>}k{/Control}');

  expect(screen.getAllByRole('dialog', { hidden: true })).toHaveLength(1);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await user.keyboard('{Control>}k{/Control}');
  expect(await screen.findByRole('dialog')).toBeVisible();
});

it('opens settings from the address, and cleans the address on close', async () => {
  route.pathname = '/dashboard';
  route.search = 'settings=account';
  const replaceState = vi.spyOn(window.history, 'replaceState');
  const user = show();
  expect(
    await screen.findByRole('dialog', { name: 'Account settings' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Close' }));

  expect(replaceState).toHaveBeenCalledWith(null, '', '/dashboard');
});

it('closes the account menu when its shortcut opens settings', async () => {
  const user = show();
  await user.click(accountButton());
  await user.keyboard('{Control>}{Shift>}[Comma]{/Shift}{/Control}');

  expect(
    await screen.findByRole('dialog', { name: 'Account settings' }),
  ).toBeVisible();
  expect(screen.queryByRole('menu', { hidden: true })).toBeNull();
});

it('does not open settings over another open menu', async () => {
  const user = show(
    'FLEET_OFFICER',
    <div role="menu" data-state="open" aria-label="Row actions" />,
  );
  await user.keyboard('{Control>}{Shift>}[Comma]{/Shift}{/Control}');

  expect(screen.queryByRole('dialog', { name: 'Account settings' })).toBeNull();
});

it('returns focus to the field the shortcut was pressed in', async () => {
  const user = show('FLEET_OFFICER', <input aria-label="Note" />);
  await user.click(screen.getByLabelText('Note'));
  await user.keyboard('{Control>}{Shift>}[Comma]{/Shift}{/Control}');
  await screen.findByRole('dialog', { name: 'Account settings' });
  await user.keyboard('{Escape}');

  await waitFor(() => expect(screen.getByLabelText('Note')).toHaveFocus());
});

it.each([
  ['Account settings', 'Profile'],
  ['Your access', 'Your work'],
  ['Help', 'Tours'],
])('opens %s for a Driver, from the header', async (item, heading) => {
  route.pathname = '/m';
  const user = show('DRIVER');
  await user.click(accountButton());
  await user.click(screen.getByRole('menuitem', { name: item }));

  expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(accountButton()).toHaveFocus());
});

it('shows a Driver how many of their own entries wait in the Outbox', async () => {
  route.pathname = '/m';
  const entry = (userId: string): QueuedEntry =>
    ({ userId, status: 'WAITING' }) as unknown as QueuedEntry;
  vi.mocked(outboxStore.list).mockResolvedValue([
    entry('user-1'),
    entry('user-1'),
    entry('someone-else'),
  ]);
  const user = show('DRIVER');
  await user.click(accountButton());

  expect(
    await screen.findByRole('menuitem', {
      name: 'Outbox 2 entries on this phone',
    }),
  ).toHaveAttribute('href', '/m/outbox');
});

it('shows no Outbox count when nothing waits', async () => {
  route.pathname = '/m';
  const user = show('DRIVER');
  await user.click(accountButton());
  await waitFor(() => expect(outboxStore.list).toHaveBeenCalled());

  expect(screen.getByRole('menuitem', { name: 'Outbox' })).toBeVisible();
});

it('has no keyboard shortcut for Drivers', async () => {
  route.pathname = '/m';
  const user = show('DRIVER');
  await user.click(accountButton());
  expect(screen.getByRole('menu')).not.toHaveTextContent('Ctrl');
  await user.keyboard('{Control>}{Shift>}[Comma]{/Shift}{/Control}');

  expect(screen.queryByRole('dialog')).toBeNull();
});

it('closes a Driver’s settings when the page changes', async () => {
  route.pathname = '/m';
  const user = show('DRIVER');
  await user.click(accountButton());
  await user.click(screen.getByRole('menuitem', { name: 'Account settings' }));
  await screen.findByRole('dialog', { name: 'Account settings' });
  user.goTo('/m/trips');

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
