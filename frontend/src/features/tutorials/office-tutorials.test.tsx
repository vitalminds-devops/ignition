// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryProvider } from '@/components/query-provider';
import type { Session } from '@/features/auth/session';
import type { CarWash } from '@/features/car-washes/api';
import { CarWashDetail } from '@/features/car-washes/car-wash-detail';
import { FuelList } from '@/features/fuel/fuel-list';
import { JobOrdersList } from '@/features/job-orders/job-orders-list';
import { DirectoryList } from '@/features/maintenance-directory/directory-list';
import { AuthenticatedShell } from '@/features/shell/shell';
import { conditions, sources, units } from '@/features/spare-parts/api';
import type { SparePart } from '@/features/spare-parts/api';
import { PartDetail } from '@/features/spare-parts/part-detail';
import { PartsList } from '@/features/spare-parts/parts-list';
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

function renderWithTutorials(children: ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TutorialProvider userId={userId}>{children}</TutorialProvider>
    </QueryClientProvider>,
  );
}

it('starts the Fuel tutorial at Record a fuel purchase for roles that can add one', async () => {
  renderWithTutorials(<FuelList canCreate canUpdate csrfToken="csrf" />);
  const tip = await screen.findByRole('dialog', {
    name: 'Record a fuel purchase',
  });
  expect(tip).toHaveTextContent('Step 1 of 3');
});

it('skips Record a fuel purchase for roles that cannot add one', async () => {
  renderWithTutorials(
    <FuelList canCreate={false} canUpdate={false} csrfToken="csrf" />,
  );
  const tip = await screen.findByRole('dialog', { name: 'Narrow the list' });
  expect(tip).toHaveTextContent('Step 1 of 2');
});

it('shows the approval tabs step only to approvers', async () => {
  renderWithTutorials(<JobOrdersList canCreate canApprove csrfToken="csrf" />);
  expect(
    await screen.findByRole('dialog', { name: 'Create a job order' }),
  ).toHaveTextContent('Step 1 of 4');
});

it('skips the approval tabs step for non-approvers', async () => {
  renderWithTutorials(
    <JobOrdersList canCreate canApprove={false} csrfToken="csrf" />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Create a job order' }),
  ).toHaveTextContent('Step 1 of 3');
});

function carWash(id: string): CarWash {
  return {
    id,
    vehicle: {
      id: 'v1',
      plateNumber: 'ABC 1234',
      brand: 'Toyota',
      model: 'Hilux',
    },
    driver: { id: 'd1', name: 'Test Driver' },
    washDate: '2026-12-01',
    location: 'Motorpool',
    notes: null,
    photo: {
      id: 'f1',
      category: 'CAR_WASH_PHOTO',
      originalName: 'wash.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1,
      hasThumbnail: false,
    },
    createdBy: { id: 'u1', name: 'Test Officer' },
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
}

it('shares the car wash detail tutorial across records', async () => {
  vi.mocked(getBrowserApi().request).mockImplementation((url: string) =>
    Promise.resolve(carWash(url.split('/').pop() ?? '')),
  );
  const { unmount } = renderWithTutorials(
    <CarWashDetail initial={carWash('w1')} csrfToken="csrf" canUpdate />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Correct the record' }),
  ).toHaveTextContent('Step 1 of 2');
  unmount();

  renderWithTutorials(
    <CarWashDetail initial={carWash('w2')} csrfToken="csrf" canUpdate />,
  );
  expect(
    await screen.findByRole('heading', { name: /Car wash/ }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('skips Register a vehicle for roles that cannot add one', async () => {
  renderVehicles(false);
  const tip = await screen.findByRole('dialog', {
    name: 'Switch between company and personal',
  });
  expect(tip).toHaveTextContent('Step 1 of 2');
});

it('starts the Spare parts tutorial at Add a spare part on an empty list', async () => {
  renderWithTutorials(
    <PartsList csrfToken="csrf" canCreate canEdit canRecord />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Add a spare part' }),
  ).toHaveTextContent('Step 1 of 2');
});

it('starts the Spare parts tutorial at Find a part for read-only roles', async () => {
  renderWithTutorials(
    <PartsList
      csrfToken="csrf"
      canCreate={false}
      canEdit={false}
      canRecord={false}
    />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Find a part' }),
  ).toHaveTextContent('Step 1 of 1');
});

function sparePart(id: string): SparePart {
  return {
    id,
    code: 'SP-001',
    name: 'Oil filter',
    unit: Object.keys(units)[0] as SparePart['unit'],
    source: Object.keys(sources)[0] as SparePart['source'],
    condition: Object.keys(conditions)[0] as SparePart['condition'],
    minimumStock: '2',
    currentStock: '5',
    isLowStock: false,
    lastUnitPrice: null,
    defaultVendor: null,
    remarks: null,
    isActive: true,
  };
}

it('shares the spare part detail tutorial across records', async () => {
  vi.mocked(getBrowserApi().request).mockImplementation((url: string) =>
    Promise.resolve(sparePart(url.split('/').pop() ?? '')),
  );
  const { unmount } = renderWithTutorials(
    <PartDetail id="p1" csrfToken="csrf" canEdit canRecord />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Correct the details' }),
  ).toHaveTextContent('Step 1 of 4');
  unmount();

  renderWithTutorials(
    <PartDetail id="p2" csrfToken="csrf" canEdit canRecord />,
  );
  expect(
    await screen.findByRole('heading', { name: 'Oil filter' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('skips the spare part actions for read-only roles', async () => {
  vi.mocked(getBrowserApi().request).mockResolvedValue(sparePart('p1'));
  renderWithTutorials(
    <PartDetail id="p1" csrfToken="csrf" canEdit={false} canRecord={false} />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Check the stock' }),
  ).toHaveTextContent('Step 1 of 2');
});

it('starts the Vendors tutorial at Add a vendor for managers', async () => {
  renderWithTutorials(
    <DirectoryList directory="vendors" canManage csrfToken="csrf" />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Add a vendor' }),
  ).toHaveTextContent('Step 1 of 2');
});

it('starts the Mechanics tutorial at Find a mechanic for read-only roles', async () => {
  renderWithTutorials(
    <DirectoryList directory="mechanics" canManage={false} csrfToken="csrf" />,
  );
  expect(
    await screen.findByRole('dialog', { name: 'Find a mechanic' }),
  ).toHaveTextContent('Step 1 of 1');
});
