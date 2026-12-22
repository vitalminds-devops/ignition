import { addOutboxEntry, outboxStore } from './outbox-store';
import type { NewOutboxEntry, OutboxPhoto, QueuedEntry } from './outbox-store';
import { sendOutbox } from './send-outbox';
import { listOwnEntries } from './use-outbox';
import {
  OUTBOX_EDIT_CONFLICT,
  OutboxDraftError,
  outboxEditorBlock,
  recoveryAction,
} from './outbox-recovery';

/** A photo picked on a driver form: the resized file, and its upload id once uploaded. */
export interface PickedPhoto {
  file: File;
  fileId: string | null;
}

export type QueueInput = Omit<
  NewOutboxEntry,
  'localId' | 'userId' | 'capturedAt'
>;

export const QUEUED_MESSAGE = 'Saved on this phone · Waiting to send';

/**
 * Whether a save goes to the outbox instead of the API (AC-42.1): no signal, a
 * photo that couldn't upload, or waiting entries a direct save would overtake.
 */
export async function shouldQueue(
  userId: string,
  photos: (PickedPhoto | undefined)[],
): Promise<boolean> {
  if (!navigator.onLine || photos.some((photo) => photo && !photo.fileId))
    return true;
  const entries = await listOwnEntries(userId);
  return entries.some(({ status }) => status !== 'NEEDS_ATTENTION');
}

export function toOutboxPhoto(
  field: string,
  category: OutboxPhoto['category'],
  photo: PickedPhoto,
): OutboxPhoto {
  return { field, category, file: photo.file, fileId: photo.fileId };
}

/**
 * Queues a new entry, or puts an edited Needs attention entry back in its place
 * as Waiting. End Trip and wash corrections keep their original attempt and
 * available upload. Start Trip corrections and key conflicts get a fresh attempt.
 */
export async function queueEntry(
  userId: string,
  input: QueueInput,
  replacing?: QueuedEntry,
  capturedAt = new Date().toISOString(),
): Promise<void> {
  if (replacing) {
    if (replacing.userId !== userId)
      throw new OutboxDraftError(OUTBOX_EDIT_CONFLICT);
    const block = outboxEditorBlock(replacing);
    if (block) throw new OutboxDraftError(block);
    const refreshAttempt =
      replacing.kind === 'START_TRIP' ||
      replacing.error?.code === 'IDEMPOTENCY_KEY_REUSED';
    const updated = await outboxStore.update(replacing, {
      payload: input.payload,
      summary: input.summary,
      confirmWarnings: input.confirmWarnings,
      idempotencyKey: refreshAttempt
        ? crypto.randomUUID()
        : replacing.idempotencyKey,
      photos: refreshAttempt
        ? input.photos.map((photo) => ({ ...photo, fileId: null }))
        : input.photos,
      status: 'WAITING',
      error: null,
    });
    if (!updated) throw new OutboxDraftError(OUTBOX_EDIT_CONFLICT);
  } else {
    await addOutboxEntry({
      ...input,
      userId,
      localId: crypto.randomUUID(),
      capturedAt,
    });
  }
  sendOutbox(undefined, true).catch((error: unknown) => {
    // The entry is saved; the next open, `online` event, or Send now retries.
    console.warn('Outbox send failed', error);
  });
}

export async function retryQueuedCapture(entry: QueuedEntry): Promise<boolean> {
  if (
    entry.status !== 'NEEDS_ATTENTION' ||
    recoveryAction(entry.error) !== 'retry'
  )
    return false;
  return !!(await outboxStore.update(entry, {
    status: 'WAITING',
    error: null,
  }));
}
