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
import type { Assignment } from '@/features/assignments/api';
import { AssignDialog } from '@/features/assignments/assign-dialog';
import { ReleaseDialog } from '@/features/assignments/release-dialog';
import { complianceKeys } from '@/features/compliance/api';
import type { CompliancePeriod } from '@/features/compliance/api';
import { ComplianceTab } from '@/features/compliance/compliance-tab';
import {
  DriverActions,
  DriverStatusDialog,
} from '@/features/drivers/driver-actions';
import { AddDriverDialog } from '@/features/drivers/driver-form-dialog';
import { driverKeys } from '@/features/drivers/api';
import { LicenseHistory } from '@/features/drivers/license-history';
import { currentLicense, fullDriver } from '@/features/drivers/test-fixtures';
import { AddUserDialog } from '@/features/users/user-form-dialog';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { TakeATourButton } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { hasSeenTutorial, markTutorialSeen } from './tutorial-memory';
import { isAnchorAvailable } from './tutorial-model';
import { TutorialProvider } from './tutorial-provider';

// TC-45.2 and TC-45.4 (T-7.9): compliance, driver, and assignment action tutorials.

setupRadixDom();
setupTutorialLayout();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('@/lib/env', () => ({
  getPublicEnv: () => ({ NEXT_PUBLIC_API_URL: '/api/v1' }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const emptyPage = {
  data: [],
  meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
};
let request = vi.fn();
let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `action-user-${userCount}`;
  request = vi.fn().mockResolvedValue({});
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockResolvedValue(emptyPage),
    request,
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderWithTutorials(ui: ReactNode, client = new QueryClient()) {
  const tree = (content: ReactNode) => (
    <QueryClientProvider client={client}>
      <TutorialProvider userId={userId}>
        <TakeATourButton />
        {content}
      </TutorialProvider>
    </QueryClientProvider>
  );
  const view = render(tree(ui));
  return { rerender: (next: ReactNode) => view.rerender(tree(next)) };
}

const tip = (name: string) => screen.findByRole('dialog', { name });
const waitForNoTip = (name: string) =>
  waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull());

function period(
  type: CompliancePeriod['type'],
  documentId: string,
): CompliancePeriod {
  return {
    id: 'period-' + documentId,
    vehicleId: 'vehicle',
    type,
    referenceNumber: 'REF-' + documentId,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    status: 'ACTIVE',
    coverage: 'ACTIVE',
    document: {
      id: documentId,
      originalName: documentId + '.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 100,
    },
    crDocument:
      type === 'REGISTRATION'
        ? {
            id: documentId + '-cr',
            originalName: documentId + '-cr.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 100,
          }
        : null,
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
  };
}

function renderCompliance() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(complianceKeys.periods('vehicle'), {
    pages: [
      {
        data: [period('REGISTRATION', 'or-cr'), period('INSURANCE', 'policy')],
        meta: { totalPages: 1 },
      },
    ],
    pageParams: [1],
  });
  client.setQueryData(
    complianceKeys.latestPeriod('vehicle', 'REGISTRATION'),
    period('REGISTRATION', 'or-cr'),
  );
  renderWithTutorials(
    <ComplianceTab
      vehicleId="vehicle"
      csrfToken="csrf"
      isDisposed={false}
      hasTopLoad={false}
      permissions={{ canCreate: true, canUpdate: true, canVoid: true }}
    />,
    client,
  );
  return {
    registration: within(screen.getByRole('region', { name: 'Registration' })),
    insurance: within(screen.getByRole('region', { name: 'Insurance' })),
  };
}

it('teaches Add period once and keeps the typed number through a replay', async () => {
  const user = userEvent.setup();
  const { registration } = renderCompliance();
  await user.click(
    registration.getByRole('button', { name: 'Add registration period' }),
  );

  expect(await tip('Enter the registration number')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Enter the registration number');
  await user.type(screen.getByLabelText('Registration number'), '123456789');
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Add the period');

  expect(screen.getByLabelText('Registration number')).toHaveValue('123456789');
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.click(screen.getByRole('button', { name: 'Discard changes' }));
  await user.click(
    registration.getByRole('button', { name: 'Add registration period' }),
  );
  expect(
    await screen.findByRole('dialog', { name: 'Add registration period' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('dialog', { name: 'Enter the registration number' }),
  ).toBeNull();
});

it('voids a period only from Void period after its tutorial', async () => {
  const user = userEvent.setup();
  const { insurance } = renderCompliance();
  await user.click(insurance.getByRole('button', { name: 'Void' }));

  expect(await tip('Say why you’re voiding it')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Void the period');
  expect(request).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Reason'), 'Wrong vehicle');
  await user.click(screen.getByRole('button', { name: 'Void period' }));

  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe(
    '/compliance-periods/period-policy/void',
  );
});

it('downloads the clicked row’s file after the first Download tip', async () => {
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  const user = userEvent.setup();
  const { registration } = renderCompliance();
  // The OR link and the insurance row register too, so this proves the click's own file wins.
  await user.click(registration.getByRole('link', { name: 'Download CR' }));

  expect(await tip('Download the original')).toBeInTheDocument();
  expect(assign).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));

  await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
  expect(assign).toHaveBeenCalledWith('/api/v1/files/or-cr-cr');
});

it('replays Download from Take a tour without downloading', async () => {
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  markTutorialSeen(userId, 'action:document.download');
  const user = userEvent.setup();
  renderCompliance();
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));

  expect(await tip('Download the original')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Download the original');
  expect(assign).not.toHaveBeenCalled();
});

it('keeps a new driver’s name through the New driver tutorial', async () => {
  const user = userEvent.setup();
  renderWithTutorials(<AddDriverDialog csrfToken="csrf" />);
  await user.click(screen.getByRole('button', { name: 'New driver' }));

  expect(await tip('Fill in both tabs')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Fill in both tabs');
  await user.type(screen.getByLabelText('First name'), 'Pedro');
  await user.click(screen.getByRole('tab', { name: 'License' }));
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));

  expect(await tip('Complete this tab')).toBeInTheDocument();
  expect(isAnchorAvailable('driver-fields')).toBe(
    screen.getByRole('tabpanel', { name: 'License', hidden: true }),
  );
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Complete this tab');
  await user.click(screen.getByRole('tab', { name: 'Person' }));
  expect(screen.getByLabelText('First name')).toHaveValue('Pedro');
  expect(request).not.toHaveBeenCalled();
});

it('keeps Anonymize driver disabled after its tutorial until the last name is typed', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <DriverActions
      driver={{ ...fullDriver, isActive: false }}
      csrfToken="csrf"
      permissions={{ canUpdate: true, canAnonymize: true }}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'More actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Anonymize' }));

  expect(await tip('Type the last name to confirm')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Anonymize the driver');
  const confirm = screen.getByRole('button', { name: 'Anonymize driver' });
  expect(confirm).toBeDisabled();
  await user.type(screen.getByLabelText(/Type the last name/), 'Cruz');
  expect(confirm).toBeEnabled();
  expect(request).not.toHaveBeenCalled();
});

