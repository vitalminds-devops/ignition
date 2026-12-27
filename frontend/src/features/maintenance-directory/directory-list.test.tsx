// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { DirectoryList } from './directory-list';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const list = vi.fn();
const request = vi.fn();

function show(
  canManage: boolean,
  directory: 'vendors' | 'mechanics' = 'vendors',
  record: object = {
    id: 'vendor-id',
    code: 'V-0001',
    name: 'Test Supply',
    isActive: true,
    address: null,
    contactNumber: null,
  },
) {
  list.mockResolvedValue({
    data: [record],
    meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DirectoryList
        directory={directory}
        canManage={canManage}
        csrfToken="csrf"
      />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each(['vendors', 'mechanics'] as const)(
  'trims all %s text fields, rejects one extra character and retains the draft',
  async (directory) => {
    show(true, directory);
    request.mockResolvedValueOnce({});
    const singular = directory === 'vendors' ? 'vendor' : 'mechanic';
    const fields =
      directory === 'vendors'
        ? ([
            ['Name', 'name', 150],
            ['Address', 'address', 255],
          ] as const)
        : ([
            ['First name', 'firstName', 100],
            ['Middle name', 'middleName', 100],
            ['Last name', 'lastName', 100],
            ['Address', 'address', 255],
          ] as const);
    await userEvent.click(
      screen.getByRole('button', { name: `New ${singular}` }),
    );
    const dialog = within(
      await screen.findByRole('dialog', { name: `New ${singular}` }),
    );
    const submit = dialog.getByRole('button', { name: `Add ${singular}` });
    for (const [label, , limit] of fields) {
      const input = dialog.getByLabelText(new RegExp(`^${label}`));
      expect(input).toHaveAccessibleDescription(
        `Use ${limit} characters or fewer.`,
      );
      fireEvent.change(input, {
        target: { value: `  ${'X'.repeat(limit)}  ` },
      });
    }
    for (const [label, , limit] of fields) {
      const input = dialog.getByLabelText(new RegExp(`^${label}`));
      const invalid = `  ${'X'.repeat(limit)}Y  `;
      fireEvent.change(input, { target: { value: invalid } });
      await userEvent.click(submit);
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveFocus();
      expect(input).toHaveValue(invalid);
      expect(request).not.toHaveBeenCalled();
      fireEvent.change(input, {
        target: { value: `  ${'X'.repeat(limit)}  ` },
      });
    }
    await userEvent.click(submit);
    expect(request).toHaveBeenCalledExactlyOnceWith(
      `/${directory}`,
      expect.objectContaining({
        json: expect.objectContaining(
          Object.fromEntries(
            fields.map(([, key, limit]) => [key, 'X'.repeat(limit)]),
          ),
        ),
      }),
    );
  },
);

it('keeps the vendor draft and focuses Name when the normalized value exceeds storage', async () => {
  const message = 'Use at most 150 normalized characters.';
  const draft = 'İ'.repeat(150);
  request.mockRejectedValueOnce(
    new ApiError(400, {
      code: 'VALIDATION_ERROR',
      message,
      details: [{ field: 'name', message }],
    }),
  );
  show(true);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Actions for Test Supply' }),
  );
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Edit vendor' }),
  );
  const name = dialog.getByLabelText('Name', { exact: true });
  const address = dialog.getByLabelText(/^Address/);
  await userEvent.clear(name);
  await userEvent.paste(draft);
  await userEvent.clear(address);
  await userEvent.type(address, 'Test address');
  await userEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
  expect(name).toHaveAccessibleDescription(message);
  expect(name).toHaveFocus();
  expect(name).toHaveValue(draft);
  expect(address).toHaveValue('Test address');
});

async function editFirst(singular: string, name: string) {
  await userEvent.click(
    await screen.findByRole('button', { name: 'Actions for ' + name }),
  );
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
  return within(
    await screen.findByRole('dialog', { name: 'Edit ' + singular }),
  );
}

it('sends only the changed vendor fields (TC-UI-10)', async () => {
  show(true);
  request.mockResolvedValueOnce({});
  const dialog = await editFirst('vendor', 'Test Supply');
  await userEvent.type(dialog.getByLabelText(/^Address/), 'Test address');
  await userEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledExactlyOnceWith('/vendors/vendor-id', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { address: 'Test address' },
  });
});

it('sends only the changed mechanic fields, an emptied one as null (TC-UI-10)', async () => {
  show(true, 'mechanics', {
    id: 'mechanic-id',
    firstName: 'Test',
    middleName: 'Sample',
    lastName: 'Mechanic',
    isActive: true,
    address: 'Test address',
    contactNumber: null,
  });
  request.mockResolvedValueOnce({});
  const dialog = await editFirst('mechanic', 'Test Sample Mechanic');
  await userEvent.clear(dialog.getByLabelText(/^Middle name/));
  await userEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledExactlyOnceWith('/mechanics/mechanic-id', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { middleName: null },
  });
});

it('closes the vendor dialog without saving when nothing changed (TC-UI-10)', async () => {
  show(true);
  const dialog = await editFirst('vendor', 'Test Supply');
  await userEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(request).not.toHaveBeenCalled();
});

it('shows active vendors to a read-only Viewer without mutation controls', async () => {
  show(false);
  expect(await screen.findByText('Test Supply')).toBeVisible();
  expect(list).toHaveBeenCalledWith(
    '/vendors?isActive=true',
    expect.anything(),
  );
  expect(screen.queryByRole('button', { name: 'New vendor' })).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Actions for Test Supply' }),
  ).toBeNull();
});

it('shows the duplicate error on Name and keeps the edited values', async () => {
  const conflict = 'A vendor with this name already exists.';
  request.mockRejectedValue(
    new ApiError(409, {
      code: 'CONFLICT',
      message: conflict,
      details: [{ field: 'name', message: conflict }],
    }),
  );
  show(true);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Actions for Test Supply' }),
  );
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Edit vendor' }),
  );
  const name = dialog.getByLabelText('Name', { exact: true });
  await userEvent.clear(name);
  await userEvent.type(name, 'Already Taken');
  await userEvent.type(dialog.getByLabelText(/^Address/), 'Test address');
  await userEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
  expect(name).toHaveAccessibleDescription(conflict);
  expect(name).toHaveValue('Already Taken');
  expect(dialog.getByLabelText(/^Address/)).toHaveValue('Test address');
});
