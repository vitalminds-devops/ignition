import { addOutboxEntry, outboxStore } from './outbox-store';
import type { NewOutboxEntry, OutboxPhoto, QueuedEntry } from './outbox-store';
import { sendOutbox } from './send-outbox';
import { listOwnEntries } from './use-outbox';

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
  return entries.some(({ status }) => status === 'WAITING');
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
 * as Waiting with a new Idempotency-Key and its photos to upload again (unused
 * uploads are deleted after a day). Then starts a send.
 */
export async function queueEntry(
  userId: string,
  input: QueueInput,
  replacing?: QueuedEntry,
): Promise<void> {
  if (replacing) {
    await outboxStore.put({
      ...replacing,
      ...input,
      idempotencyKey: crypto.randomUUID(),
      photos: input.photos.map((photo) => ({ ...photo, fileId: null })),
      checklistId: replacing.checklistId,
      startLocalId: replacing.startLocalId,
      status: 'WAITING',
      error: null,
    });
  } else {
    await addOutboxEntry({
      ...input,
      userId,
      localId: crypto.randomUUID(),
      capturedAt: new Date().toISOString(),
    });
  }
  sendOutbox().catch((error: unknown) => {
    // The entry is saved; the next open, `online` event, or Send now retries.
    console.warn('Outbox send failed', error);
  });
}
