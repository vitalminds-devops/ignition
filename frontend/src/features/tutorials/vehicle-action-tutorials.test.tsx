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
import type { Vehicle } from '@/features/vehicles/api';
import {
  AddVehicleDialog,
  EditVehicleDialog,
} from '@/features/vehicles/vehicle-form-dialog';
import { VehicleRowActions } from '@/features/vehicles/vehicle-row-actions';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { TakeATourButton } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import { TutorialProvider } from './tutorial-provider';

// TC-45.2 (T-7.4): vehicle action tutorials.

setupRadixDom();
setupTutorialLayout();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const vehicle: Vehicle = {
  id: 'vehicle-1',
  ownership: 'COMPANY',
  plateNumber: 'ABC 1234',
  brand: 'Toyota',
  model: 'Hilux',
  company: null,
  category: null,
  partner: null,
  mvNumber: null,
  orNumber: null,
  hasTopLoad: false,
  owner: null,
  status: 'AVAILABLE',
  manualStatusReason: null,
  currentDriver: null,
  compliance: null,
  latestOdometer: null,
  createdAt: '2026-11-24T01:30:00.000Z',
  updatedAt: '2026-11-24T01:30:00.000Z',
};
const emptyPage = {
  data: [],
  meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 0 },
};

let request = vi.fn();
let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `vehicle-user-${userCount}`;
  request = vi.fn().mockResolvedValue(vehicle);
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockResolvedValue(emptyPage),
    request,
    upload: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderWithTutorials(ui: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient()}>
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
const sent = (method: string) =>
  request.mock.calls.filter(([, options]) => options?.method === method);

it('starts New vehicle on first opening even after the Vehicles tour, and keeps typed values', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'page:vehicles');
  renderWithTutorials(<AddVehicleDialog csrfToken="csrf" />);
  await user.click(screen.getByRole('button', { name: 'New vehicle' }));
  expect(
    await tip('Fill in the vehicle and its first coverage'),
  ).toHaveTextContent('Step 1 of 3');
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Fill in the vehicle and its first coverage');

  const form = screen.getByRole('dialog', { name: 'New vehicle' });
  await user.type(within(form).getByLabelText('Plate number'), 'ABC 1234');
  await user.click(within(form).getByRole('radio', { name: 'Personal' }));
  await user.click(within(form).getByRole('button', { name: 'Take a tour' }));
  // Personal vehicles have no coverage tabs, so that step is skipped.
  expect(await tip('Complete the vehicle')).toHaveTextContent('Step 1 of 2');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await tip('Register the vehicle');
  await user.click(screen.getByRole('button', { name: 'Back' }));
  await tip('Complete the vehicle');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Register the vehicle');

  expect(screen.getByRole('dialog', { name: 'New vehicle' })).toBeVisible();
  expect(screen.getByLabelText('Plate number')).toHaveValue('ABC 1234');
  expect(screen.getByRole('radio', { name: 'Personal' })).toBeChecked();
  expect(sent('POST')).toHaveLength(0);
});

it('offers only replay on a later New vehicle opening', async () => {
  const user = userEvent.setup();
  renderWithTutorials(<AddVehicleDialog csrfToken="csrf" />);
  await user.click(screen.getByRole('button', { name: 'New vehicle' }));
  await tip('Fill in the vehicle and its first coverage');
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'New vehicle' })).toBeNull(),
  );

  await user.click(screen.getByRole('button', { name: 'New vehicle' }));
  const form = await screen.findByRole('dialog', { name: 'New vehicle' });
  expect(
    within(form).getByRole('button', { name: 'Take a tour' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('dialog', {
      name: 'Fill in the vehicle and its first coverage',
    }),
  ).toBeNull();
});

it('gives Edit vehicle its own tutorial and saves only from Save changes', async () => {
  const user = userEvent.setup();
  markTutorialSeen(userId, 'action:vehicle.create');
  renderWithTutorials(
    <EditVehicleDialog
      vehicle={vehicle}
      csrfToken="csrf"
      open
      onOpenChange={vi.fn()}
    />,
  );
  expect(await tip('Change what’s wrong or out of date')).toHaveTextContent(
    'Step 1 of 2',
  );
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Save the changes');
  expect(screen.getByRole('dialog', { name: 'Edit ABC 1234' })).toBeVisible();
  expect(sent('PATCH')).toHaveLength(0);
});

it('teaches Set manual status from the row menu and confirms only from Set status', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <VehicleRowActions vehicle={vehicle} csrfToken="csrf" canUpdate />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Actions for ABC 1234' }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Set manual status' }),
  );
  expect(await tip('Pick the status')).toHaveTextContent('Step 1 of 3');
  await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
  await waitForNoTip('Pick the status');
  await user.type(screen.getByLabelText('Reason'), 'Engine overhaul');

  const header = screen.getByRole('dialog', {
    name: 'Set a manual status for ABC 1234',
  });
  await user.click(within(header).getByRole('button', { name: 'Take a tour' }));
  await tip('Pick the status');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Set the status');

  expect(screen.getByLabelText('Reason')).toHaveValue('Engine overhaul');
  expect(sent('PUT')).toHaveLength(0);
});

it('clears a manual status only on Continue, and a menu replay only explains', async () => {
  const user = userEvent.setup();
  renderWithTutorials(
    <VehicleRowActions
      vehicle={{
        ...vehicle,
        status: 'OUT_OF_SERVICE',
        manualStatusReason: 'Engine overhaul',
      }}
      csrfToken="csrf"
      canUpdate
    />,
  );
  await user.click(
    screen.getByRole('button', { name: 'Actions for ABC 1234' }),
  );
  await user.click(
    await screen.findByRole('menuitem', { name: 'Clear manual status' }),
  );
  expect(await tip('Clear the manual status')).toBeInTheDocument();
  expect(sent('DELETE')).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(sent('DELETE')).toHaveLength(1));

  await user.click(screen.getByRole('button', { name: 'Take a tour' }));
  await tip('Clear the manual status');
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Clear the manual status');
  expect(sent('DELETE')).toHaveLength(1);
});
