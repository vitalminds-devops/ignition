// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TutorialProvider } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { TripDetail, TripEdit } from './trip-detail';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/m/trips/trip-1',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const pages = [
  ['Trip', <TripDetail key="detail" id="trip-1" />],
  ['Edit trip', <TripEdit key="edit" id="trip-1" csrfToken="csrf" />],
] as const;

function show(page: React.ReactNode, request: () => Promise<unknown>): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request: vi.fn().mockImplementation(request),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TutorialProvider userId="driver-1">{page}</TutorialProvider>
    </QueryClientProvider>,
  );
}

const mainHeading = (name: string) =>
  screen.getByRole('heading', { level: 1, name });

it.each(pages)(
  'keeps the %s heading while the trip loads (TC-UI-11)',
  (title, page) => {
    show(page, () => new Promise(() => undefined));
    expect(mainHeading(title)).toBeVisible();
  },
);

it.each(pages)(
  'keeps the %s heading when the trip does not exist (TC-UI-11)',
  async (title, page) => {
    show(page, () =>
      Promise.reject(
        new ApiError(404, { code: 'NOT_FOUND', message: 'Not found' }),
      ),
    );
    expect(await screen.findByText('Trip not found')).toBeVisible();
    expect(mainHeading(title)).toBeVisible();
  },
);

it('keeps the Edit trip heading when the trip can no longer be edited (TC-UI-11)', async () => {
  show(pages[1][1], () =>
    Promise.resolve({ status: 'COMPLETED', allowedActions: [] }),
  );
  expect(
    await screen.findByText('This trip can no longer be edited'),
  ).toBeVisible();
  expect(mainHeading('Edit trip')).toBeVisible();
});
