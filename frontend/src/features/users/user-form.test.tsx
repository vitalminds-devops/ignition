// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { chooseSelectOption, setupRadixDom } from '@/test/radix';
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

/** Lookups fail; the driver picker lists one active driver. */
function listWithDrivers(path: string) {
  if (path.startsWith('/drivers'))
    return Promise.resolve({
      data: [
        {
          id: DRIVER_ID,
          firstName: 'Maria',
          middleName: 'Luna',
          lastName: 'Santos',
        },
      ],
      meta: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
    });
  return Promise.reject(new Error('Lookup unavailable'));
}

function show(user?: UserAccount): (next: UserAccount) => void {
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn().mockImplementation(listWithDrivers),
    upload: vi.fn(),
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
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
  const picker = await screen.findByRole('button', { name: /^Linked driver/ });
  await vi.waitFor(() =>
    expect((picker as HTMLButtonElement).disabled).toBe(false),
  );
  await userEvent.click(picker);
  await userEvent.click(
    await screen.findByRole('option', { name: 'Maria L. Santos' }),
  );
}

it('requires a linked driver only for the Driver role (AC-03.3)', async () => {
  show();
  expect(screen.queryByRole('button', { name: /^Linked driver/ })).toBeNull();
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
  const picker = await screen.findByRole('button', { name: /^Linked driver/ });
  expect(picker.textContent).toContain('Pedro R. Reyes');
  await chooseSelectOption('Role', 'Viewer');
  expect(screen.queryByRole('button', { name: /^Linked driver/ })).toBeNull();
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
