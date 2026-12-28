// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { JobOrdersList } from './job-orders-list';

const navigation = vi.hoisted(() => ({ params: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function show(
  canApprove: boolean,
  params = '',
  list = vi.fn().mockResolvedValue({
    data: [],
    meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
  }),
): void {
  navigation.params = params;
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <JobOrdersList canCreate canApprove={canApprove} csrfToken="csrf" />
    </QueryClientProvider>,
  );
}

it.each([
  ['All job orders', '', 'No job orders yet.'],
  [
    'Awaiting my approval',
    'awaitingMyApproval=true',
    'Nothing is waiting for your approval.',
  ],
])(
  'shows the list in the %s tab panel (TC-UI-11)',
  async (tab, params, text) => {
    show(true, params);
    const panel = within(await screen.findByRole('tabpanel', { name: tab }));
    expect(await panel.findByText(text)).toBeTruthy();
    expect(
      panel.getByRole('group', { name: 'Job order filters' }),
    ).toBeTruthy();
  },
);

it('shows the list without tabs to someone who cannot approve (TC-UI-11)', async () => {
  show(false);
  expect(await screen.findByText('No job orders yet.')).toBeTruthy();
  expect(screen.queryByRole('tab')).toBeNull();
  expect(screen.queryByRole('tabpanel')).toBeNull();
});

it('keeps one main heading when the list fails to load (TC-UI-11)', async () => {
  show(false, '', vi.fn().mockRejectedValue(new Error('offline')));
  expect(
    await screen.findByRole('heading', {
      level: 2,
      name: 'Something went wrong',
    }),
  ).toBeTruthy();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
});
