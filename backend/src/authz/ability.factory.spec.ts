import { ForbiddenError, subject } from '@casl/ability';
import { describe, expect, it } from 'vitest';
import type { UserRole } from '#src/generated/prisma/enums.js';
import type { Action } from './actions.js';
import { AbilityFactory } from './ability.factory.js';
import type { AbilityUser } from './role-permissions.js';
import type { SubjectName } from './subjects.js';

const factory = new AbilityFactory();
const office: UserRole[] = [
  'ADMIN',
  'FLEET_OFFICER',
  'MAINTENANCE_OFFICER',
  'VIEWER',
];
const fleet: UserRole[] = ['ADMIN', 'FLEET_OFFICER'];
const maintenance: UserRole[] = ['ADMIN', 'MAINTENANCE_OFFICER'];
const roles: UserRole[] = [...office, 'DRIVER'];
const snapshots = roles.map(
  (role) => [role, factory.createForUser(createUser(role))] as const,
);

const matrix: [Action, SubjectName, UserRole[]][] = [
  ['manage', 'User', ['ADMIN']],
  ['manage', 'Setting', ['ADMIN']],
  ['manage', 'Lookup', ['ADMIN']],
  ['read', 'Lookup', roles],
  ['read', 'AuditLog', ['ADMIN']],
  ['update', 'AuditLog', []],
  ['read', 'Vehicle', roles],
  ['update', 'Vehicle', fleet],
  ['read', 'Driver', office],
  ['update', 'Driver', fleet],
  ['manage', 'Driver', ['ADMIN']],
  ['read', 'Assignment', office],
  ['create', 'Assignment', fleet],
  ['read', 'CompliancePeriod', office],
  ['void', 'CompliancePeriod', fleet],
  ['read', 'Reminder', office],
  ['read', 'History', office],
  ['read', 'FuelEntry', ['ADMIN', 'FLEET_OFFICER', 'VIEWER']],
  ['update', 'FuelEntry', fleet],
  ['read', 'JobOrder', ['ADMIN', 'MAINTENANCE_OFFICER', 'VIEWER']],
  ['update', 'JobOrder', maintenance],
  ['read', 'Receipt', ['ADMIN', 'MAINTENANCE_OFFICER', 'VIEWER']],
  ['delete', 'Receipt', maintenance],
  ['approve', 'JobOrder', []],
  ['return', 'JobOrder', []],
  ['read', 'SparePart', ['ADMIN', 'MAINTENANCE_OFFICER', 'VIEWER']],
  ['update', 'SparePart', maintenance],
  ['read', 'StockMovement', ['ADMIN', 'MAINTENANCE_OFFICER', 'VIEWER']],
  ['create', 'StockMovement', maintenance],
  ['read', 'Vendor', ['ADMIN', 'MAINTENANCE_OFFICER', 'VIEWER']],
  ['manage', 'Vendor', maintenance],
  ['read', 'Mechanic', ['ADMIN', 'MAINTENANCE_OFFICER', 'VIEWER']],
  ['manage', 'Mechanic', maintenance],
  ['read', 'Checklist', roles],
  ['update', 'Checklist', [...maintenance, 'DRIVER']],
  ['read', 'CarWash', roles],
  ['update', 'CarWash', [...maintenance, 'DRIVER']],
  ['read', 'Dashboard', office],
  ['export', 'Report', office],
  ['create', 'File', [...fleet, 'MAINTENANCE_OFFICER', 'DRIVER']],
  ['read', 'File', []],
];

