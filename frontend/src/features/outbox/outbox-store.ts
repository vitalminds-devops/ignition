import type { FileCategory } from '@/components/forms/file-upload';
import type { VehicleRef } from '@/features/trips/api';
import type { ApiErrorDetail } from '@/lib/api-client';
import { OutboxDraftError } from './outbox-recovery';

export type OutboxKind = 'START_TRIP' | 'END_TRIP' | 'CAR_WASH';
export type OutboxStatus = 'WAITING' | 'SUBMITTING' | 'NEEDS_ATTENTION';

export interface OutboxPhoto {
  /** The record field that takes the uploaded file id, e.g. `odometerInPhotoId`. */
  field: string;
  category: FileCategory;
  /** Already resized when it was taken, so it's uploaded as is. */
  file: File;
  fileId: string | null;
}

export interface OutboxError {
  code: string;
  message: string;
  details: ApiErrorDetail[];
}

/** What the Outbox page and the offline forms show; never sent to the API. */
export interface EntrySummary {
  vehicle: VehicleRef;
  /** Trips only: the start's odometer in, for the end trip checks on the phone. */
  odometerIn: string | null;
}

export interface NewOutboxEntry {
  localId: string;
  userId: string;
  kind: OutboxKind;
  /** The record body without photo ids, `capturedAt`, or `confirmWarnings`. */
  payload: Record<string, unknown>;
  photos: OutboxPhoto[];
  capturedAt: string;
  idempotencyKey: string;
  confirmWarnings: string[];
  /** End trip: the checklist's server id, or the local id of a start trip still in the outbox. */
  checklistId: string | null;
  startLocalId: string | null;
  summary: EntrySummary;
}

export interface QueuedEntry extends NewOutboxEntry {
  /** Queue order (first in, first out); phone clocks can drift, so never order by `capturedAt`. */
  seq: number;
  status: OutboxStatus;
  error: OutboxError | null;
  /** Older entries have no revision until their first update. */
  revision?: string;
  submittingAt?: number;
  /** Server errors in a row while sending this entry. */
  failures?: number;
}

export type EntryUpdate = Partial<
  Pick<
    QueuedEntry,
    | 'photos'
    | 'status'
    | 'error'
    | 'submittingAt'
    | 'failures'
    | 'idempotencyKey'
    | 'payload'
    | 'summary'
    | 'confirmWarnings'
  >
>;

export interface OutboxStore {
  /** Every entry, oldest first. */
  list(): Promise<QueuedEntry[]>;
  update(
    expected: QueuedEntry,
    changes: EntryUpdate,
  ): Promise<QueuedEntry | undefined>;
  /** Removes a saved entry and links any current dependent ends in the same transaction. */
  settle(entry: QueuedEntry, id: string): Promise<void>;
}

const DB_NAME = 'ignition-outbox';
const DB_VERSION = 2;
const ENTRIES = 'entries';
const SETTLED_STARTS = 'settled-starts';
const CAPTURE_WINDOW_MS = 7 * 86_400_000;
/** Fired on `window` after every outbox write, so open pages show the change. */
export const OUTBOX_CHANGED = 'ignition:outbox-changed';

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion === 0) {
        request.result.createObjectStore(ENTRIES, {
          keyPath: 'seq',
          autoIncrement: true,
        });
      }
      request.result.createObjectStore(SETTLED_STARTS, {
        keyPath: ['userId', 'localId'],
      });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = null;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      database = null;
      reject(request.error ?? new Error('The outbox could not be opened.'));
    };
  });
  return database;
}

function finish(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    const fail = () =>
      reject(transaction.error ?? new Error('The outbox could not be saved.'));
    transaction.onerror = fail;
    transaction.onabort = fail;
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('The outbox could not be saved.'));
  });
}

async function write<T>(
  change: (entries: IDBObjectStore, starts: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const transaction = (await openDatabase()).transaction(
    [ENTRIES, SETTLED_STARTS],
    'readwrite',
  );
  const completed = finish(transaction);
  const [value] = await Promise.all([
    change(
      transaction.objectStore(ENTRIES),
      transaction.objectStore(SETTLED_STARTS),
    ),
    completed,
  ]);
  window.dispatchEvent(new Event(OUTBOX_CHANGED));
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(OUTBOX_CHANGED);
    channel.postMessage(null);
    channel.close();
  }
  return value;
}

