// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { failRefresh } from '@/test/failed-refresh';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { setupRadixDom } from '@/test/radix';
import type { LookupValue } from './api';
import { LookupsPage } from './lookups-page';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ replace: vi.fn(), params: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));

const list = vi.fn();
const request = vi.fn();
afterEach(() => {
  cleanup();
  toast.dismiss();
  vi.resetAllMocks();
  navigation.params = '';
});

function value(overrides: Partial<LookupValue>): LookupValue {
  return {
    id: crypto.randomUUID(),
    type: 'DEPARTMENT',
    name: 'Calapan',
    isActive: true,
    sortOrder: 0,
    ...overrides,
  };
}

function page(data: LookupValue[]) {
  return {
    data,
    meta: { page: 1, pageSize: 100, totalItems: data.length, totalPages: 1 },
  };
}

function show(): void {
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <LookupsPage csrfToken="csrf" />
      <Toaster />
    </QueryClientProvider>,
  );
}

const first = value({ name: 'Calapan', sortOrder: 0 });
const second = value({ name: 'Pinamalayan', sortOrder: 1, isActive: false });

it('lists every value of the selected type, active and inactive, and switches tabs through the URL', async () => {
  navigation.params = 'type=SITE_AREA';
  list.mockResolvedValue(page([first, second]));
  show();
  expect(await screen.findByText('Pinamalayan')).toBeInTheDocument();
  expect(screen.getByText('2 total records')).toBeVisible();
  expect(list).toHaveBeenCalledWith(
    '/lookups?type=SITE_AREA&pageSize=100&page=1',
    expect.anything(),
  );
  expect(
    screen.getByRole('switch', { name: 'Pinamalayan active' }),
  ).not.toBeChecked();
  await userEvent.click(screen.getByRole('tab', { name: 'Fuel stations' }));
  expect(navigation.replace).toHaveBeenCalledWith(
    '/admin/lookups?type=FUEL_STATION',
    { scroll: false },
  );
});

it('adds a value and shows a duplicate name on the field', async () => {
  list.mockResolvedValue(page([first]));
  request
    .mockRejectedValueOnce(
      new ApiError(409, {
        code: 'CONFLICT',
        message: 'This name is already in the list.',
        details: [
          { field: 'name', message: 'This name is already in the list.' },
        ],
      }),
    )
    .mockResolvedValueOnce(value({ name: 'Roxas' }));
  show();
  const input = await screen.findByRole('textbox', { name: 'New departments' });
  await userEvent.type(input, ' calapan {Enter}');
  expect(
    await screen.findByText('This name is already in the list.'),
  ).toBeInTheDocument();
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(request).toHaveBeenCalledWith('/lookups', {
    method: 'POST',
    json: { type: 'DEPARTMENT', name: 'calapan' },
    csrfToken: 'csrf',
  });
  await userEvent.clear(input);
  await userEvent.type(input, 'Roxas{Enter}');
  expect(
    await screen.findByRole('textbox', { name: 'New departments' }),
  ).toHaveValue('');
});

it('refuses an empty name without calling the API', async () => {
  list.mockResolvedValue(page([first]));
  show();
  await userEvent.click(await screen.findByRole('button', { name: 'Add' }));
  expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('renames a value in its row, and Cancel leaves it unchanged', async () => {
  list.mockResolvedValue(page([first]));
  request.mockResolvedValue({ ...first, name: 'Calapan City' });
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Rename Calapan' }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(
    screen.queryByRole('textbox', { name: 'Name for Calapan' }),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Rename Calapan' }));
  const input = screen.getByRole('textbox', { name: 'Name for Calapan' });
  await userEvent.clear(input);
  await userEvent.type(input, 'Calapan City');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(request).toHaveBeenCalledWith('/lookups/' + first.id, {
    method: 'PATCH',
    json: { name: 'Calapan City' },
    csrfToken: 'csrf',
  });
});

it('asks before a changed rename is discarded, not about the Add form (TC-UI-12)', async () => {
  list.mockResolvedValue(page([first]));
  show();
  const rename = await screen.findByRole('button', { name: 'Rename Calapan' });
  await userEvent.type(
    screen.getByRole('textbox', { name: /^New / }),
    'Bongabong',
  );
  await userEvent.click(rename);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await userEvent.click(
    screen.getByRole('textbox', { name: 'Name for Calapan' }),
  );
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  const field = () =>
    screen.queryByRole('textbox', { name: 'Name for Calapan' });
  expect(field()).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'Rename Calapan' }));
  await userEvent.type(
    screen.getByRole('textbox', { name: 'Name for Calapan' }),
    ' City',
  );
  await userEvent.keyboard('{Escape}');
  await screen.findByRole('alertdialog');
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(field()).toHaveValue('Calapan City');

  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'Discard changes' }),
  );
  expect(field()).toBeNull();
});