describe('AbilityFactory', () => {
  it.each(matrix)(
    'permits %s %s only for its allowed roles',
    (action, resource, allowed) => {
      expect(
        snapshots
          .filter(([, ability]) => ability.can(action, resource))
          .map(([role]) => role),
      ).toEqual(roles.filter((role) => allowed.includes(role)));
    },
  );

  it.each(office)(
    'adds approval, return and receipt access only when %s is flagged',
    (role) => {
      const ability = factory.createForUser(
        createUser(role, { canApproveJobOrders: true }),
      );
      const otherOrder = subject('JobOrder', { submittedById: 'another-user' });
      const ownOrder = subject('JobOrder', { submittedById: 'test-user' });
      const editedOrder = subject('JobOrder', {
        submittedById: 'another-user',
        approvalEditorIds: ['test-user'],
      });
      expect(ability.can('approve', otherOrder)).toBe(true);
      expect(ability.can('return', otherOrder)).toBe(true);
      expect(ability.can('read', otherOrder)).toBe(true);
      expect(ability.can('read', 'Receipt')).toBe(true);
      expect(() => {
        ForbiddenError.from(ability).throwUnlessCan('approve', ownOrder);
      }).toThrow('Another approver must approve this job order');
      expect(() => {
        ForbiddenError.from(ability).throwUnlessCan('approve', editedOrder);
      }).toThrow('Another approver must approve this job order');
      expect(ability.can('return', editedOrder)).toBe(true);
    },
  );

  it('does not grant approval permissions to a flagged Driver', () => {
    const ability = factory.createForUser(
      createUser('DRIVER', { canApproveJobOrders: true }),
    );
    expect(ability.can('approve', 'JobOrder')).toBe(false);
    expect(ability.can('return', 'JobOrder')).toBe(false);
    expect(ability.can('read', 'Receipt')).toBe(false);
  });

  it('returns no rules for an inactive account', () => {
    const ability = factory.createForUser(
      createUser('ADMIN', { isActive: false }),
    );
    expect(ability.rules).toEqual([]);
  });

  it.each([
    'birthdate',
    'contactNumber',
    'licenseNumber',
    'licenseFront',
    'licenseBack',
    'licenseFrontFileId',
    'licenseBackFileId',
  ])('restricts the Driver field %s to Admin and Fleet Officer', (field) => {
    expect(
      snapshots
        .filter(([, ability]) => ability.can('read', 'Driver', field))
        .map(([role]) => role),
    ).toEqual(fleet);
  });

  it('allows Maintenance Officers and Viewers to read ordinary driver fields', () => {
    expect(
      snapshots
        .filter(([, ability]) => ability.can('read', 'Driver', 'firstName'))
        .map(([role]) => role),
    ).toEqual(office);
  });

  it('limits a Driver to their assigned vehicle', () => {
    const ability = factory.createForUser(createUser('DRIVER'));
    expect(ability.can('read', subject('Vehicle', { id: 'vehicle-one' }))).toBe(
      true,
    );
    expect(ability.can('read', subject('Vehicle', { id: 'vehicle-two' }))).toBe(
      false,
    );
  });

  it('does not match unassigned vehicle and Driver records with missing IDs', () => {
    const ability = factory.createForUser(
      createUser('DRIVER', {
        driverId: null,
        currentAssignmentVehicleId: null,
      }),
    );
    expect(ability.can('read', subject('Vehicle', { id: null }))).toBe(false);
    expect(ability.can('read', subject('Checklist', { driverId: null }))).toBe(
      false,
    );
    expect(ability.can('read', subject('CarWash', { driverId: null }))).toBe(
      false,
    );
  });

  it('allows a Driver to update only their open checklist', () => {
    const ability = factory.createForUser(createUser('DRIVER'));
    const ownOpen = subject('Checklist', {
      driverId: 'driver-one',
      status: 'OPEN',
    });
    const ownCompleted = subject('Checklist', {
      driverId: 'driver-one',
      status: 'COMPLETED',
    });
    const otherOpen = subject('Checklist', {
      driverId: 'driver-two',
      status: 'OPEN',
    });
    expect(ability.can('read', ownCompleted)).toBe(true);
    expect(ability.can('read', otherOpen)).toBe(false);
    expect(ability.can('create', otherOpen)).toBe(false);
    expect(ability.can('update', ownOpen)).toBe(true);
    expect(ability.can('update', ownCompleted)).toBe(false);
    expect(ability.can('update', otherOpen)).toBe(false);
  });

  it('scopes Driver car washes to their own record', () => {
    const ability = factory.createForUser(createUser('DRIVER'));
    expect(
      ability.can('update', subject('CarWash', { driverId: 'driver-one' })),
    ).toBe(true);
    expect(
      ability.can('read', subject('CarWash', { driverId: 'driver-two' })),
    ).toBe(false);
    expect(
      ability.can('create', subject('CarWash', { driverId: 'driver-two' })),
    ).toBe(false);
  });

  it.each([
    ['job-orders', true],
    ['job-orders-with-materials', true],
    ['spare-parts', true],
    ['stock-ledger', true],
    ['checklists', true],
    ['car-washes', true],
    ['vehicles', false],
    ['compliance', false],
    ['drivers', false],
    ['assignments', false],
    ['fuel-entries', false],
    ['vehicle-summary', false],
  ])('limits Maintenance Officer report %s', (type, allowed) => {
    const ability = factory.createForUser(createUser('MAINTENANCE_OFFICER'));
    expect(ability.can('export', subject('Report', { type }))).toBe(allowed);
  });

  it.each([
    ['LICENSE_IMAGE', fleet],
    ['COMPLIANCE_DOCUMENT', fleet],
    ['JOB_ORDER_RECEIPT', maintenance],
    ['ODOMETER_PHOTO', [...maintenance, 'DRIVER']],
    ['CAR_WASH_PHOTO', [...maintenance, 'DRIVER']],
  ])('limits upload category %s by role', (category, allowed) => {
    const upload = subject('File', { category });
    expect(
      snapshots
        .filter(([, ability]) => ability.can('create', upload))
        .map(([role]) => role),
    ).toEqual(allowed);
  });
});

function createUser(
  role: UserRole,
  overrides: Partial<AbilityUser> = {},
): AbilityUser {
  return {
    id: 'test-user',
    role,
    canApproveJobOrders: false,
    isActive: true,
    driverId: 'driver-one',
    currentAssignmentVehicleId: 'vehicle-one',
    ...overrides,
  };
}
