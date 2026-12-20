import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import type { OutboxStore, QueuedEntry } from './outbox-store';
import { sameEntryRevision } from './outbox-store';
import { sendOutbox } from './send-outbox';
import type { SendDependencies } from './send-outbox';

const DRIVER_ID = 'user-driver';
const session = { user: { id: DRIVER_ID }, csrfToken: 'csrf-fresh' };

function memoryStore(initial: QueuedEntry[]): OutboxStore & {
  entries: QueuedEntry[];
} {
  const store: OutboxStore & { entries: QueuedEntry[] } = {
    entries: initial,
    list: async () => [...store.entries].sort((a, b) => a.seq - b.seq),
    update: async (expected, changes) => {
      const current = store.entries.find(({ seq }) => seq === expected.seq);
      if (!sameEntryRevision(current, expected)) return;
      const entry = { ...current, ...changes, revision: crypto.randomUUID() };
      store.entries = store.entries.map((row) =>
        row.seq === expected.seq ? entry : row,
      );
      return entry;
    },
    settle: async (entry, id) => {
      store.entries = store.entries
        .filter(({ seq }) => seq !== entry.seq)
        .map((row) =>
          row.startLocalId === entry.localId && row.userId === entry.userId
            ? { ...row, startLocalId: null, checklistId: id }
            : row,
        );
    },
  };
  return store;
}

