// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { packRules } from '@casl/ability/extra';
import type { MongoAbility, RawRuleOf } from '@casl/ability';
import { AbilityProvider } from '@casl/react';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { JSX, ReactNode } from 'react';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryProvider } from '@/components/query-provider';
import { SidebarProvider } from '@/components/ui/sidebar';
import type { Session } from '@/features/auth/session';
import { createAbility } from '@/features/shell/navigation';
import {
  hasSeenTutorial,
  markTutorialSeen,
} from '@/features/tutorials/tutorial-memory';
import { TutorialProvider } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { canReload } from '@/test/can-reload';
import { setupRadixDom } from '@/test/radix';
import { AccountSettingsDialog } from './account-settings-dialog';
import type { SettingsSection } from './settings-search';

setupRadixDom();
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const rules: RawRuleOf<MongoAbility>[] = [
  { action: ['read', 'update'], subject: 'Vehicle' },
];
const session: Session = {
  user: {
    id: 'user-1',
    username: 'sample.officer',
    role: 'FLEET_OFFICER',
    firstName: 'Juan',
    middleName: null,
    lastName: 'Dela Cruz',
    jobTitle: 'Fleet Officer',
    department: { id: 'department-1', name: 'Fleet office' },
    mustChangePassword: false,
    driverId: null,
    assignedVehicleId: null,
  },
  csrfToken: 'csrf',
  rules: packRules(rules),
  counts: { expiringItems: 0, awaitingMyApproval: 0 },
};
const request = vi.fn();
let isPhone = false;

