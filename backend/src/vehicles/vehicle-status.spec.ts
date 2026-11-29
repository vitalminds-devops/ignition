import { expect, it } from 'vitest';
import { deriveStatus, effectiveStatus, toPlateKey } from './vehicle-status.js';

it.each([
  [{ hasCurrentDriver: false, openJobOrderTypes: [] }, 'AVAILABLE'],
  [{ hasCurrentDriver: true, openJobOrderTypes: [] }, 'ASSIGNED'],
  [
    { hasCurrentDriver: true, openJobOrderTypes: ['MAINTENANCE'] },
    'UNDER_MAINTENANCE',
  ],
  [{ hasCurrentDriver: false, openJobOrderTypes: ['REPAIR'] }, 'UNDER_REPAIR'],
  [
    { hasCurrentDriver: true, openJobOrderTypes: ['MAINTENANCE', 'REPAIR'] },
    'UNDER_REPAIR',
  ],
] as const)('derives %j as %s (TC-BR-07)', (activity, status) => {
  expect(deriveStatus(activity)).toBe(status);
});

it('lets a manual status beat the derived one until it is cleared (TC-07.4)', () => {
  expect(
    effectiveStatus({
      ownership: 'COMPANY',
      manualStatus: 'OUT_OF_SERVICE',
      derivedStatus: 'UNDER_REPAIR',
    }),
  ).toBe('OUT_OF_SERVICE');
  expect(
    effectiveStatus({
      ownership: 'COMPANY',
      manualStatus: null,
      derivedStatus: 'UNDER_REPAIR',
    }),
  ).toBe('UNDER_REPAIR');
});

it('gives personal vehicles no status (BR-07a)', () => {
  expect(
    effectiveStatus({
      ownership: 'PERSONAL',
      manualStatus: null,
      derivedStatus: 'AVAILABLE',
    }),
  ).toBeNull();
});

it.each(['nbc-1234', 'NBC 1234', 'NBC1234', ' n b c - 1 2 3 4 '])(
  'normalizes plate %j to NBC1234 (TC-BR-05)',
  (plate) => {
    expect(toPlateKey(plate)).toBe('NBC1234');
  },
);