export function sameEntryRevision(
  current: QueuedEntry | undefined,
  expected: QueuedEntry,
): current is QueuedEntry {
  return (
    !!current &&
    current.userId === expected.userId &&
    current.localId === expected.localId &&
    current.status === expected.status &&
    current.idempotencyKey === expected.idempotencyKey &&
    current.revision === expected.revision
  );
}

interface SettledStart {
  userId: string;
  localId: string;
  checklistId: string;
  expiresAt: number;
}

export const outboxStore: OutboxStore = {
  async list(): Promise<QueuedEntry[]> {
    const transaction = (await openDatabase()).transaction(ENTRIES);
    const request = transaction.objectStore(ENTRIES).getAll();
    await finish(transaction);
    return request.result as QueuedEntry[];
  },
  async update(expected, changes) {
    return write(async (entries) => {
      const current = (await result(entries.get(expected.seq))) as
        QueuedEntry | undefined;
      if (!sameEntryRevision(current, expected)) return undefined;
      const updated = { ...current, ...changes, revision: crypto.randomUUID() };
      await result(entries.put(updated));
      return updated;
    });
  },
  async settle(entry, id) {
    await write(async (entries, starts) => {
      const current = (await result(entries.get(entry.seq))) as
        QueuedEntry | undefined;
      if (!sameEntryRevision(current, entry)) return;
      if (entry.kind === 'START_TRIP') {
        const now = Date.now();
        const [queued, settled] = await Promise.all([
          result(entries.getAll()) as Promise<QueuedEntry[]>,
          result(starts.getAll()) as Promise<SettledStart[]>,
        ]);
        for (const start of settled) {
          if (start.expiresAt <= now)
            starts.delete([start.userId, start.localId]);
        }
        starts.put({
          userId: entry.userId,
          localId: entry.localId,
          checklistId: id,
          expiresAt: now + CAPTURE_WINDOW_MS,
        } satisfies SettledStart);
        for (const dependent of queued) {
          if (
            dependent.userId === entry.userId &&
            dependent.startLocalId === entry.localId
          ) {
            // Relinking leaves the user's editable draft revision intact.
            entries.put({ ...dependent, checklistId: id, startLocalId: null });
          }
        }
      }
      await result(entries.delete(entry.seq));
    });
  },
};

/** Removes entries the driver discarded, in one transaction (AC-43.1). */
export async function discardOutboxEntries(
  entry: QueuedEntry,
): Promise<boolean> {
  return write(async (entries) => {
    const queued = (await result(entries.getAll())) as QueuedEntry[];
    const current = queued.find(({ seq }) => seq === entry.seq);
    if (
      !current ||
      current.userId !== entry.userId ||
      current.localId !== entry.localId ||
      current.status === 'SUBMITTING'
    )
      return false;
    for (const candidate of queued) {
      if (
        candidate.seq === current.seq ||
        (candidate.userId === current.userId &&
          candidate.startLocalId === current.localId)
      ) {
        entries.delete(candidate.seq);
      }
    }
    return true;
  });
}

/** Queues an entry as Waiting to send, and asks the browser to keep the outbox when storage runs low. */
export async function addOutboxEntry(
  entry: NewOutboxEntry,
): Promise<QueuedEntry> {
  const waiting = { ...entry, status: 'WAITING' as const, error: null };
  const saved = await write(async (entries, starts) => {
    let linked = waiting;
    if (entry.startLocalId) {
      const [settled, queued] = await Promise.all([
        result(starts.get([entry.userId, entry.startLocalId])) as Promise<
          SettledStart | undefined
        >,
        result(entries.getAll()) as Promise<QueuedEntry[]>,
      ]);
      if (settled && settled.expiresAt > Date.now()) {
        linked = {
          ...waiting,
          checklistId: settled.checklistId,
          startLocalId: null,
        };
      } else if (
        !queued.some(
          (start) =>
            start.userId === entry.userId &&
            start.localId === entry.startLocalId &&
            start.kind === 'START_TRIP',
        )
      ) {
        throw new OutboxDraftError(
          'The start was removed from the Outbox. Your draft is still here. Contact the office to correct the trip.',
        );
      }
    }
    const seq = await result(entries.add(linked));
    return { ...linked, seq: Number(seq) };
  });
  await requestPersistence();
  return saved;
}

async function requestPersistence(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch (error) {
    // The entry is already saved; persistence only lowers the eviction risk.
    console.warn('Persistent storage request failed', error);
  }
}