beforeEach(() => {
  isPhone = false;
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: isPhone && query === '(max-width: 767px)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  request.mockResolvedValue({});
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

function Harness({
  initialSection,
  children,
}: {
  initialSection: SettingsSection;
  children?: ReactNode;
}): JSX.Element {
  const [isOpen, setIsOpen] = useState(true);
  const [section, setSection] = useState(initialSection);
  return (
    <>
      <button onClick={() => setIsOpen(true)}>Reopen</button>
      {children}
      <AccountSettingsDialog
        session={session}
        isOpen={isOpen}
        section={section}
        onSectionChange={setSection}
        onClose={() => setIsOpen(false)}
        onCloseAutoFocus={() => undefined}
      />
    </>
  );
}

function show(
  initialSection: SettingsSection = 'account',
  children?: ReactNode,
): ReturnType<typeof userEvent.setup> {
  render(
    <QueryProvider>
      <AbilityProvider value={createAbility(session.rules)}>
        <TutorialProvider userId={session.user.id}>
          <SidebarProvider>
            <Harness initialSection={initialSection}>{children}</Harness>
          </SidebarProvider>
        </TutorialProvider>
      </AbilityProvider>
    </QueryProvider>,
  );
  return userEvent.setup();
}

const settingsWindow = (): HTMLElement =>
  screen.getByRole('dialog', { name: 'Account settings' });
const firstName = (): HTMLElement =>
  within(settingsWindow()).getByRole('textbox', { name: 'First name' });
const openSection = (name: string): Promise<void> =>
  userEvent.click(screen.getByRole('tab', { name }));

it('saves only the changed name', async () => {
  const user = show();
  await user.clear(firstName());
  await user.type(firstName(), 'Maria');
  await user.click(screen.getByRole('button', { name: 'Save profile' }));

  await waitFor(() =>
    expect(request).toHaveBeenCalledExactlyOnceWith('/auth/profile', {
      method: 'PATCH',
      csrfToken: 'csrf',
      json: { firstName: 'Maria' },
    }),
  );
  expect(toast.success).toHaveBeenCalledWith('Profile saved.');
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull(),
  );
});

it('keeps a draft and its save bar across sections', async () => {
  const user = show();
  await user.type(firstName(), ' Miguel');
  await openSection('Appearance');

  expect(screen.getByRole('button', { name: 'Save profile' })).toBeVisible();
  await openSection('Account');
  expect(firstName()).toHaveValue('Juan Miguel');
});

it('opens Account and focuses the field when a save from another section fails', async () => {
  const user = show();
  await user.clear(firstName());
  await openSection('Appearance');
  await user.click(screen.getByRole('button', { name: 'Save profile' }));

  await waitFor(() => expect(firstName()).toHaveFocus());
  expect(firstName()).toBeInvalid();
  expect(request).not.toHaveBeenCalled();
});

it('puts an API error on its field', async () => {
  request.mockRejectedValue(
    new ApiError(400, {
      code: 'VALIDATION_FAILED',
      message: 'Invalid',
      details: [{ field: 'lastName', message: 'This last name is too long.' }],
    }),
  );
  const user = show();
  await user.type(firstName(), ' Miguel');
  await openSection('Appearance');
  await user.click(screen.getByRole('button', { name: 'Save profile' }));

  expect(await screen.findByText('This last name is too long.')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Last name' })).toHaveFocus();
  expect(firstName()).toHaveValue('Juan Miguel');
});

it('shows a failed save next to the Save button', async () => {
  request.mockRejectedValue(new Error('offline'));
  const user = show();
  await user.type(firstName(), ' Miguel');
  await user.click(screen.getByRole('button', { name: 'Save profile' }));

  const saveBar = screen.getByRole('button', {
    name: 'Save profile',
  }).parentElement;
  await waitFor(() =>
    expect(saveBar).toHaveTextContent(/Unable to reach Ignition/),
  );
  expect(screen.getAllByRole('alert')).toHaveLength(1);
});

it('asks before closing with changes, and Escape on the question keeps them', async () => {
  const user = show();
  await user.type(firstName(), ' Miguel');
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await screen.findByRole('alertdialog', { name: 'Discard your changes?' });
  await user.keyboard('{Escape}');

  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(firstName()).toHaveValue('Juan Miguel');
});

it('shows the saved values when reopened after Discard changes', async () => {
  const user = show();
  await user.type(firstName(), ' Miguel');
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(
    await screen.findByRole('button', { name: 'Discard changes' }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await user.click(screen.getByRole('button', { name: 'Reopen' }));

  expect(firstName()).toHaveValue('Juan');
});

it('puts the saved values back with Discard', async () => {
  const user = show();
  await user.type(firstName(), ' Miguel');
  await user.click(screen.getByRole('button', { name: 'Discard' }));

  expect(firstName()).toHaveValue('Juan');
  expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull();
});

it('jumps to a setting from search', async () => {
  const user = show();
  await user.type(screen.getByRole('searchbox'), 'tours again');
  await user.click(screen.getByRole('button', { name: /Show tours again/ }));

  expect(
    screen.getByRole('tab', { name: 'Shortcuts and tours' }),
  ).toHaveAttribute('aria-selected', 'true');
  expect(document.activeElement).toHaveTextContent(/^Show tours again/);
});

it('says when no setting matches', async () => {
  const user = show();
  await user.type(screen.getByRole('searchbox'), 'zzz');

  expect(screen.getByText('No settings match your search.')).toBeVisible();
});

it('shows what the person can do', () => {
  show('access');

  expect(screen.getByText('Vehicles').closest('li')).toHaveTextContent(
    'View and edit',
  );
  expect(screen.getByText('Vendors').closest('li')).toHaveTextContent(
    'No access',
  );
});

it('hides the sidebar switch on phones', () => {
  isPhone = true;
  show('appearance');

  expect(screen.getByRole('radio', { name: 'Light' })).toBeInTheDocument();
  expect(screen.queryByRole('switch')).toBeNull();
});

it('resets the tours', async () => {
  markTutorialSeen(session.user.id, 'page:vehicles');
  const user = show('help');
  await user.click(screen.getByRole('button', { name: 'Reset tours' }));

  expect(hasSeenTutorial(session.user.id, 'page:vehicles')).toBe(false);
  expect(toast.success).toHaveBeenCalledWith('Tours will show again.');
});

it('clears the search with Escape before closing', async () => {
  const user = show();
  const search = screen.getByRole('searchbox');
  await user.type(search, 'theme{Escape}');

  expect(search).toHaveValue('');
  expect(settingsWindow()).toBeVisible();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('moves between sections with left and right on phones', async () => {
  isPhone = true;
  const user = show();
  await user.click(screen.getByRole('tab', { name: 'Account' }));
  await user.keyboard('{ArrowRight}');

  expect(screen.getByRole('tab', { name: 'Your access' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

it('warns before a reload loses profile changes, not after a save (TC-UI-12)', async () => {
  const user = show();
  await user.type(firstName(), ' Miguel');
  expect(canReload()).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Save profile' }));

  await waitFor(() => expect(canReload()).toBe(true));
  expect(firstName()).toHaveValue('Juan Miguel');
});

it('sends a cleared optional field as null, and nothing without a change (TC-UI-10)', async () => {
  const user = show();
  await user.type(firstName(), '{Enter}');
  expect(request).not.toHaveBeenCalled();
  await user.clear(screen.getByRole('textbox', { name: /^Job title/ }));
  await user.click(screen.getByRole('button', { name: 'Save profile' }));

  await waitFor(() =>
    expect(request).toHaveBeenCalledExactlyOnceWith('/auth/profile', {
      method: 'PATCH',
      csrfToken: 'csrf',
      json: { jobTitle: null },
    }),
  );
});
