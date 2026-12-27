import type { Session } from '@/features/auth/session';
import { checklistUrl } from '@/features/trips/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import type { createApiClient } from '@/lib/api-client';
import { SERVER_ERROR } from './outbox-recovery';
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
  | { kind: 'HOLD' }
  | { kind: 'GIVE_UP' }
  | { kind: 'STOP'; result: SendResult };

/** 403s about the session, not the entry: a newer sign-in replaced it, or the password must change first. */
const SIGN_IN_CODES = new Set([
  'CSRF_TOKEN_INVALID',
  'PASSWORD_CHANGE_REQUIRED',
]);
/** The proxy can't reach the API, so no entry can be sent. */
const UNAVAILABLE_STATUSES = new Set([502, 503, 504]);
const INVALID_ENTRY = 'INVALID_ENTRY';

let running: Promise<SendResult> | null = null;
let rescan = false;
const RECLAIM_MS = 60_000;
const MAX_FAILURES = 5;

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
  const held = new Set<string>();
  do {
    rescan = false;
    const result = await sendWaiting(deps, hasExclusiveLock, held);
    if (result !== 'DONE') return result;
  } while (rescan);
  return held.size ? 'RETRY_LATER' : 'DONE';
}

async function sendWaiting(
  deps: SendDependencies,
  hasExclusiveLock: boolean,
  /** Entries that failed in this send. They wait for the next one. */
  held: Set<string>,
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
  let isTripHeld = false;
  for (const entry of own) {
    const isTrip = entry.kind !== 'CAR_WASH';
    if (entry.status === 'NEEDS_ATTENTION') {
      // A later trip's readings would make the server refuse this one's retry.
      isTripHeld ||= isTrip && entry.error?.code === SERVER_ERROR;
      continue;
    }
    if (held.has(entry.localId)) {
      isTripHeld ||= isTrip;
      continue;
    }
    // Trips stay in order: the next start needs the trip before it to have ended.
    if (isTrip && isTripHeld) continue;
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
    if (outcome.kind === 'GIVE_UP') {
      isTripHeld ||= isTrip;
      continue;
    }
    if (outcome.kind === 'HOLD') {
      held.add(entry.localId);
      isTripHeld ||= isTrip;
      continue;
    }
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
    if (error instanceof ApiError && isEntryStuck(error)) {
      // The server frees an unfinished save within minutes, so only errors count.
      if (error.status < 500) return { kind: 'HOLD' };
      const failures = (current.failures ?? 0) + 1;
      if (failures < MAX_FAILURES) {
        await store.update(current, { failures });
        return { kind: 'HOLD' };
      }
      await store.update(current, {
        failures: 0,
        status: 'NEEDS_ATTENTION',
        submittingAt: undefined,
        error: {
          code: SERVER_ERROR,
          message:
            "The server couldn't save this entry. Try again later, or contact the office.",
          details: [],
        },
      });
      return { kind: 'GIVE_UP' };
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
      UNAVAILABLE_STATUSES.has(error.status) ||
      error.status === 429 ||
      // A captive portal or proxy page instead of the API.
      isUncertainSave(error);
    return isTransient ? 'RETRY_LATER' : null;
  }
  if (isNetworkError(error)) return 'RETRY_LATER';
  throw error;
}

/** The server answers, but not for this entry: the ones after it can still be sent. */
function isEntryStuck(error: ApiError): boolean {
  return error.status >= 500 || error.code === 'IDEMPOTENCY_IN_PROGRESS';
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
