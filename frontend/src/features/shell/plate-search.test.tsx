// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import { clearRecentVehicles, PlateSearch } from './plate-search';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: navigation.push }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

const USER_ID = 'user-1';
const VEHICLE_ID = '0b9f1c52-6a4e-4d1f-9a37-2f8e7c1d5a10';

function show(list: ReturnType<typeof getBrowserApi>['list']): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PlateSearch userId={USER_ID} />
    </QueryClientProvider>,
  );
}

function found(data: { id: string; plateNumber: string }[]) {
  return vi.fn().mockResolvedValue({
    data: data.map((vehicle) => ({
      ...vehicle,
      brand: 'Mitsubishi',
      model: 'L300',
    })),
    meta: { page: 1, pageSize: 10, totalItems: data.length, totalPages: 1 },
  });
}

it('lists matching vehicles and opens the chosen profile', async () => {
  const list = found([{ id: VEHICLE_ID, plateNumber: 'NBC 1234' }]);
  show(list);
  const user = userEvent.setup();

  await user.click(screen.getByRole('button', { name: 'Search by plate' }));
  await user.type(screen.getByRole('combobox'), 'nbc');
  await user.click(await screen.findByRole('option', { name: /NBC 1234/ }));

  expect(list).toHaveBeenCalledWith(
    '/vehicles?q=nbc&pageSize=10',
    expect.anything(),
  );
  expect(navigation.push).toHaveBeenCalledWith('/vehicles/' + VEHICLE_ID);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('keeps a plate the API matched without its dash', async () => {
  show(found([{ id: VEHICLE_ID, plateNumber: 'NBC 1234' }]));
  const user = userEvent.setup();

  await user.click(screen.getByRole('button', { name: 'Search by plate' }));
  await user.type(screen.getByRole('combobox'), 'nbc-1234');

  expect(
    await screen.findByRole('option', { name: /NBC 1234/ }),
  ).toBeInTheDocument();
});

it('lists a chosen vehicle under Recent next time', async () => {
  show(found([{ id: VEHICLE_ID, plateNumber: 'NBC 1234' }]));
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Search by plate' }));
  await user.type(screen.getByRole('combobox'), 'nbc');
  await user.click(await screen.findByRole('option', { name: /NBC 1234/ }));

  await user.click(screen.getByRole('button', { name: 'Search by plate' }));

  expect(screen.getByRole('group', { name: 'Recent' })).toHaveTextContent(
    'NBC 1234',
  );
});

it('opens a recent vehicle without searching', async () => {
  localStorage.setItem(
    'ignition.plate-search.recent.' + USER_ID,
    JSON.stringify([
      {
        id: VEHICLE_ID,
        plateNumber: 'NBC 1234',
        brand: 'Isuzu',
        model: 'D-Max',
      },
    ]),
  );
  const list = found([]);
  show(list);
  const user = userEvent.setup();

  await user.click(screen.getByRole('button', { name: 'Search by plate' }));
  await user.click(screen.getByRole('option', { name: /NBC 1234/ }));

  expect(navigation.push).toHaveBeenCalledWith('/vehicles/' + VEHICLE_ID);
  expect(list).not.toHaveBeenCalled();
});

it('opens with Ctrl+K', async () => {
  show(found([]));
  const user = userEvent.setup();

  await user.keyboard('{Control>}k{/Control}');

  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});

it('shows no recent vehicles after they are cleared', async () => {
  show(found([{ id: VEHICLE_ID, plateNumber: 'NBC 1234' }]));
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Search by plate' }));
  await user.type(screen.getByRole('combobox'), 'nbc');
  await user.click(await screen.findByRole('option', { name: /NBC 1234/ }));

  clearRecentVehicles(USER_ID);
  await user.keyboard('{Control>}k{/Control}');

  expect(screen.getByRole('combobox')).toBeInTheDocument();
  expect(screen.queryByRole('option')).toBeNull();
});

it('ignores a keydown without a key, as browser autofill sends', () => {
  show(found([]));
  const errors = vi.fn();
  window.addEventListener('error', errors);

  document.dispatchEvent(new Event('keydown'));

  window.removeEventListener('error', errors);
  expect(errors).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('says when no vehicles match', async () => {
  show(found([]));
  const user = userEvent.setup();

  await user.click(screen.getByRole('button', { name: 'Search by plate' }));
  await user.type(screen.getByRole('combobox'), 'zzz');

  expect(await screen.findByText('No vehicles match')).toBeInTheDocument();
});

it('shows the request ID when the search fails', async () => {
  show(
    vi.fn().mockRejectedValue(
      new ApiError(500, {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected error',
        requestId: 'req-42',
      }),
    ),
  );
  const user = userEvent.setup();

  await user.click(screen.getByRole('button', { name: 'Search by plate' }));
  await user.type(screen.getByRole('combobox'), 'nbc');

  expect(
    await screen.findByText(/Unable to search vehicles/),
  ).toHaveTextContent('Request ID req-42');
});
