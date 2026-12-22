// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { driverName } from './api';
import type { Driver } from './api';
import { DriverView } from './driver-details';
import type { DriverPagePermissions } from './driver-details';
import type { DriverLicense } from './api';
import {
  currentLicense,
  fullDriver,
  maskedDriver,
  migratedLicense,
} from './test-fixtures';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const request = vi.fn();
const list = vi.fn().mockResolvedValue({
  data: [],
  meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
});
function licensePage(data: DriverLicense[]) {
  return {
    data,
    meta: { page: 1, pageSize: 20, totalItems: data.length, totalPages: 1 },
  };
}

const officer: DriverPagePermissions = {
  canUpdate: true,
  canAnonymize: false,
  canReadHistory: true,
  canReadAssignments: true,
  canAssign: false,
  canManageUsers: false,
};
const readOnly: DriverPagePermissions = {
  canUpdate: false,
  canAnonymize: false,
  canReadHistory: true,
  canReadAssignments: true,
  canAssign: false,
  canManageUsers: false,
};
const admin: DriverPagePermissions = {
  ...officer,
  canAnonymize: true,
  canManageUsers: true,
};

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://ignition.example.test/api/v1');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

function show(driver: Driver, permissions: DriverPagePermissions): void {
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DriverView
        driver={driver}
        actorId="admin-1"
        csrfToken="csrf"
        permissions={permissions}
      />
    </QueryClientProvider>,
  );
}

it('shows a Maintenance Officer the masked license and no personal fields or images (AC-25.4)', () => {
  show(maskedDriver(), readOnly);
  expect(screen.getByText('••••6789')).toBeInTheDocument();
  expect(screen.queryByText('N01-23-456789')).not.toBeInTheDocument();
  for (const label of [
    'Birthdate',
    'Contact number',
    'License history',
    'Login',
  ])
    expect(screen.queryByText(label)).not.toBeInTheDocument();
  expect(list).not.toHaveBeenCalledWith(
    expect.stringContaining('/licenses'),
    expect.anything(),
  );
  expect(screen.queryByRole('button', { name: 'View front' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Download front' })).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Edit driver' }),
  ).not.toBeInTheDocument();
});

it('previews each license image for a Fleet Officer and offers separate downloads', async () => {
  list.mockResolvedValueOnce(licensePage([currentLicense]));
  show(fullDriver, officer);
  expect(screen.getByText('N01-23-456789')).toBeInTheDocument();
  expect(screen.getByText('20 May 1990')).toBeInTheDocument();
  expect(screen.getByText('+639171234567')).toBeInTheDocument();
  const entry = within(
    await screen.findByRole('listitem', {
      name: 'License expiring 10 Jan 2034',
    }),
  );
  expect(entry.getByRole('link', { name: 'Download front' })).toHaveAttribute(
    'href',
    'https://ignition.example.test/api/v1/files/file-front',
  );
  expect(entry.getByRole('link', { name: 'Download back' })).toHaveAttribute(
    'href',
    'https://ignition.example.test/api/v1/files/file-back',
  );
  for (const side of ['front', 'back'] as const) {
    await userEvent.click(entry.getByRole('button', { name: `View ${side}` }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('img')).toHaveAttribute(
      'src',
      `https://ignition.example.test/api/v1/files/file-${side}/preview`,
    );
    await userEvent.click(dialog.getByRole('button', { name: 'Close' }));
  }
  expect(screen.getByText('Valid to 10 Jan 2034')).toBeInTheDocument();
});

it('loads the License history for roles that see license images (AC-47.3)', async () => {
  list.mockResolvedValueOnce(licensePage([migratedLicense]));
  show({ ...fullDriver, licenseFront: null, licenseBack: null }, officer);
  const entry = within(
    await screen.findByRole('listitem', {
      name: 'License expiring 10 Jan 2029',
    }),
  );
  expect(entry.getByText('No images')).toBeInTheDocument();
  expect(entry.getByText('Added before license history')).toBeInTheDocument();
  expect(list).toHaveBeenCalledWith(
    '/drivers/driver-1/licenses?pageSize=20',
    expect.anything(),
  );
});

it('deactivates after a warning that the assignment ends (AC-25.5)', async () => {
  request.mockResolvedValueOnce({ ...fullDriver, isActive: false });
  show(fullDriver, officer);
  await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
  await userEvent.click(
    await screen.findByRole('menuitem', { name: 'Deactivate' }),
  );
  const dialog = await screen.findByRole('alertdialog');
  expect(
    within(dialog).getByText(/This also ends the current assignment/),
  ).toBeInTheDocument();
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Deactivate driver' }),
  );
  expect(request).toHaveBeenCalledWith('/drivers/driver-1/deactivate', {
    method: 'POST',
    csrfToken: 'csrf',
  });
});

it('offers Anonymize only to Admins for inactive drivers, after typing the last name (NFR-08)', async () => {
  show({ ...fullDriver, isActive: false }, { ...officer, canAnonymize: true });
  await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
  await userEvent.click(
    await screen.findByRole('menuitem', { name: 'Anonymize' }),
  );
  const dialog = await screen.findByRole('alertdialog');
  const confirm = within(dialog).getByRole('button', {
    name: 'Anonymize driver',
  });
  expect(confirm).toBeDisabled();
  await userEvent.type(
    within(dialog).getByLabelText(/Type the last name/),
    'cruz',
  );
  expect(confirm).toBeEnabled();
});

it('shows a Fleet Officer whether the driver has a login, without Create login or Open user (AC-25.6)', () => {
  show({ ...fullDriver, linkedUserId: 'user-9' }, officer);
  expect(screen.getByText('Has login')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Open user' })).toBeNull();
  cleanup();
  show(fullDriver, officer);
  expect(screen.getByText('No login')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create login' })).toBeNull();
});

it('links an Admin to the driver’s user and hides Create login once there is one (AC-25.6)', () => {
  show({ ...fullDriver, linkedUserId: 'user-9' }, admin);
  expect(screen.getByRole('link', { name: 'Open user' })).toHaveAttribute(
    'href',
    '/admin/users/user-9',
  );
  expect(screen.queryByRole('button', { name: 'Create login' })).toBeNull();
});

it('hides Create login for an inactive driver', () => {
  show({ ...fullDriver, isActive: false }, admin);
  expect(screen.queryByRole('button', { name: 'Create login' })).toBeNull();
});

it('opens Add user from Create login with the Driver role, the driver, and their name (AC-25.6, AC-03.8)', async () => {
  show(fullDriver, admin);
  await userEvent.click(screen.getByRole('button', { name: 'Create login' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Add user' }),
  );
  expect(dialog.getByRole('combobox', { name: 'Role' })).toHaveTextContent(
    'Driver',
  );
  expect(
    dialog.getByRole('button', { name: /^Driver record/ }),
  ).toHaveTextContent(driverName(fullDriver));
  expect(dialog.getByLabelText('First name')).toHaveValue(fullDriver.firstName);
  expect(dialog.getByLabelText('Last name')).toHaveValue(fullDriver.lastName);
});

it('hides Anonymize while the driver is active', async () => {
  show(fullDriver, { ...officer, canAnonymize: true });
  await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
  expect(
    await screen.findByRole('menuitem', { name: 'Deactivate' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: 'Anonymize' })).toBeNull();
});