it('deactivates a driver only from Deactivate driver after its tutorial', async () => {
  const user = userEvent.setup();
  request.mockResolvedValue({ ...fullDriver, isActive: false });
  renderWithTutorials(
    <DriverActions
      driver={fullDriver}
      csrfToken="csrf"
      permissions={{ canUpdate: true, canAnonymize: false }}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'More actions' }));
  await user.click(screen.getByRole('menuitem', { name: 'Deactivate' }));

  expect(await tip('Check what deactivating does')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Deactivate the driver');
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Deactivate driver' }));

  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe('/drivers/driver-1/deactivate');
});

it('starts Create login only for a driver’s login; Add user has its own (T-7.13)', async () => {
  const user = userEvent.setup();
  const driver = {
    id: 'driver-1',
    firstName: 'Juan',
    middleName: null,
    lastName: 'Cruz',
  };
  renderWithTutorials(
    <>
      <AddUserDialog actorId="admin" csrfToken="csrf" />
      <AddUserDialog
        actorId="admin"
        csrfToken="csrf"
        driver={driver}
        trigger={<button>Create login</button>}
      />
    </>,
  );
  await user.click(screen.getByRole('button', { name: 'Add user' }));
  expect(await tip('Choose the role')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  expect(
    await screen.findByRole('dialog', { name: 'Add user' }),
  ).toBeInTheDocument();
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'Create login' }));

  expect(await tip('Choose the username')).toBeInTheDocument();
});

it('shares one tutorial across Assign and Transfer and keeps the note', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <AssignDialog
      csrfToken="csrf"
      driver={{ id: 'driver-1', label: 'Juan D. Cruz' }}
      vehicle={{ id: 'vehicle-1', label: 'NBC 1234 · Toyota Hilux' }}
      trigger={<button>Assign vehicle</button>}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Assign vehicle' }));

  expect(await tip('Choose the driver')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Choose the driver');
  await user.type(screen.getByLabelText(/Note/), 'Calapan route');
  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Assign the driver');

  expect(screen.getByLabelText(/Note/)).toHaveValue('Calapan route');
  expect(request).not.toHaveBeenCalled();
});

