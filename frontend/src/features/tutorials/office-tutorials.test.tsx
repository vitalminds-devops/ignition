// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryProvider } from '@/components/query-provider';
import type { Session } from '@/features/auth/session';
import { AuthenticatedShell } from '@/features/shell/shell';
import { VehiclesList } from '@/features/vehicles/vehicles-list';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { setupTutorialLayout } from './test-utils';
import { isAnchorAvailable } from './tutorial-model';
import { TutorialProvider, useTutorial } from './tutorial-provider';

setupRadixDom();
setupTutorialLayout();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let isPhone = false;
let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `office-user-${userCount}`;
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(max-width: 767px)' && isPhone,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  const emptyPage = {
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  };
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockResolvedValue(emptyPage),
    request: vi.fn().mockResolvedValue({ data: [] }),
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  isPhone = false;
});

function NavigationTutorial() {
  useTutorial({
    id: 'page:navigation-demo',
    label: 'This page',
    steps: [{ target: 'navigation', title: 'Move between pages', body: '.' }],
  });
  return null;
}

function renderOfficeShell(): void {
  const session: Session = {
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
    csrfToken: 'test',
  };
  render(
    <QueryProvider>
      <AuthenticatedShell session={session}>
        <NavigationTutorial />
      </AuthenticatedShell>
    </QueryProvider>,
  );
}

it('points the navigation step at the sidebar on desktop', async () => {
  renderOfficeShell();
  expect(
    await screen.findByRole('dialog', { name: 'Move between pages' }),
  ).toBeInTheDocument();
  expect(isAnchorAvailable('navigation')).toBe(
    // The modal tip hides the rest of the page from the accessibility tree.
    screen.getByRole('navigation', { name: 'Office navigation', hidden: true }),
  );
});

it('points the navigation step at the menu button on narrow screens', async () => {
  isPhone = true;
  renderOfficeShell();
  expect(
    await screen.findByRole('dialog', { name: 'Move between pages' }),
  ).toBeInTheDocument();
  expect(isAnchorAvailable('navigation')).toBe(
    screen.getByRole('button', {
      name: 'Toggle office navigation',
      hidden: true,
    }),
  );
});

function renderVehicles(canCreate: boolean): void {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TutorialProvider userId={userId}>
        <VehiclesList
          canCreate={canCreate}
          canUpdate={canCreate}
          csrfToken="csrf"
        />
      </TutorialProvider>
    </QueryClientProvider>,
  );
}

it('starts the Vehicles tutorial at Register a vehicle for roles that can add one', async () => {
  renderVehicles(true);
  const tip = await screen.findByRole('dialog', { name: 'Register a vehicle' });
  expect(tip).toHaveTextContent('Step 1 of 3');
});

it('skips Register a vehicle for roles that cannot add one', async () => {
  renderVehicles(false);
  const tip = await screen.findByRole('dialog', {
    name: 'Switch between company and personal',
  });
  expect(tip).toHaveTextContent('Step 1 of 2');
});
