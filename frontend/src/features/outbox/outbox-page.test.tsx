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
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from './driver-user';
import { OutboxPage } from './outbox-page';
import { discardOutboxEntries, outboxStore } from './outbox-store';
import type { QueuedEntry } from './outbox-store';

vi.mock('./outbox-store', () => ({
  OUTBOX_CHANGED: 'ignition:outbox-changed',
  outboxStore: { list: vi.fn(), update: vi.fn() },
  discardOutboxEntries: vi.fn(),
}));
const sendOutbox = vi.hoisted(() => vi.fn());
vi.mock('./send-outbox', () => ({ sendOutbox }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const DRIVER_ID = 'user-driver';
const vehicle = {
  id: 'vehicle-1',
  plateNumber: 'NBC 1234',
  brand: 'Toyota',
  model: 'Hilux',
};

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
    summary: { vehicle, odometerIn: null },
    status: 'WAITING',
    error: null,
    ...overrides,
  };
}

const refusedStart = entry({
  seq: 1,
  localId: 'start-1',
  kind: 'START_TRIP',
  status: 'NEEDS_ATTENTION',
  error: {
    code: 'ODOMETER_BELOW_PREVIOUS',
    message: 'The odometer is below the last reading.',
    details: [
      { field: 'odometerIn', message: 'The last odometer out is 48,300.0.' },
    ],
  },
});
const waitingEnd = entry({
  seq: 2,
  localId: 'end-1',
  kind: 'END_TRIP',
  startLocalId: 'start-1',
});
const otherUsers = entry({ seq: 3, userId: 'user-other' });

function show(entries: QueuedEntry[]) {
  vi.mocked(outboxStore.list).mockResolvedValue(entries);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DriverUserProvider userId={DRIVER_ID}>
        <OutboxPage />
      </DriverUserProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(discardOutboxEntries).mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('lists this driver’s entries by status, with the reason and an edit link', async () => {
  show([refusedStart, waitingEnd, otherUsers]);

  const attention = await screen.findByRole('region', {
    name: 'Needs attention · 1',
  });
  expect(
    within(attention).getByText('The odometer is below the last reading.'),
  ).toBeTruthy();
  expect(
    within(attention).getByText('The last odometer out is 48,300.0.'),
  ).toBeTruthy();
  expect(
    within(attention).getByRole('link', { name: 'Edit' }).getAttribute('href'),
  ).toBe('/m/trips/new?entry=start-1');
  const waiting = screen.getByRole('region', { name: 'Waiting to send · 1' });
  expect(within(waiting).getByText('End trip')).toBeTruthy();
  expect(within(waiting).queryByRole('link', { name: 'Edit' })).toBeNull();
});

it('retries a future capture from Needs attention without replacing its attempted entry', async () => {
  const future = entry({
    status: 'NEEDS_ATTENTION',
    error: {
      code: 'CAPTURED_AT_OUT_OF_RANGE',
      message: 'Capture time is too far ahead.',
      details: [
        { field: 'capturedAt', code: 'FUTURE', message: 'Try again later.' },
      ],
    },
  });
  vi.mocked(outboxStore.update).mockResolvedValue({
    ...future,
    status: 'WAITING',
    error: null,
  });
  sendOutbox.mockResolvedValue('DONE');
  show([future]);
  await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(outboxStore.update).toHaveBeenCalledExactlyOnceWith(future, {
    status: 'WAITING',
    error: null,
  });
  await waitFor(() =>
    expect(sendOutbox).toHaveBeenCalledExactlyOnceWith(undefined, true),
  );
});

it('counts a submitting entry while its record write is pending and disables discard', async () => {
  show([entry({ status: 'SUBMITTING' })]);
  const sending = await screen.findByText('Submitting record');
  const row = within(sending.closest('li')!);
  expect(row.queryByRole('button', { name: 'Discard' })).toBeNull();
  expect(row.queryByRole('link', { name: 'Edit' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Send now' })).toBeEnabled();
});

it('links a start refused for the driver’s own open trip instead of showing its id', async () => {
  show([
    entry({
      localId: 'start-2',
      kind: 'START_TRIP',
      status: 'NEEDS_ATTENTION',
      error: {
        code: 'CHECKLIST_OPEN_EXISTS',
        message:
          'This vehicle already has an open checklist. Complete it first.',
        details: [{ field: 'openChecklistId', message: 'open-1' }],
      },
    }),
  ]);

  const attention = await screen.findByRole('region', {
    name: 'Needs attention · 1',
  });
  expect(
    within(attention)
      .getByRole('link', { name: 'Open that trip' })
      .getAttribute('href'),
  ).toBe('/m/trips/open-1');
  expect(within(attention).queryByText('open-1')).toBeNull();
});

it('discards a start trip together with its waiting end trip after asking', async () => {
  show([refusedStart, waitingEnd]);
  const attention = await screen.findByRole('region', {
    name: 'Needs attention · 1',
  });

  await userEvent.click(
    within(attention).getByRole('button', { name: 'Discard' }),
  );
  const dialog = await screen.findByRole('alertdialog');
  expect(
    within(dialog).getByText(/Its end trip.*is discarded too/),
  ).toBeTruthy();
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Discard' }),
  );

  expect(discardOutboxEntries).toHaveBeenCalledWith(refusedStart);
});

it('keeps the entry when the driver chooses Keep', async () => {
  show([waitingEnd]);
  await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));

  await userEvent.click(await screen.findByRole('button', { name: 'Keep' }));

  expect(discardOutboxEntries).not.toHaveBeenCalled();
});

it('asks the driver to sign in when Send now finds the session expired', async () => {
  sendOutbox.mockResolvedValue('SIGN_IN_NEEDED');
  show([waitingEnd]);

  await userEvent.click(
    await screen.findByRole('button', { name: 'Send now' }),
  );

  expect(await screen.findByText('Sign in to send.')).toBeTruthy();
  expect(
    screen.getByRole('link', { name: 'Sign in' }).getAttribute('href'),
  ).toBe('/login');
});

it('says nothing is waiting when the outbox is empty', async () => {
  show([otherUsers]);

  expect(await screen.findByText('Nothing waiting')).toBeTruthy();
});
