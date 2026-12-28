// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  chooseSelectOption,
  filterPastSelectedOption,
  setupRadixDom,
} from '@/test/radix';
import type { UserAccount } from './api';
import { UserForm } from './user-form';

setupRadixDom();

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const account: UserAccount = {
  id: 'account',
  username: 'sample.viewer',
  firstName: 'Sample',
  lastName: 'Viewer',
  middleName: null,
  jobTitle: null,
  email: null,
  department: { id: '05524cca-521f-4f9e-b13d-fbd5f2d59552', name: 'Fleet' },
  role: 'VIEWER',
  isActive: true,
  canApproveJobOrders: true,
  mustChangePassword: false,
  driver: null,
};

const DRIVER_ID = '7d1f8b0e-3c2a-4e5b-9f6d-1a2b3c4d5e6f';

const FREE_DRIVER = {
  id: DRIVER_ID,
  firstName: 'Maria',
  middleName: 'Luna',
  lastName: 'Santos',
  linkedUserId: null,
};
const LINKED_DRIVER = {
  id: 'linked-driver',
  firstName: 'Jose',
  middleName: null,
  lastName: 'Rizal',
  linkedUserId: 'other-user',
};

/** Lookups fail; the driver picker lists the given drivers. */
function listWith(drivers: object[]) {
  return (path: string) => {
    if (path.startsWith('/drivers'))
      return Promise.resolve({
        data: drivers,
        meta: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
      });
    return Promise.reject(new Error('Lookup unavailable'));
  };
}

