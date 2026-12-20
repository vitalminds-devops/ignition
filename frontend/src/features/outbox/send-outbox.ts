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
  | { kind: 'SAVED'; id: string; entry: QueuedEntry }
  | { kind: 'SKIP' }
  | { kind: 'STOP'; result: SendResult };

/** 403s about the session, not the entry: a newer sign-in replaced it, or the password must change first. */
const SIGN_IN_CODES = new Set([
  'CSRF_TOKEN_INVALID',
  'PASSWORD_CHANGE_REQUIRED',
]);
const INVALID_ENTRY = 'INVALID_ENTRY';

let running: Promise<SendResult> | null = null;
let rescan = false;
const RECLAIM_MS = 60_000;

/**
 * Sends the signed-in user's waiting entries, oldest first (AC-42.2). Calls
 * made while a send is running join it, so the `online` event, app open, and
 * Send now never send the same entry twice at once.
 */
export function sendOutbox(
  dependencies?: SendDependencies,
  readAgain = false,
): Promise<SendResult> {
  if (running) {
    rescan ||= readAgain;
    return running;
  }
  const deps = dependencies ?? { store: outboxStore, api: getBrowserApi() };
  // A closed tab releases its Web Lock, allowing the next sender to replay
  // a submission that ended before it could record the result locally.
  const locks = dependencies ? undefined : navigator.locks;
  const sending = locks
    ? locks.request('ignition-outbox-send', () => drain(deps, true))
    : drain(deps, !!dependencies);
  running = sending.finally(() => {
    running = null;
    rescan = false;
  });
  return running;
}

async function drain(
  deps: SendDependencies,
  hasExclusiveLock: boolean,
): Promise<SendResult> {
  do {
    rescan = false;
    const result = await sendWaiting(deps, hasExclusiveLock);
    if (result !== 'DONE') return result;
  } while (rescan);
  return 'DONE';
}

async function sendWaiting(
  deps: SendDependencies,
  hasExclusiveLock: boolean,
): Promise<SendResult> {
  const entries = await deps.store.list();
  if (!entries.some(({ status }) => status !== 'NEEDS_ATTENTION'))
    return 'DONE';
  let session: Session;
  try {
    // Checks the session first and gets a fresh CSRF token for this send.
    session = await deps.api.request<Session>('/auth/me');
  } catch (error) {
    return stopReason(error) ?? 'RETRY_LATER';
  }
  // BR-38: another user's entries wait, untouched, for that user's session.
  const own = entries.filter(({ userId }) => userId === session.user.id);
  for (const entry of own) {
    if (entry.status === 'NEEDS_ATTENTION') continue;
    if (
      entry.status === 'SUBMITTING' &&
      !hasExclusiveLock &&
      Date.now() - (entry.submittingAt ?? 0) < RECLAIM_MS
    )
      return 'RETRY_LATER';
    // An end trip waits until its offline start is saved (AC-42.4).
    if (entry.startLocalId) continue;
    const outcome = await sendEntry(entry, deps, session.csrfToken);
    if (outcome.kind === 'STOP') return outcome.result;
    if (outcome.kind === 'SKIP') continue;
    await deps.store.settle(outcome.entry, outcome.id);
    if (entry.kind === 'START_TRIP') {
      rescan = true;
      break;
    }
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
      const uploaded = await store.update(current, {
        photos: current.photos.map((item, at) =>
          at === index ? { ...item, fileId: id } : item,
        ),
      });
      if (!uploaded) return { kind: 'SKIP' };
      current = uploaded;
    }
    const path = recordPath(current);
    const submitting = await store.update(current, {
      status: 'SUBMITTING',
      submittingAt: Date.now(),
    });
    if (!submitting) return { kind: 'SKIP' };
    current = submitting;
    const saved = await api.request<{ id: string }>(path, {
      method: 'POST',
      csrfToken,
      headers: { 'Idempotency-Key': current.idempotencyKey },
      json: recordBody(current),
    });
    if (!saved?.id)
      throw new ApiError(200, {
        code: 'INVALID_RESPONSE',
        message: 'The saved record response was incomplete.',
      });
    return { kind: 'SAVED', id: saved.id, entry: current };
  } catch (error) {
    const result = stopReason(error);
    if (result) {
      if (result === 'SIGN_IN_NEEDED' && current.status === 'SUBMITTING') {
        await store.update(current, {
          status: 'WAITING',
          submittingAt: undefined,
        });
      }
      return { kind: 'STOP', result };
    }
    await store.update(current, {
      status: 'NEEDS_ATTENTION',
      submittingAt: undefined,
      error: toOutboxError(error),
    });
    return { kind: 'SKIP' };
  }
}

/** Why sending must stop, or null when only this entry failed (AC-43.1). */
function stopReason(error: unknown): SendResult | null {
  if (error instanceof ApiError) {
    if (needsSignIn(error)) return 'SIGN_IN_NEEDED';
    const isTransient =
      error.status >= 500 ||
      error.status === 429 ||
      error.code === 'IDEMPOTENCY_IN_PROGRESS' ||
      // A captive portal or proxy page instead of the API.
      isUncertainSave(error);
    return isTransient ? 'RETRY_LATER' : null;
  }
  if (isNetworkError(error)) return 'RETRY_LATER';
  throw error;
}

/** fetch and XHR network failures, timeouts, and aborts: no signal, not a refusal. */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError || error instanceof DOMException;
}

export function needsSignIn(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 401 || SIGN_IN_CODES.has(error.code))
  );
}

export function isUncertainSave(error: unknown): boolean {
  if (error instanceof ApiError) {
    return (
      error.code === 'INVALID_RESPONSE' &&
      !needsSignIn(error) &&
      error.status !== 403
    );
  }
  return isNetworkError(error);
}

function toOutboxError(error: unknown): OutboxError {
  if (error instanceof ApiError)
    return { code: error.code, message: error.message, details: error.details };
  throw error;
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
