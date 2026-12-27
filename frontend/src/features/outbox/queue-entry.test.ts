// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addOutboxEntry, outboxStore } from './outbox-store';
import type { QueuedEntry } from './outbox-store';
import { queueEntry, retryQueuedCapture, shouldQueue } from './queue-entry';
import type { QueueInput } from './queue-entry';

vi.mock('./outbox-store', () => ({
  outboxStore: { list: vi.fn(), update: vi.fn(), settle: vi.fn() },
  addOutboxEntry: vi.fn(),
}));
const sendOutbox = vi.hoisted(() => vi.fn());
vi.mock('./send-outbox', () => ({ sendOutbox }));

const DRIVER_ID = 'user-driver';
const vehicle = {
  id: 'vehicle-1',
  plateNumber: 'NBC 1234',
  brand: 'Toyota',
  model: 'Hilux',
};
const file = new File(['jpeg'], 'wash.jpg', { type: 'image/jpeg' });
const input: QueueInput = {
  kind: 'CAR_WASH',
  payload: { vehicleId: 'vehicle-1', location: 'Calapan yard' },
  photos: [
    {
      field: 'photoFileId',
      category: 'CAR_WASH_PHOTO',
      file,
      fileId: 'file-1',
    },
  ],
  summary: { vehicle, odometerIn: null },
  idempotencyKey: 'form-key',
  confirmWarnings: [],
  checklistId: null,
  startLocalId: null,
};

function stored(overrides: Partial<QueuedEntry> = {}): QueuedEntry {
  return {
    ...input,
    seq: 4,
    localId: 'local-4',
    userId: DRIVER_ID,
    capturedAt: '2026-12-07T01:00:00.000Z',
    status: 'NEEDS_ATTENTION',
    error: { code: 'VEHICLE_DISPOSED', message: 'Disposed.', details: [] },
    ...overrides,
  };
}

let isOnline = true;
beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => isOnline);
  vi.mocked(outboxStore.list).mockResolvedValue([]);
  sendOutbox.mockResolvedValue('DONE');
});

afterEach(() => {
  isOnline = true;
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it('queues without signal', async () => {
  isOnline = false;

  expect(await shouldQueue(DRIVER_ID, [{ file, fileId: 'file-1' }])).toBe(true);
});

it('queues when a photo could not upload', async () => {
  expect(await shouldQueue(DRIVER_ID, [{ file, fileId: null }])).toBe(true);
});

it.each(['WAITING', 'SUBMITTING'] as const)(
  'queues behind this driver’s %s entries only',
  async (status) => {
    vi.mocked(outboxStore.list).mockResolvedValue([
      stored({ userId: 'user-other', status, error: null }),
    ]);
    expect(await shouldQueue(DRIVER_ID, [{ file, fileId: 'file-1' }])).toBe(
      false,
    );

    vi.mocked(outboxStore.list).mockResolvedValue([
      stored({ status, error: null }),
    ]);
    expect(await shouldQueue(DRIVER_ID, [{ file, fileId: 'file-1' }])).toBe(
      true,
    );
  },
);

it('adds a new entry with the form key and capture time, then sends', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-08T02:00:00.000Z') });
  await queueEntry(DRIVER_ID, input);
  vi.useRealTimers();

  expect(addOutboxEntry).toHaveBeenCalledWith({
    ...input,
    userId: DRIVER_ID,
    localId: expect.any(String),
    capturedAt: '2026-12-08T02:00:00.000Z',
  });
  expect(sendOutbox).toHaveBeenCalled();
});

it('puts an edited start back as Waiting in its place with a new key and photos to upload', async () => {
  const entry = stored({ kind: 'START_TRIP' });
  vi.mocked(outboxStore.update).mockImplementation(
    async (expected, changes) => ({ ...expected, ...changes }),
  );

  await queueEntry(
    DRIVER_ID,
    { ...input, kind: 'START_TRIP', payload: { remarks: 'Port' } },
    entry,
  );

  const [expected, saved] = vi.mocked(outboxStore.update).mock.calls[0];
  expect(expected).toMatchObject({
    seq: 4,
    localId: 'local-4',
    capturedAt: '2026-12-07T01:00:00.000Z',
  });
  expect(saved).toMatchObject({
    payload: { remarks: 'Port' },
    status: 'WAITING',
    error: null,
  });
  expect(saved.idempotencyKey).not.toBe('form-key');
  expect(saved.photos?.[0].fileId).toBeNull();
  expect(addOutboxEntry).not.toHaveBeenCalled();
});

it.each(['END_TRIP', 'CAR_WASH'] as const)(
  'preserves the capture, key and upload when editing a queued %s',
  async (kind) => {
    const entry = stored({ kind, idempotencyKey: 'original-key' });
    vi.mocked(outboxStore.update).mockImplementation(
      async (expected, changes) => ({ ...expected, ...changes }),
    );
    const current = { ...input, kind, payload: { notes: 'A corrected draft' } };
    await queueEntry(DRIVER_ID, current, entry, '2026-12-08T02:00:00.000Z');
    expect(outboxStore.update).toHaveBeenCalledExactlyOnceWith(
      entry,
      expect.objectContaining({
        payload: current.payload,
        idempotencyKey: 'original-key',
        photos: entry.photos,
        status: 'WAITING',
      }),
    );
    const [, changes] = vi.mocked(outboxStore.update).mock.calls[0];
    expect(changes).not.toHaveProperty('capturedAt');
    expect(addOutboxEntry).not.toHaveBeenCalled();
  },
);

it('retries a legacy capture error without rewriting the original attempt', async () => {
  const entry = stored({
    error: {
      code: 'CAPTURED_AT_OUT_OF_RANGE',
      message: 'Capture rejected.',
      details: [],
    },
  });
  vi.mocked(outboxStore.update).mockImplementation(
    async (expected, changes) => ({
      ...expected,
      ...changes,
    }),
  );
  await expect(retryQueuedCapture(entry)).resolves.toBe(true);
  expect(outboxStore.update).toHaveBeenCalledWith(entry, {
    status: 'WAITING',
    error: null,
  });
});

it.each(['START_TRIP', 'END_TRIP', 'CAR_WASH'] as const)(
  'rejects replacement of a %s after the active account changes',
  async (kind) => {
    const previousDriver = stored({ kind });
    await expect(
      queueEntry('signed-in-other-driver', { ...input, kind }, previousDriver),
    ).rejects.toThrow('This entry changed in the Outbox.');
    expect(outboxStore.update).not.toHaveBeenCalled();
    expect(addOutboxEntry).not.toHaveBeenCalled();
    expect(sendOutbox).not.toHaveBeenCalled();
  },
);

it.each([
  'FILE_CATEGORY_MISMATCH',
  'CAPTURED_AT_OUT_OF_RANGE',
  'IDEMPOTENCY_KEY_REUSED',
])(
  'refuses replacement of an entry requiring office correction (%s)',
  async (code) => {
    const entry = stored({
      error: {
        code,
        message: 'Needs correction.',
        details:
          code === 'CAPTURED_AT_OUT_OF_RANGE'
            ? [
                {
                  field: 'capturedAt',
                  code: 'BEFORE_START',
                  message: 'Capture before start.',
                },
              ]
            : [],
      },
    });
    await expect(queueEntry(DRIVER_ID, input, entry)).rejects.toThrow(
      'Contact the office',
    );
    expect(outboxStore.update).not.toHaveBeenCalled();
    expect(addOutboxEntry).not.toHaveBeenCalled();
    expect(sendOutbox).not.toHaveBeenCalled();
  },
);
