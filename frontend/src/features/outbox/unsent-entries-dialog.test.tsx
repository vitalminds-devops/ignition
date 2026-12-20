// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { outboxStore } from './outbox-store';
import type { QueuedEntry } from './outbox-store';
import {
  countUnsentEntries,
  UnsentEntriesDialog,
} from './unsent-entries-dialog';

vi.mock('./outbox-store', () => ({ outboxStore: { list: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function owned(userId: string, status: QueuedEntry['status']) {
  return { userId, status } as QueuedEntry;
}

it('counts this user’s waiting, submitting, and Needs attention entries only', async () => {
  vi.mocked(outboxStore.list).mockResolvedValue([
    owned('user-driver', 'SUBMITTING'),
    owned('user-driver', 'WAITING'),
    owned('user-driver', 'NEEDS_ATTENTION'),
    owned('user-other', 'WAITING'),
    owned('user-other', 'SUBMITTING'),
  ]);

  expect(await countUnsentEntries('user-driver')).toBe(3);
});

it('warns with the count and signs out only when confirmed', async () => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <UnsentEntriesDialog count={3} onConfirm={onConfirm} onCancel={onCancel} />,
  );

  expect(
    screen.getByText("3 entries on this phone haven't been sent"),
  ).toBeTruthy();
  expect(
    screen.getByText(
      'They stay on this phone and are sent after you sign in again.',
    ),
  ).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(onConfirm).toHaveBeenCalled();
});

it('stays signed in when the driver goes back', async () => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <UnsentEntriesDialog count={1} onConfirm={onConfirm} onCancel={onCancel} />,
  );

  await userEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));

  expect(onCancel).toHaveBeenCalled();
  expect(onConfirm).not.toHaveBeenCalled();
});