it('asks before renaming another value drops a changed name (TC-UI-12)', async () => {
  list.mockResolvedValue(page([first, second]));
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Rename Calapan' }),
  );
  const field = screen.getByRole('textbox', { name: 'Name for Calapan' });
  await userEvent.type(field, ' City');
  const other = screen.getByRole('button', { name: 'Rename ' + second.name });
  await userEvent.click(other);
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(field).toHaveValue('Calapan City');

  await userEvent.click(other);
  await userEvent.click(
    screen.getByRole('button', { name: 'Discard changes' }),
  );
  expect(
    screen.getByRole('textbox', { name: 'Name for ' + second.name }),
  ).toBeInTheDocument();
});

// jsdom has no layout; give each table row a 40 px tall box so the
// keyboard sensor can find its neighbors.
function layOutRows(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const row = this.closest('tr');
      const index = row?.parentElement
        ? Array.from(row.parentElement.children).indexOf(row)
        : 0;
      return DOMRect.fromRect({ x: 0, y: index * 40, width: 800, height: 40 });
    },
  );
}

it('drags a value down with the keyboard and saves one complete snapshot', async () => {
  layOutRows();
  const third = value({ name: 'Roxas', sortOrder: 2 });
  list.mockResolvedValue(page([first, second, third]));
  request.mockResolvedValue(first);
  show();
  (await screen.findByRole('button', { name: 'Reorder Calapan' })).focus();
  await userEvent.keyboard(' ');
  await userEvent.keyboard('{ArrowDown}');
  await userEvent.keyboard(' ');
  expect(request).toHaveBeenCalledExactlyOnceWith('/lookups/reorder', {
    method: 'POST',
    json: {
      type: 'DEPARTMENT',
      order: [
        [second.id, 1],
        [first.id, 0],
        [third.id, 2],
      ],
    },
    csrfToken: 'csrf',
  });
  vi.restoreAllMocks();
});

it('sorts a list A–Z in natural order after confirming, including names in the snapshot', async () => {
  const site10 = value({ name: 'Site 10', sortOrder: 0 });
  const site2 = value({ name: 'site 2', sortOrder: 1, isActive: false });
  const alpha = value({ name: 'Alpha', sortOrder: 2 });
  list.mockResolvedValue(page([site10, site2, alpha]));
  request.mockResolvedValue(alpha);
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Sort A–Z' }),
  );
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByText('Sort Departments A–Z?')).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Sort' }));
  expect(request).toHaveBeenCalledExactlyOnceWith('/lookups/reorder', {
    method: 'POST',
    json: {
      type: 'DEPARTMENT',
      order: [
        [alpha.id, 2, 'Alpha'],
        [site2.id, 1, 'site 2'],
        [site10.id, 0, 'Site 10'],
      ],
    },
    csrfToken: 'csrf',
  });
});

it('saves nothing when sorting is cancelled', async () => {
  list.mockResolvedValue(page([second, first]));
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Sort A–Z' }),
  );
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Cancel',
    }),
  );
  expect(request).not.toHaveBeenCalled();
});

it.each([
  { action: 'drag', status: 409 },
  { action: 'sort', status: 409 },
  { action: 'sort', status: 413 },
])(
  'reloads server order after $action is rejected with $status',
  async ({ action, status }) => {
    const conflict =
      'The list changed. Review the refreshed order and try again.';
    const oversized =
      'This list exceeds the 1 MB reorder limit. The current order has been reloaded.';
    const third = value({ name: 'Roxas', sortOrder: 2 });
    const fresh = value({ name: 'New server row' });
    list
      .mockResolvedValueOnce(
        page([{ ...second, sortOrder: 0 }, { ...first, sortOrder: 1 }, third]),
      )
      .mockResolvedValue(page([fresh, first]));
    request.mockRejectedValueOnce(
      new ApiError(status, {
        code: status === 409 ? 'CONFLICT' : 'PAYLOAD_TOO_LARGE',
        message: status === 409 ? conflict : 'Too large',
      }),
    );
    show();
    if (action === 'drag') {
      layOutRows();
      try {
        (
          await screen.findByRole('button', { name: 'Reorder Pinamalayan' })
        ).focus();
        await userEvent.keyboard(' ');
        await userEvent.keyboard('{ArrowDown}');
        await userEvent.keyboard(' ');
      } finally {
        vi.restoreAllMocks();
      }
    } else {
      await userEvent.click(
        await screen.findByRole('button', { name: 'Sort A–Z' }),
      );
      await userEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Sort',
        }),
      );
    }
    expect(await screen.findByText(fresh.name)).toBeVisible();
    expect(
      await screen.findByText(status === 409 ? conflict : oversized),
    ).toBeInTheDocument();
    expect(screen.queryByText(third.name)).not.toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/lookups/reorder',
      expect.anything(),
    );
  },
);

