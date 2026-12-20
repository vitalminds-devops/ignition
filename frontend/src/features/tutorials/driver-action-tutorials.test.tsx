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
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { OutboxPage } from '@/features/outbox/outbox-page';
import {
  discardOutboxEntries,
  outboxStore,
} from '@/features/outbox/outbox-store';
import type { QueuedEntry } from '@/features/outbox/outbox-store';
import { IosInstallSteps } from '@/features/pwa/ios-install-steps';
import { setupRadixDom } from '@/test/radix';
import { setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import { TutorialProvider } from './tutorial-provider';

// TC-45.2 and TC-45.4 (T-7.14): Outbox and install action tutorials.

setupRadixDom();
setupTutorialLayout();

vi.mock('@/features/outbox/outbox-store', () => ({
  OUTBOX_CHANGED: 'ignition:outbox-changed',
  outboxStore: { list: vi.fn() },
  discardOutboxEntries: vi.fn(),
}));
const sendOutbox = vi.hoisted(() => vi.fn());
vi.mock('@/features/outbox/send-outbox', () => ({ sendOutbox }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const DRIVER_ID = 'driver-action-user';
function entry(overrides: Partial<QueuedEntry>): QueuedEntry {
  return {
    seq: 1,
    localId: 'local-1',
    userId: DRIVER_ID,
    kind: 'CAR_WASH',
    payload: {},
    photos: [],
    capturedAt: '2026-12-08T01:00:00.000Z',
    idempotencyKey: 'key-1',
    confirmWarnings: [],
    checklistId: null,
    startLocalId: null,
    summary: {
      vehicle: {
        id: 'vehicle-1',
        plateNumber: 'NBC 1234',
        brand: 'Toyota',
        model: 'Hilux',
      },
      odometerIn: null,
    },
    status: 'WAITING',
    error: null,
    ...overrides,
  };
}

beforeEach(() => {
  markTutorialSeen(DRIVER_ID, 'page:outbox');
  sendOutbox.mockResolvedValue('SENT');
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderDriverPage(page: ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <DriverUserProvider userId={DRIVER_ID}>
        <TutorialProvider userId={DRIVER_ID}>{page}</TutorialProvider>
      </DriverUserProvider>
    </QueryClientProvider>,
  );
}

const tip = (name: string) => screen.findByRole('dialog', { name });
const waitForNoTip = (name: string) =>
  waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull());

it('sends the Outbox only on Continue after the first Send now, then directly', async () => {
  const user = userEvent.setup();
  vi.mocked(outboxStore.list).mockResolvedValue([entry({})]);
  renderDriverPage(<OutboxPage />);
  const send = await screen.findByRole('button', { name: 'Send now' });
  await waitFor(() => expect(send).toBeEnabled());

  await user.click(send);
  expect(await tip('Send your entries now')).toBeInTheDocument();
  expect(sendOutbox).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(sendOutbox).toHaveBeenCalledTimes(1));
  await waitForNoTip('Send your entries now');

  await user.click(send);
  await waitFor(() => expect(sendOutbox).toHaveBeenCalledTimes(2));
});

it('discards only from the dialog’s Discard after its tutorial', async () => {
  const user = userEvent.setup();
  vi.mocked(outboxStore.list).mockResolvedValue([
    entry({ seq: 1, localId: 'start-1', kind: 'START_TRIP' }),
    entry({
      seq: 2,
      localId: 'end-1',
      kind: 'END_TRIP',
      startLocalId: 'start-1',
    }),
  ]);
  renderDriverPage(<OutboxPage />);
  const [discardStart] = await screen.findAllByRole('button', {
    name: 'Discard',
  });
  await user.click(discardStart);

  expect(await tip('Check what discarding removes')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await tip('Discard the entry')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Discard the entry');
  expect(discardOutboxEntries).not.toHaveBeenCalled();

  const confirm = screen.getByRole('alertdialog', {
    name: 'Discard this entry?',
  });
  await user.click(within(confirm).getByRole('button', { name: 'Discard' }));
  await waitFor(() =>
    expect(discardOutboxEntries).toHaveBeenCalledWith(
      expect.objectContaining({ seq: 1, kind: 'START_TRIP' }),
    ),
  );
});

it('starts the install tutorial with the iPhone install card', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('navigator', {
    ...navigator,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    maxTouchPoints: 5,
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  renderDriverPage(<IosInstallSteps />);

  expect(await tip('Add Ignition to your Home Screen')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(
    await tip('Hide these steps if you don’t need them'),
  ).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitForNoTip('Hide these steps if you don’t need them');
  expect(screen.getByText('Install Ignition')).toBeInTheDocument();
});