it('releases a driver only from Release driver after its tutorial', async () => {
  const user = userEvent.setup();
  const assignment: Assignment = {
    id: 'assignment-1',
    driver: { id: 'driver-1', name: 'Juan D. Cruz' },
    vehicle: {
      id: 'vehicle-1',
      plateNumber: 'NBC 1234',
      brand: 'Toyota',
      model: 'Hilux',
    },
    startedAt: '2026-11-01T01:00:00.000Z',
    startedBy: { id: 'user-1', name: 'Fleet Officer' },
    endedAt: null,
    endedBy: null,
    endReason: null,
  };
  renderWithTutorials(
    <ReleaseDialog
      assignment={assignment}
      csrfToken="csrf"
      open
      onOpenChange={vi.fn()}
    />,
  );

  expect(await tip('Add a note if it helps')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Release the driver');
  expect(request).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Release driver' }));

  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe('/assignments/assignment-1/end');
});

it('keeps Activate unseen when a deactivation updates the open dialog’s driver', async () => {
  markTutorialSeen(userId, 'action:driver.deactivate');
  const dialog = (isActive: boolean) => (
    <DriverStatusDialog
      driver={{ ...fullDriver, isActive }}
      csrfToken="csrf"
      open
      onOpenChange={vi.fn()}
      returnFocus={vi.fn()}
    />
  );
  const view = renderWithTutorials(dialog(true));
  await screen.findByRole('alertdialog');

  view.rerender(dialog(false));

  await waitFor(() =>
    expect(hasSeenTutorial(userId, 'action:driver.activate')).toBe(false),
  );
  expect(screen.queryByRole('dialog', { name: /activating/ })).toBeNull();
});

it('includes the transfer step on the first Transfer', async () => {
  const user = userEvent.setup();
  const current: Assignment = {
    id: 'assignment-old',
    driver: { id: 'driver-1', name: 'Juan D. Cruz' },
    vehicle: {
      id: 'old',
      plateNumber: 'OLD 111',
      brand: 'Isuzu',
      model: 'D-Max',
    },
    startedAt: '2026-11-01T01:00:00.000Z',
    startedBy: { id: 'user-1', name: 'Fleet Officer' },
    endedAt: null,
    endedBy: null,
    endReason: null,
  };
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi
      .fn()
      .mockImplementation((path: string) =>
        Promise.resolve(
          path.includes('driverId=driver-1')
            ? { ...emptyPage, data: [current] }
            : emptyPage,
        ),
      ),
    request,
    upload: vi.fn(),
  });
  renderWithTutorials(
    <AssignDialog
      csrfToken="csrf"
      driver={{ id: 'driver-1', label: 'Juan D. Cruz' }}
      vehicle={{ id: 'vehicle-1', label: 'NBC 1234 · Toyota Hilux' }}
      title="Transfer driver"
      trigger={<button>Transfer</button>}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Transfer' }));

  expect(await tip('Choose the driver')).toHaveTextContent('Step 1 of 5');
});

function renderLicenseHistory() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(driverKeys.licenses(fullDriver.id), {
    pages: [{ data: [currentLicense], meta: { totalPages: 1 } }],
    pageParams: [1],
  });
  renderWithTutorials(
    <LicenseHistory driver={fullDriver} csrfToken="csrf" canUpdate />,
    client,
  );
}

it('teaches Add renewed license before the first renewal (#299)', async () => {
  const user = userEvent.setup();
  renderLicenseHistory();
  await user.click(screen.getByRole('button', { name: 'Add renewed license' }));

  expect(await tip('Enter the new expiry')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Attach the front and back')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Attach the front and back');
  expect(
    screen.getByRole('dialog', { name: 'Add renewed license' }),
  ).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('voids a license only from Void license after its tutorial (#299)', async () => {
  const user = userEvent.setup();
  renderLicenseHistory();
  await user.click(screen.getByRole('button', { name: 'Void' }));

  expect(await tip('Say why you’re voiding it')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Void the license');
  expect(request).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Reason'), 'Entered twice');
  await user.click(screen.getByRole('button', { name: 'Void license' }));

  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0][0]).toBe('/driver-licenses/license-2/void');
});
