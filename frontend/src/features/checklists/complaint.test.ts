import { expect, it } from 'vitest';
import type { Trip } from '@/features/trips/api';
import { checklistPrefill } from './complaint';

const allGood = {
  brakes: 'GOOD',
  lights: 'GOOD',
  oil: 'GOOD',
  water: 'GOOD',
  battery: 'GOOD',
  air: 'GOOD',
  gas: 'GOOD',
  engine: 'GOOD',
  tires: 'GOOD',
  tools: 'GOOD',
  self: 'GOOD',
} as const;

function trip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 'trip-1',
    vehicle: {
      id: 'vehicle-1',
      plateNumber: 'NBC 1234',
      brand: 'Toyota',
      model: 'Hilux',
    },
    driver: { id: 'driver-1', name: 'Juan D. Cruz' },
    startedAt: '2026-11-24T01:30:00.000Z',
    status: 'OPEN',
    isOverdue: false,
    hasIssues: true,
    origin: { id: 'site-1', name: 'Motorpool' },
    destination: { id: 'site-2', name: 'Calapan Port' },
    odometerIn: '48231.5',
    odometerOut: null,
    distance: null,
    odometerInPhoto: { id: 'photo-in', hasThumbnail: false },
    odometerOutPhoto: null,
    completedAt: null,
    inspection: { ...allGood, brakes: 'BAD', tires: 'FOR_REPAIR' },
    tools: [],
    remarks: 'Squealing on the way back',
    comments: null,
    createdBy: { id: 'user-1', name: 'Test Office User' },
    allowedActions: ['update'],
    ...overrides,
  };
}

it('prefills a job order with the vehicle, driver, odometer in, and flagged items (AC-29.2)', () => {
  expect(checklistPrefill(trip())).toEqual({
    vehicleId: 'vehicle-1',
    driverId: 'driver-1',
    odometer: '48231.5',
    complaint:
      'From trip checklist 24 Nov 2026: Brakes: Bad; Tires: For repair',
    sourceChecklistId: 'trip-1',
  });
});

it('uses the odometer out once the trip has ended', () => {
  expect(
    checklistPrefill(trip({ status: 'COMPLETED', odometerOut: '48302.0' })),
  ).toMatchObject({ odometer: '48302.0' });
});
