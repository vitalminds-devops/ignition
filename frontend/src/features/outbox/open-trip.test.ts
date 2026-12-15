import { expect, it } from 'vitest';
import { endTripHref, findOpenTrip } from './open-trip';
import type { QueuedEntry } from './outbox-store';

const vehicle = {
  id: 'vehicle-1',
  plateNumber: 'NBC 1234',
  brand: 'Toyota',
  model: 'Hilux',
};
const serverOpen = {
  id: 'trip-1',
  vehicle,
  startedAt: '2026-12-07T00:00:00.000Z',
};

function entry(overrides: Partial<QueuedEntry>): QueuedEntry {
  return {
    seq: 1,
    localId: 'local-1',
    userId: 'user-driver',
    kind: 'START_TRIP',
    payload: {},
    photos: [],
    capturedAt: '2026-12-08T01:00:00.000Z',
    idempotencyKey: 'key-1',
    confirmWarnings: [],
    checklistId: null,
    startLocalId: null,
    summary: { vehicle, odometerIn: '48231.5' },
    status: 'WAITING',
    error: null,
    ...overrides,
  };
}

it('returns the server open trip when nothing is queued', () => {
  const open = findOpenTrip(serverOpen, []);

  expect(open).toEqual({ source: 'server', ...serverOpen });
  expect(open && endTripHref(open)).toBe('/m/trips/end?id=trip-1');
});

it('treats a queued start without an end as the open trip', () => {
  const open = findOpenTrip(null, [entry({})]);

  expect(open).toMatchObject({
    source: 'outbox',
    localId: 'local-1',
    odometerIn: '48231.5',
  });
  expect(open && endTripHref(open)).toBe('/m/trips/end?start=local-1');
});

it('has no open trip once the queued start has a queued end', () => {
  const end = entry({
    seq: 2,
    localId: 'local-2',
    kind: 'END_TRIP',
    startLocalId: 'local-1',
  });

  expect(findOpenTrip(null, [entry({}), end])).toBeNull();
});

it('has no open trip once the server trip has a queued end', () => {
  const end = entry({ kind: 'END_TRIP', checklistId: 'trip-1' });

  expect(findOpenTrip(serverOpen, [end])).toBeNull();
});