function show(
  user?: UserAccount,
  drivers: object[] = [FREE_DRIVER, LINKED_DRIVER],
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  list = listWith(drivers),
): (next: UserAccount) => void {
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn().mockImplementation(list),
    upload: vi.fn(),
  });
  const view = render(
    <QueryClientProvider client={client}>
      <UserForm
        user={user}
        actorId="admin"
        csrfToken="csrf"
        onCancel={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return (next) =>
    view.rerender(
      <QueryClientProvider client={client}>
        <UserForm
          user={next}
          actorId="admin"
          csrfToken="csrf"
          onCancel={vi.fn()}
        />
      </QueryClientProvider>,
    );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('validates the username and temporary password before sending a request', async () => {
  show();
  await userEvent.type(screen.getByLabelText('Username'), 'invalid name');
  await userEvent.type(screen.getByLabelText('Temporary password'), 'short');
  expect(
    screen.getByLabelText('Temporary password').closest('form')?.method,
  ).toBe('post');
  await userEvent.click(screen.getByRole('button', { name: 'Create user' }));
  expect(
    await screen.findByText(
      'Use 3–50 letters, digits, periods, underscores, or hyphens.',
    ),
  ).toBeTruthy();
  expect(screen.getByText('Use at least 10 characters.')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});

it('trims the supported user text limits, focuses each invalid field and keeps the draft', async () => {
  show(account);
  request.mockResolvedValueOnce(account);
  const name = 'A'.repeat(100);
  const email = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(56)}.test`;
  const fields = [
    { label: 'First name', key: 'firstName', exact: name },
    { label: 'Middle name', key: 'middleName', exact: name },
    { label: 'Last name', key: 'lastName', exact: name },
    { label: 'Job title', key: 'jobTitle', exact: name },
    { label: 'Email', key: 'email', exact: email },
  ];
  expect(email).toHaveLength(254);
  const save = () =>
    userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const values: Record<string, string> = {};
  for (const { label, key, exact } of fields) {
    const input = screen.getByLabelText(new RegExp(`^${label}`));
    expect(input).toHaveAccessibleDescription(
      expect.stringContaining(`Use ${exact.length} characters or fewer.`),
    );
    const invalid = `  ${exact}x  `;
    fireEvent.change(input, { target: { value: invalid } });
    await save();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    // Focus moves to the invalid field just after it is marked invalid (#315).
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue(invalid);
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: `  ${exact}  ` } });
    values[key] = exact;
  }
  await save();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/users/account',
    expect.objectContaining({ json: expect.objectContaining(values) }),
  );
});

it('preserves department when lookups are unavailable and clears approval for a Driver', async () => {
  request.mockResolvedValue({
    ...account,
    role: 'DRIVER',
    canApproveJobOrders: false,
    driver: { id: DRIVER_ID, name: 'Maria L. Santos' },
  });
  show(account);
  expect(
    await screen.findByText('Departments could not be loaded.'),
  ).toBeTruthy();
  await chooseSelectOption('Role', 'Driver');
  expect(
    screen
      .getByRole('switch', { name: 'Can approve job orders' })
      .getAttribute('aria-checked'),
  ).toBe('false');
  await chooseDriver();
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledWith('/users/account', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { role: 'DRIVER', canApproveJobOrders: false, driverId: DRIVER_ID },
  });
});

async function chooseDriver(): Promise<void> {
  await openDriverPicker();
  await userEvent.click(
    await screen.findByRole('option', { name: 'Maria L. Santos' }),
  );
}

it('requires a linked driver only for the Driver role (AC-03.3)', async () => {
  show();
  expect(screen.queryByRole('button', { name: /^Driver record/ })).toBeNull();
  await userEvent.type(screen.getByLabelText('Username'), 'msantos');
  await userEvent.type(screen.getByLabelText('First name'), 'Maria');
  await userEvent.type(screen.getByLabelText('Last name'), 'Santos');
  await userEvent.type(
    screen.getByLabelText('Temporary password'),
    'k7mp-4xra-93tq',
  );
  await chooseSelectOption('Role', 'Driver');
  await userEvent.click(screen.getByRole('button', { name: 'Create user' }));
  expect(await screen.findByText('Choose a driver.')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValue({ ...account, role: 'DRIVER' });
  await chooseDriver();
  await userEvent.click(screen.getByRole('button', { name: 'Create user' }));
  expect(request).toHaveBeenCalledWith('/users', {
    method: 'POST',
    csrfToken: 'csrf',
    json: expect.objectContaining({
      role: 'DRIVER',
      driverId: DRIVER_ID,
      canApproveJobOrders: false,
    }) as unknown,
  });
});

async function openDriverPicker(): Promise<HTMLElement> {
  const picker = await screen.findByRole('button', { name: /^Driver record/ });
  await vi.waitFor(() =>
    expect((picker as HTMLButtonElement).disabled).toBe(false),
  );
  await userEvent.click(picker);
  return picker;
}

it('shows drivers with another login as "Has login" and disabled (AC-03.7)', async () => {
  show();
  await chooseSelectOption('Role', 'Driver');
  await openDriverPicker();
  const linked = await screen.findByRole('option', { name: /Jose Rizal/ });
  expect(linked.textContent).toContain('Has login');
  expect(linked.getAttribute('aria-disabled')).toBe('true');
  expect(
    screen
      .getByRole('option', { name: 'Maria L. Santos' })
      .getAttribute('aria-disabled'),
  ).toBe('false');
});

it('submits an eligible driver from page two when page one has only linked drivers', async () => {
  request.mockResolvedValue({ ...account, role: 'DRIVER' });
  show(undefined, undefined, undefined, (path) => {
    if (!path.startsWith('/drivers')) return listWith([])(path);
    const page = path.includes('page=2') ? 2 : 1;
    return Promise.resolve({
      data: page === 1 ? [LINKED_DRIVER] : [FREE_DRIVER],
      meta: { page, pageSize: 100, totalItems: 101, totalPages: 2 },
    });
  });
  await chooseSelectOption('Role', 'Driver');
  await chooseDriver();
  await filterPastSelectedOption(
    screen.getByRole('button', { name: /^Driver record/ }),
    'Maria L. Santos',
  );
  await userEvent.type(screen.getByLabelText('Username'), 'maria.santos');
  await userEvent.type(
    screen.getByLabelText('Temporary password'),
    'LongPassword123!',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Create user' }));
  expect(request).toHaveBeenCalledWith(
    '/users',
    expect.objectContaining({
      json: expect.objectContaining({ driverId: DRIVER_ID }),
    }),
  );
});

it('preserves the selected driver when that record is outside the edit options', async () => {
  const driver = { id: DRIVER_ID, name: 'Maria L. Santos' };
  const edited = {
    ...account,
    role: 'DRIVER' as const,
    canApproveJobOrders: false,
    driver,
  };
  request.mockResolvedValueOnce(edited);
  show(edited, [LINKED_DRIVER]);
  await filterPastSelectedOption(
    await screen.findByRole('button', { name: /^Driver record/ }),
    driver.name,
  );
  await userEvent.type(screen.getByLabelText(/^Job title/), 'New route');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledWith(
    '/users/account',
    expect.objectContaining({
      json: { jobTitle: 'New route' },
    }),
  );
});

it('keeps a Driver user’s own driver selectable (AC-03.7)', async () => {
  show(
    {
      ...account,
      role: 'DRIVER',
      canApproveJobOrders: false,
      driver: { id: LINKED_DRIVER.id, name: 'Jose Rizal' },
    },
    [{ ...LINKED_DRIVER, linkedUserId: account.id }],
  );
  await openDriverPicker();
  const own = await screen.findByRole('option', { name: /Jose Rizal/ });
  expect(own.getAttribute('aria-disabled')).toBe('false');
  expect(own.textContent).not.toContain('Has login');
});

it('says to add the driver under Drivers first when every driver has a login (AC-03.7)', async () => {
  show(undefined, [LINKED_DRIVER]);
  await chooseSelectOption('Role', 'Driver');
  expect(
    await screen.findByText(
      'No driver without a login. Add the driver under Drivers first.',
    ),
  ).toBeTruthy();
});

it('fills the name from the picked driver and keeps it editable (AC-03.8)', async () => {
  show();
  await chooseSelectOption('Role', 'Driver');
  await chooseDriver();
  expect(screen.getByLabelText<HTMLInputElement>('First name').value).toBe(
    'Maria',
  );
  expect(screen.getByLabelText<HTMLInputElement>(/^Middle name/).value).toBe(
    'Luna',
  );
  const lastName = screen.getByLabelText<HTMLInputElement>('Last name');
  expect(lastName.value).toBe('Santos');
  await userEvent.clear(lastName);
  await userEvent.type(lastName, 'Santos-Reyes');
  expect(lastName.value).toBe('Santos-Reyes');
});

it('starts as the preset driver’s login', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn().mockImplementation(listWith([])),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UserForm
        driver={FREE_DRIVER}
        actorId="admin"
        csrfToken="csrf"
        onCancel={vi.fn()}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('combobox', { name: 'Role' }).textContent).toBe(
    'Driver',
  );
  expect(
    (await screen.findByRole('button', { name: /^Driver record/ })).textContent,
  ).toContain('Maria L. Santos');
  expect(screen.getByLabelText<HTMLInputElement>('First name').value).toBe(
    'Maria',
  );
});

it('refreshes the driver picker and the linked driver after a save', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  request.mockResolvedValue({
    ...account,
    role: 'DRIVER',
    driver: { id: DRIVER_ID, name: 'Maria L. Santos' },
  });
  show(account, undefined, client);
  await chooseSelectOption('Role', 'Driver');
  await chooseDriver();
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await vi.waitFor(() =>
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['drivers', 'detail', DRIVER_ID],
    }),
  );
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['drivers', 'list'] });
});

it('shows DRIVER_ALREADY_LINKED in the form', async () => {
  request.mockRejectedValue(
    new ApiError(422, {
      code: 'DRIVER_ALREADY_LINKED',
      message: 'That driver is already linked to another account.',
    }),
  );
  show(account);
  await chooseSelectOption('Role', 'Driver');
  await chooseDriver();
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(
    await screen.findByText(
      'That driver is already linked to another account.',
    ),
  ).toBeTruthy();
});

it('keeps a deactivated linked driver on a Driver and clears the link on a role change', async () => {
  const linked = {
    ...account,
    role: 'DRIVER',
    canApproveJobOrders: false,
    driver: { id: 'retired', name: 'Pedro R. Reyes' },
  } as const;
  request.mockResolvedValue({ ...linked, role: 'VIEWER', driver: null });
  show(linked);
  const picker = await screen.findByRole('button', { name: /^Driver record/ });
  expect(picker.textContent).toContain('Pedro R. Reyes');
  await chooseSelectOption('Role', 'Viewer');
  expect(screen.queryByRole('button', { name: /^Driver record/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledWith('/users/account', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { role: 'VIEWER', driverId: null },
  });
});

it('shows LAST_ADMIN in the edit form', async () => {
  request.mockRejectedValue(
    new ApiError(422, {
      code: 'LAST_ADMIN',
      message: 'Keep one active Admin.',
    }),
  );
  show({ ...account, role: 'ADMIN' });
  await chooseSelectOption('Role', 'Viewer');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Keep one active Admin.')).toBeTruthy();
});

it('maps a duplicate username response to the username field', async () => {
  request.mockRejectedValue(
    new ApiError(409, { code: 'CONFLICT', message: 'Username already taken' }),
  );
  show(account);
  const username = screen.getByLabelText('Username');
  await userEvent.clear(username);
  await userEvent.type(username, 'sample.admin');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Username already taken')).toBeTruthy();
  expect(username).toHaveProperty('ariaInvalid', 'true');
  expect(username).toHaveFocus();
});

it('leaves refreshed account fields alone when saving an unrelated edit', async () => {
  const refresh = show(account);
  const updated = {
    ...account,
    role: 'FLEET_OFFICER',
    department: null,
  } as const;
  refresh(updated);
  request.mockResolvedValue({ ...updated, jobTitle: 'Dispatcher' });
  await userEvent.type(screen.getByLabelText(/^Job title/), 'Dispatcher');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledWith('/users/account', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { jobTitle: 'Dispatcher' },
  });
});

it('generates a readable temporary password without the username', async () => {
  show();
  await userEvent.type(screen.getByLabelText('Username'), 'abcd');
  await userEvent.click(screen.getByRole('button', { name: 'Generate' }));
  const field = screen.getByLabelText<HTMLInputElement>('Temporary password');
  expect(field.value).toMatch(
    /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/,
  );
  expect(field.value).not.toContain('abcd');
  expect(field.type).toBe('text');
});

it('keeps a deactivated department on the user while the picker offers only active ones', async () => {
  const list = vi.fn().mockResolvedValue({
    data: [{ id: 'roxas', name: 'Roxas' }],
    meta: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({ request, list, upload: vi.fn() });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UserForm
        user={account}
        actorId="admin"
        csrfToken="csrf"
        onCancel={vi.fn()}
      />
    </QueryClientProvider>,
  );
  const picker = await screen.findByRole('button', { name: /^Department/ });
  await vi.waitFor(() =>
    expect((picker as HTMLButtonElement).disabled).toBe(false),
  );
  expect(picker.textContent).toContain('Fleet');
  await userEvent.click(picker);
  expect(await screen.findByRole('option', { name: 'Roxas' })).toBeTruthy();
  expect(list).toHaveBeenCalledWith(
    '/lookups?type=DEPARTMENT&pageSize=100&page=1&isActive=true',
    expect.anything(),
  );
});

it('saves an optional email and shows a taken one on the field', async () => {
  request.mockRejectedValueOnce(
    new ApiError(409, {
      code: 'CONFLICT',
      message: 'Email already used by another account',
      details: [
        { field: 'email', message: 'Email already used by another account' },
      ],
    }),
  );
  show(account);
  const email = await screen.findByLabelText(/^Email/);
  await userEvent.type(email, ' fleet@example.test ');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(
    await screen.findByText('Email already used by another account'),
  ).toBeTruthy();
  await vi.waitFor(() =>
    expect(screen.getByLabelText(/^Email/).getAttribute('aria-invalid')).toBe(
      'true',
    ),
  );
  expect(request).toHaveBeenCalledWith('/users/account', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { email: 'fleet@example.test' },
  });
});

it('refuses an invalid email before sending', async () => {
  show(account);
  await userEvent.type(await screen.findByLabelText(/^Email/), 'not-an-email');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});
