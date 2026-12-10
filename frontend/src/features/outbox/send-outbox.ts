import type { Session } from '@/features/auth/session';
import { checklistUrl } from '@/features/trips/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import type { createApiClient } from '@/lib/api-client';
import { outboxStore } from './outbox-store';
import type { OutboxError, OutboxStore, QueuedEntry } from './outbox-store';

/** DONE: nothing left to send now. SIGN_IN_NEEDED: paused until sign-in. RETRY_LATER: no signal or a busy server. */
export type SendResult = 'DONE' | 'SIGN_IN_NEEDED' | 'RETRY_LATER';

export interface SendDependencies {
  store: OutboxStore;
  api: Pick<ReturnType<typeof createApiClient>, 'request' | 'upload'>;
}

type EntryOutcome =
  | { kind: 'SAVED'; id: string }
  | { kind: 'NEEDS_ATTENTION' }
  | { kind: 'STOP'; result: SendResult };

/** 403s about the session, not the entry: a newer sign-in replaced it, or the password must change first. */
const SIGN_IN_CODES = new Set([
  'CSRF_TOKEN_INVALID',
  'PASSWORD_CHANGE_REQUIRED',
]);
const INVALID_ENTRY = 'INVALID_ENTRY';

let running: Promise<SendResult> | null = null;

/**
 * Sends the signed-in user's waiting entries, oldest first (AC-42.2). Calls
 * made while a send is running join it, so the `online` event, app open, and
 * Send now never send the same entry twice at once.
 */
export function sendOutbox(
  dependencies?: SendDependencies,
): Promise<SendResult> {
  running ??= sendWaiting(
    dependencies ?? { store: outboxStore, api: getBrowserApi() },
  ).finally(() => {
    running = null;
  });
  return running;
}

async function sendWaiting(deps: SendDependencies): Promise<SendResult> {
  const entries = await deps.store.list();
  if (!entries.some(({ status }) => status === 'WAITING')) return 'DONE';
  let session: Session;
  try {
    // Checks the session first and gets a fresh CSRF token for this send.
    session = await deps.api.request<Session>('/auth/me');
  } catch (error) {
    return stopReason(error) ?? 'RETRY_LATER';
  }
  // BR-38: another user's entries wait, untouched, for that user's session.
  const own = entries.filter(({ userId }) => userId === session.user.id);
  const startIds = new Map<string, string>();
  for (const stored of own) {
    if (stored.status !== 'WAITING') continue;
    const entry = withStartId(stored, startIds);
    // An end trip waits until its offline start is saved (AC-42.4).
    if (entry.startLocalId) continue;
    const outcome = await sendEntry(entry, deps, session.csrfToken);
    if (outcome.kind === 'STOP') return outcome.result;
    if (outcome.kind === 'NEEDS_ATTENTION') continue;
    if (entry.kind === 'START_TRIP') startIds.set(entry.localId, outcome.id);
    await deps.store.settle(
      entry.seq,
      endTripsOf(own, entry.localId, outcome.id),
    );
  }
  return 'DONE';
}

async function sendEntry(
  entry: QueuedEntry,
  { store, api }: SendDependencies,
  csrfToken: string,
): Promise<EntryOutcome> {
  let current = entry;
  try {
    for (const [index, photo] of entry.photos.entries()) {
      if (photo.fileId) continue;
      const body = new FormData();
      body.set('file', photo.file);
      body.set('category', photo.category);
      const { id } = await api.upload<{ id: string }>('/files', {
        body,
        csrfToken,
      });
      // Kept before the record is sent, so a retry reuses it (AC-42.5).
      current = {
        ...current,
        photos: current.photos.map((item, at) =>
          at === index ? { ...item, fileId: id } : item,
        ),
      };
      await store.put(current);
    }
    const saved = await api.request<{ id: string }>(recordPath(current), {
      method: 'POST',
      csrfToken,
      headers: { 'Idempotency-Key': current.idempotencyKey },
      json: recordBody(current),
    });
    return { kind: 'SAVED', id: saved.id };
  } catch (error) {
    const result = stopReason(error);
    if (result) return { kind: 'STOP', result };
    await store.put({
      ...current,
      status: 'NEEDS_ATTENTION',
      error: toOutboxError(error),
    });
    return { kind: 'NEEDS_ATTENTION' };
  }
}

/** Why sending must stop, or null when only this entry failed (AC-43.1). */
function stopReason(error: unknown): SendResult | null {
  if (error instanceof ApiError) {
    if (error.status === 401 || SIGN_IN_CODES.has(error.code))
      return 'SIGN_IN_NEEDED';
    const isTransient =
      error.status >= 500 ||
      error.status === 429 ||
      error.code === 'IDEMPOTENCY_IN_PROGRESS' ||
      // A captive portal or proxy page instead of the API.
      error.code === 'INVALID_RESPONSE';
    return isTransient ? 'RETRY_LATER' : null;
  }
  if (isNetworkError(error)) return 'RETRY_LATER';
  throw error;
}

/** fetch and XHR network failures, timeouts, and aborts: no signal, not a refusal. */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError || error instanceof DOMException;
}

function toOutboxError(error: unknown): OutboxError {
  if (error instanceof ApiError)
    return { code: error.code, message: error.message, details: error.details };
  throw error;
}

function withStartId(
  entry: QueuedEntry,
  startIds: Map<string, string>,
): QueuedEntry {
  const checklistId = entry.startLocalId && startIds.get(entry.startLocalId);
  return checklistId ? { ...entry, checklistId, startLocalId: null } : entry;
}

function endTripsOf(
  entries: QueuedEntry[],
  startLocalId: string,
  checklistId: string,
): QueuedEntry[] {
  return entries
    .filter((entry) => entry.startLocalId === startLocalId)
    .map((entry) => ({ ...entry, checklistId, startLocalId: null }));
}

function recordPath(entry: QueuedEntry): string {
  if (entry.kind === 'START_TRIP') return '/checklists';
  if (entry.kind === 'CAR_WASH') return '/car-washes';
  // An end trip without its checklist must not stop every entry behind it.
  if (!entry.checklistId)
    throw new ApiError(422, {
      code: INVALID_ENTRY,
      message: 'This end trip has no trip to end.',
    });
  return checklistUrl(entry.checklistId) + '/complete';
}

function recordBody(entry: QueuedEntry): Record<string, unknown> {
  const photoIds = Object.fromEntries(
    entry.photos.map(({ field, fileId }) => [field, fileId]),
  );
  return {
    ...entry.payload,
    ...photoIds,
    capturedAt: entry.capturedAt,
    // Only end trip takes confirmations; the create schemas reject the field.
    ...(entry.confirmWarnings.length
      ? { confirmWarnings: entry.confirmWarnings }
      : {}),
  };
}
