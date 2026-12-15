import type { FileCategory } from '@/components/forms/file-upload';
import type { VehicleRef } from '@/features/trips/api';
import type { ApiErrorDetail } from '@/lib/api-client';

export type OutboxKind = 'START_TRIP' | 'END_TRIP' | 'CAR_WASH';
export type OutboxStatus = 'WAITING' | 'NEEDS_ATTENTION';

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
}

export interface OutboxStore {
  /** Every entry, oldest first. */
  list(): Promise<QueuedEntry[]>;
  put(entry: QueuedEntry): Promise<void>;
  /** Removes a saved entry and writes the entries it updates, in one transaction. */
  settle(seq: number, updated: QueuedEntry[]): Promise<void>;
}

const DB_NAME = 'ignition-outbox';
const DB_VERSION = 1;
const ENTRIES = 'entries';
/** Fired on `window` after every outbox write, so open pages show the change. */
export const OUTBOX_CHANGED = 'ignition:outbox-changed';

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(ENTRIES, {
        keyPath: 'seq',
        autoIncrement: true,
      });
    request.onsuccess = () => resolve(request.result);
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

async function write(
  change: (entries: IDBObjectStore) => IDBRequest | void,
): Promise<IDBValidKey | undefined> {
  const transaction = (await openDatabase()).transaction(ENTRIES, 'readwrite');
  const request = change(transaction.objectStore(ENTRIES));
  await finish(transaction);
  window.dispatchEvent(new Event(OUTBOX_CHANGED));
  return request?.result as IDBValidKey | undefined;
}

export const outboxStore: OutboxStore = {
  async list(): Promise<QueuedEntry[]> {
    const transaction = (await openDatabase()).transaction(ENTRIES);
    const request = transaction.objectStore(ENTRIES).getAll();
    await finish(transaction);
    return request.result as QueuedEntry[];
  },
  async put(entry: QueuedEntry): Promise<void> {
    await write((entries) => entries.put(entry));
  },
  async settle(seq: number, updated: QueuedEntry[]): Promise<void> {
    await write((entries) => {
      entries.delete(seq);
      for (const entry of updated) entries.put(entry);
    });
  },
};

/** Removes entries the driver discarded, in one transaction (AC-43.1). */
export async function discardOutboxEntries(seqs: number[]): Promise<void> {
  await write((entries) => {
    for (const seq of seqs) entries.delete(seq);
  });
}

/** Queues an entry as Waiting to send, and asks the browser to keep the outbox when storage runs low. */
export async function addOutboxEntry(
  entry: NewOutboxEntry,
): Promise<QueuedEntry> {
  const waiting = { ...entry, status: 'WAITING' as const, error: null };
  const seq = await write((entries) => entries.add(waiting));
  await requestPersistence();
  return { ...waiting, seq: Number(seq) };
}

async function requestPersistence(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch (error) {
    // The entry is already saved; persistence only lowers the eviction risk.
    console.warn('Persistent storage request failed', error);
  }
}