it('reloads a list when the encoded request exceeds the local reorder limit', async () => {
  const longName = value({ name: '界'.repeat(350_000), sortOrder: 0 });
  const fresh = value({ name: 'New server row' });
  list
    .mockResolvedValueOnce(page([longName, { ...first, sortOrder: 1 }]))
    .mockResolvedValue(page([fresh, first]));
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Sort A–Z' }),
  );
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Sort',
    }),
  );
  expect(await screen.findByText(fresh.name)).toBeVisible();
  expect(
    await screen.findByText(
      'This list exceeds the 1 MB reorder limit. The current order has been reloaded.',
    ),
  ).toBeInTheDocument();
  expect(list).toHaveBeenCalledTimes(2);
  expect(request).not.toHaveBeenCalled();
});

it('saves nothing when the list is already sorted A–Z', async () => {
  list.mockResolvedValue(page([first, second]));
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Sort A–Z' }),
  );
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Sort',
    }),
  );
  expect(await screen.findByText('Already sorted A–Z')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('deactivates a value with its switch', async () => {
  list.mockResolvedValue(page([first]));
  request.mockResolvedValue({ ...first, isActive: false });
  show();
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Calapan active' }),
  );
  expect(request).toHaveBeenCalledWith('/lookups/' + first.id, {
    method: 'PATCH',
    json: { isActive: false },
    csrfToken: 'csrf',
  });
});

it('shows the empty, error, and forbidden states', async () => {
  list.mockResolvedValueOnce(page([]));
  show();
  expect(await screen.findByText('No departments yet')).toBeInTheDocument();
  expect(
    screen.getByRole('textbox', { name: 'New departments' }),
  ).toBeInTheDocument();
  cleanup();

  list.mockRejectedValueOnce(
    new ApiError(500, {
      code: 'INTERNAL_ERROR',
      message: 'Failed',
      requestId: 'req-1',
    }),
  );
  show();
  const error = await screen.findByRole('alert');
  expect(within(error).getByText(/req-1/)).toBeInTheDocument();
  cleanup();

  list.mockRejectedValueOnce(
    new ApiError(403, { code: 'FORBIDDEN', message: 'No' }),
  );
  show();
  expect(await screen.findByText('Access denied')).toBeInTheDocument();
});

it('keeps a changed rename when a background refresh fails (TC-UI-12)', async () => {
  list.mockResolvedValue(page([first]));
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Rename Calapan' }),
  );
  const field = screen.getByRole('textbox', { name: 'Name for Calapan' });
  await userEvent.type(field, ' City');
  await failRefresh(list);
  expect(field).toBeInTheDocument();
  expect(field).toHaveValue('Calapan City');
});

it('keeps a changed rename while another value is switched (TC-UI-12)', async () => {
  list.mockResolvedValue(page([first, second]));
  request.mockResolvedValue(second);
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Rename Calapan' }),
  );
  const field = screen.getByRole('textbox', { name: 'Name for Calapan' });
  await userEvent.type(field, ' City');
  await userEvent.click(
    screen.getByRole('switch', { name: second.name + ' active' }),
  );
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
  await vi.waitFor(() =>
    expect(
      screen.getByRole('switch', { name: second.name + ' active' }),
    ).toBeEnabled(),
  );
  expect(field).toBeInTheDocument();
  expect(field).toHaveValue('Calapan City');
});

it('does not ask about a rename that was saved while the list refreshes (TC-UI-12)', async () => {
  list.mockResolvedValueOnce(page([first]));
  list.mockReturnValue(new Promise(() => undefined));
  request.mockResolvedValue(first);
  show();
  await userEvent.click(
    await screen.findByRole('button', { name: 'Rename Calapan' }),
  );
  const field = screen.getByRole('textbox', { name: 'Name for Calapan' });
  await userEvent.type(field, ' City{Enter}');
  await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  await userEvent.type(field, '{Escape}');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(field).not.toBeInTheDocument();
});
