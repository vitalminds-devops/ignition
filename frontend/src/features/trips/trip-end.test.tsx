// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { TutorialProvider } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { TripEndPage } from './trip-end';

const navigation = vi.hoisted(() => ({ params: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/m/trips/end',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navigation.params),
}));
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('@/features/outbox/use-outbox', () => ({
  useOutboxDraft: () => ({}),
  useOutboxEntries: () => ({ isPending: false, entries: [] }),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function show(params: string, request = vi.fn()): void {
  navigation.params = params;
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DriverUserProvider userId="driver-1">
        <TutorialProvider userId="driver-1">
          <TripEndPage csrfToken="csrf" />
        </TutorialProvider>
      </DriverUserProvider>
    </QueryClientProvider>,
  );
}

const mainHeading = () =>
  screen.getByRole('heading', { level: 1, name: 'End trip' });

it.each([
  ['no trip', '', 'Trip not found'],
  [
    'an entry already sent',
    'entry=sent',
    'This entry is no longer in the Outbox',
  ],
  [
    'a start already sent',
    'start=sent',
    'This trip was sent. End it from Home.',
  ],
])('keeps the main heading with %s (TC-UI-11)', (_, params, message) => {
  show(params);
  expect(screen.getByText(message)).toBeTruthy();
  expect(mainHeading()).toBeTruthy();
});

it('keeps the main heading while the trip loads (TC-UI-11)', () => {
  show(
    'id=trip-1',
    vi.fn(() => new Promise(() => undefined)),
  );
  expect(mainHeading()).toBeTruthy();
});

it('keeps the main heading when the trip does not exist (TC-UI-11)', async () => {
  show(
    'id=trip-1',
    vi
      .fn()
      .mockRejectedValue(
        new ApiError(404, { code: 'NOT_FOUND', message: 'Not found' }),
      ),
  );
  expect(await screen.findByText('Trip not found')).toBeTruthy();
  expect(mainHeading()).toBeTruthy();
});