function entry(overrides: Partial<QueuedEntry> = {}): QueuedEntry {
  const seq = overrides.seq ?? 1;
  return {
    seq,
    localId: `local-${seq}`,
    userId: DRIVER_ID,
    kind: 'CAR_WASH',
    payload: { vehicleId: 'vehicle-1', location: 'Calapan yard' },
    photos: [],
    capturedAt: '2026-12-07T01:00:00.000Z',
    idempotencyKey: `key-${seq}`,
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

function photo(fileId: string | null = null) {
  return {
    field: 'photoId',
    category: 'CAR_WASH_PHOTO' as const,
    file: new File(['jpeg'], 'wash.jpg', { type: 'image/jpeg' }),
    fileId,
  };
}

const request = vi.fn();
const upload = vi.fn();
const api = { request, upload } as unknown as SendDependencies['api'];

function recordCalls(): unknown[][] {
  return request.mock.calls.filter(([path]) => path !== '/auth/me');
}

function respondWith(...records: unknown[]): void {
  request.mockImplementation(async (path: string) => {
    if (path === '/auth/me') return session;
    const next = records.shift();
    if (next instanceof Error) throw next;
    return next;
  });
}

function refusal(status: number, code: string): ApiError {
  return new ApiError(status, { code, message: 'Refused.', details: [] });
}

beforeEach(() => {
  request.mockReset();
  upload.mockReset();
});

it('sends waiting entries oldest first with their capture time and key', async () => {
  const store = memoryStore([
    entry({ seq: 2, capturedAt: '2026-12-07T00:00:00.000Z' }),
    entry({ seq: 1, capturedAt: '2026-12-07T05:00:00.000Z' }),
  ]);
  respondWith({ id: 'wash-1' }, { id: 'wash-2' });

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(recordCalls()).toEqual([
    [
      '/car-washes',
      {
        method: 'POST',
        csrfToken: 'csrf-fresh',
        headers: { 'Idempotency-Key': 'key-1' },
        json: {
          vehicleId: 'vehicle-1',
          location: 'Calapan yard',
          capturedAt: '2026-12-07T05:00:00.000Z',
        },
      },
    ],
    [
      '/car-washes',
      expect.objectContaining({ headers: { 'Idempotency-Key': 'key-2' } }),
    ],
  ]);
  expect(store.entries).toEqual([]);
});

it('joins a send that is already running instead of starting another', async () => {
  const store = memoryStore([entry()]);
  respondWith({ id: 'wash-1' });

  const [first, second] = await Promise.all([
    sendOutbox({ store, api }),
    sendOutbox({ store, api }),
  ]);

  expect([first, second]).toEqual(['DONE', 'DONE']);
  expect(recordCalls()).toHaveLength(1);
});

it('re-reads the queue when Retry happens after a send has read its snapshot', async () => {
  const pending = entry({ seq: 2, status: 'NEEDS_ATTENTION' });
  const store = memoryStore([entry(), pending]);
  const first = Promise.withResolvers<{ id: string }>();
  respondWith(first.promise, { id: 'retried' });
  const sending = sendOutbox({ store, api });
  await vi.waitFor(() => expect(recordCalls()).toHaveLength(1));
  await store.update(pending, { status: 'WAITING', error: null });
  const retry = sendOutbox({ store, api }, true);
  first.resolve({ id: 'first' });
  await expect(sending).resolves.toBe('DONE');
  await expect(retry).resolves.toBe('DONE');
  expect(recordCalls()).toHaveLength(2);
  expect(store.entries).toEqual([]);
});

it('lets discard win while a photo is uploading and never recreates the entry', async () => {
  const store = memoryStore([entry({ photos: [photo()] })]);
  const uploading = Promise.withResolvers<{ id: string }>();
  upload.mockReturnValue(uploading.promise);
  respondWith({ id: 'unexpected' });
  const sending = sendOutbox({ store, api });
  await vi.waitFor(() => expect(upload).toHaveBeenCalledOnce());
  store.entries = [];
  uploading.resolve({ id: 'uploaded' });
  await expect(sending).resolves.toBe('DONE');
  expect(recordCalls()).toHaveLength(0);
  expect(store.entries).toEqual([]);
});

it('sends an end trip after its offline start, with the start server id', async () => {
  const store = memoryStore([
    entry({ seq: 1, kind: 'START_TRIP', localId: 'start-local' }),
    entry({
      seq: 2,
      kind: 'END_TRIP',
      startLocalId: 'start-local',
      confirmWarnings: ['TRIP_DISTANCE_HIGH'],
    }),
  ]);
  respondWith({ id: 'checklist-9' }, { id: 'checklist-9' });

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(recordCalls().map(([path]) => path)).toEqual([
    '/checklists',
    '/checklists/checklist-9/complete',
  ]);
  expect(recordCalls()[1][1]).toMatchObject({
    json: { confirmWarnings: ['TRIP_DISTANCE_HIGH'] },
  });
  expect(store.entries).toEqual([]);
});

it('keeps the start server id on an unresolved end trip when sending stops', async () => {
  const store = memoryStore([
    entry({ seq: 1, kind: 'START_TRIP', localId: 'start-local' }),
    entry({ seq: 2, kind: 'END_TRIP', startLocalId: 'start-local' }),
  ]);
  respondWith({ id: 'checklist-9' }, new TypeError('Failed to fetch'));

  await expect(sendOutbox({ store, api })).resolves.toBe('RETRY_LATER');

  expect(store.entries).toEqual([
    expect.objectContaining({
      seq: 2,
      checklistId: 'checklist-9',
      startLocalId: null,
      status: 'SUBMITTING',
    }),
  ]);
});

it('holds an end trip whose start needs attention and still sends later entries', async () => {
  const store = memoryStore([
    entry({ seq: 1, kind: 'START_TRIP', localId: 'start-local' }),
    entry({ seq: 2, kind: 'END_TRIP', startLocalId: 'start-local' }),
    entry({ seq: 3 }),
  ]);
  respondWith(refusal(422, 'CHECKLIST_OPEN_EXISTS'), { id: 'wash-3' });

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(recordCalls().map(([path]) => path)).toEqual([
    '/checklists',
    '/car-washes',
  ]);
  const stored = await store.list();
  expect(stored.map(({ seq, status }) => [seq, status])).toEqual([
    [1, 'NEEDS_ATTENTION'],
    [2, 'WAITING'],
  ]);
});

it('moves a refused entry to Needs attention with its code and sends the next', async () => {
  const store = memoryStore([entry({ seq: 1 }), entry({ seq: 2 })]);
  respondWith(refusal(422, 'VEHICLE_NOT_COMPANY'), { id: 'wash-2' });

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(store.entries).toEqual([
    expect.objectContaining({
      seq: 1,
      status: 'NEEDS_ATTENTION',
      error: { code: 'VEHICLE_NOT_COMPANY', message: 'Refused.', details: [] },
    }),
  ]);
});

it('moves an entry refused with 403 to Needs attention so it never blocks the queue', async () => {
  const store = memoryStore([entry()]);
  respondWith(refusal(403, 'FORBIDDEN'));

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(store.entries[0]).toMatchObject({
    status: 'NEEDS_ATTENTION',
    error: { code: 'FORBIDDEN' },
  });
});

it('does not resend entries that need attention', async () => {
  const store = memoryStore([entry({ status: 'NEEDS_ATTENTION' })]);

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(request).not.toHaveBeenCalled();
});

it('stops on a network error and keeps the attempted entry submitting and the rest waiting', async () => {
  const store = memoryStore([entry({ seq: 1 }), entry({ seq: 2 })]);
  respondWith(new TypeError('Failed to fetch'));

  await expect(sendOutbox({ store, api })).resolves.toBe('RETRY_LATER');

  expect(recordCalls()).toHaveLength(1);
  expect(store.entries.map(({ status }) => status)).toEqual([
    'SUBMITTING',
    'WAITING',
  ]);
});

it('stops while the server still saves the same key', async () => {
  const store = memoryStore([entry()]);
  respondWith(refusal(409, 'IDEMPOTENCY_IN_PROGRESS'));

  await expect(sendOutbox({ store, api })).resolves.toBe('RETRY_LATER');

  expect(store.entries[0].status).toBe('SUBMITTING');
});

it('replays an unreadable save response with the original upload, capture and key', async () => {
  const original = entry({ photos: [photo('uploaded-wash')] });
  const store = memoryStore([original]);
  respondWith(refusal(200, 'INVALID_RESPONSE'), { id: 'saved-wash' });

  await expect(sendOutbox({ store, api })).resolves.toBe('RETRY_LATER');
  expect(store.entries[0]).toMatchObject({ ...original, status: 'SUBMITTING' });
  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(recordCalls()).toHaveLength(2);
  expect(recordCalls()[1]).toEqual(recordCalls()[0]);
  expect(recordCalls()[0][1]).toMatchObject({
    headers: { 'Idempotency-Key': original.idempotencyKey },
    json: { capturedAt: original.capturedAt, photoId: 'uploaded-wash' },
  });
  expect(upload).not.toHaveBeenCalled();
  expect(store.entries).toEqual([]);
});

it('pauses an unreadable HTTP 401 response for sign-in', async () => {
  const original = entry();
  const store = memoryStore([original]);
  respondWith(refusal(401, 'INVALID_RESPONSE'));

  await expect(sendOutbox({ store, api })).resolves.toBe('SIGN_IN_NEEDED');
  expect(store.entries).toMatchObject([original]);
});

it('keeps an ambiguous photo reference and continues with other entries', async () => {
  const original = entry({ photos: [photo('unverifiable-wash')] });
  const store = memoryStore([original, entry({ seq: 2 })]);
  respondWith(refusal(422, 'FILE_CATEGORY_MISMATCH'), { id: 'next-wash' });

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');
  expect(store.entries).toMatchObject([
    {
      ...original,
      status: 'NEEDS_ATTENTION',
      error: { code: 'FILE_CATEGORY_MISMATCH' },
    },
  ]);
  expect(upload).not.toHaveBeenCalled();
  expect(recordCalls()).toHaveLength(2);
});

it('pauses for sign-in when the session has expired and keeps the entries', async () => {
  const store = memoryStore([entry()]);
  request.mockRejectedValue(refusal(401, 'UNAUTHENTICATED'));

  await expect(sendOutbox({ store, api })).resolves.toBe('SIGN_IN_NEEDED');

  expect(request).toHaveBeenCalledTimes(1);
  expect(store.entries).toEqual([entry()]);
});

it('pauses for sign-in when the session expires during a send', async () => {
  const store = memoryStore([entry({ seq: 1 }), entry({ seq: 2 })]);
  respondWith({ id: 'wash-1' }, refusal(401, 'UNAUTHENTICATED'));

  await expect(sendOutbox({ store, api })).resolves.toBe('SIGN_IN_NEEDED');

  expect(store.entries).toMatchObject([entry({ seq: 2 })]);
});

it('leaves another user’s entries untouched', async () => {
  const other = entry({ seq: 1, userId: 'user-other' });
  const store = memoryStore([other, entry({ seq: 2 })]);
  respondWith({ id: 'wash-2' });

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(recordCalls()).toEqual([
    [
      '/car-washes',
      expect.objectContaining({ headers: { 'Idempotency-Key': 'key-2' } }),
    ],
  ]);
  expect(store.entries).toEqual([other]);
});

it('skips the session check when nothing is waiting', async () => {
  const store = memoryStore([]);

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(request).not.toHaveBeenCalled();
});

it('resends a lost response with the same key and photo id, uploading once', async () => {
  const store = memoryStore([entry({ photos: [photo()] })]);
  upload.mockResolvedValue({ id: 'file-1' });
  respondWith(new TypeError('Failed to fetch'), { id: 'wash-1' });

  await expect(sendOutbox({ store, api })).resolves.toBe('RETRY_LATER');
  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(upload).toHaveBeenCalledTimes(1);
  expect(upload).toHaveBeenCalledWith('/files', {
    body: expect.any(FormData),
    csrfToken: 'csrf-fresh',
  });
  const [first, retry] = recordCalls().map(([, options]) => options);
  expect(retry).toEqual(first);
  expect(retry).toMatchObject({
    headers: { 'Idempotency-Key': 'key-1' },
    json: { photoId: 'file-1' },
  });
  expect(store.entries).toEqual([]);
});

it('sends another user’s entries once that user signs in', async () => {
  const store = memoryStore([entry({ seq: 1, userId: 'user-other' })]);
  request.mockImplementation(async (path: string) =>
    path === '/auth/me'
      ? { ...session, user: { id: 'user-other' } }
      : { id: 'wash-1' },
  );

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(recordCalls()).toHaveLength(1);
  expect(store.entries).toEqual([]);
});

it('pauses for sign-in when a newer sign-in replaced the session mid-send', async () => {
  const store = memoryStore([entry()]);
  respondWith(refusal(403, 'CSRF_TOKEN_INVALID'));

  await expect(sendOutbox({ store, api })).resolves.toBe('SIGN_IN_NEEDED');

  expect(store.entries).toMatchObject([entry()]);
});

it('moves an end trip without its checklist to Needs attention and sends the next', async () => {
  const store = memoryStore([
    entry({ seq: 1, kind: 'END_TRIP' }),
    entry({ seq: 2 }),
  ]);
  respondWith({ id: 'wash-2' });

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(recordCalls().map(([path]) => path)).toEqual(['/car-washes']);
  expect(store.entries[0]).toMatchObject({
    seq: 1,
    status: 'NEEDS_ATTENTION',
    error: { code: 'INVALID_ENTRY' },
  });
});

it('moves an entry whose photo upload is refused to Needs attention', async () => {
  const store = memoryStore([entry({ photos: [photo()] })]);
  upload.mockRejectedValue(refusal(422, 'FILE_TYPE_NOT_ALLOWED'));
  respondWith();

  await expect(sendOutbox({ store, api })).resolves.toBe('DONE');

  expect(recordCalls()).toEqual([]);
  expect(store.entries[0]).toMatchObject({
    status: 'NEEDS_ATTENTION',
    error: { code: 'FILE_TYPE_NOT_ALLOWED' },
  });
});
