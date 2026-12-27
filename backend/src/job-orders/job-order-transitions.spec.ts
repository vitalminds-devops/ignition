import { expect, it } from 'vitest';
import { AbilityFactory } from '#src/authz/ability.factory.js';
import type { UserRole } from '#src/generated/prisma/enums.js';
import {
  allowedOrderActions,
  nextStatus,
  resetForScopeChange,
} from './job-order-transitions.js';

it('allows only documented lifecycle transitions', () => {
  const statuses = [
    'DRAFT',
    'FOR_APPROVAL',
    'APPROVED',
    'IN_PROGRESS',
    'ON_HOLD',
    'COMPLETED',
    'CANCELLED',
  ] as const;
  const expected = {
    submit: ['FOR_APPROVAL', null, null, null, null, null, null],
    return: [null, 'DRAFT', null, null, null, null, null],
    approve: [null, 'APPROVED', null, null, null, null, null],
    start: [null, null, 'IN_PROGRESS', null, null, null, null],
    hold: [null, null, null, 'ON_HOLD', null, null, null],
    resume: [null, null, null, null, 'IN_PROGRESS', null, null],
    complete: [null, null, null, 'COMPLETED', null, null, null],
    cancel: [
      'CANCELLED',
      'CANCELLED',
      'CANCELLED',
      'CANCELLED',
      'CANCELLED',
      null,
      null,
    ],
  } as const;
  for (const [action, next] of Object.entries(expected)) {
    expect(
      statuses.map((status) =>
        nextStatus(status, action as keyof typeof expected),
      ),
    ).toEqual(next);
  }
  expect(statuses.map(resetForScopeChange)).toEqual([
    null,
    null,
    'DRAFT',
    'FOR_APPROVAL',
    'FOR_APPROVAL',
    null,
    null,
  ]);
});

it('offers changeNumber on every status only to users who can edit (BR-19, BR-21)', () => {
  const abilityFor = (role: UserRole) =>
    new AbilityFactory().createForUser({
      id: 'user-one',
      role,
      canApproveJobOrders: false,
      isActive: true,
    });
  const order = (status: 'DRAFT' | 'COMPLETED' | 'CANCELLED') => ({
    status,
    submittedById: null,
    approvalEditorIds: [],
    _count: { receipts: 0 },
  });
  const editor = abilityFor('MAINTENANCE_OFFICER');
  const viewer = abilityFor('VIEWER');
  expect(allowedOrderActions(order('CANCELLED'), editor)).toEqual([
    'changeNumber',
  ]);
  expect(allowedOrderActions(order('COMPLETED'), editor)).toEqual([
    'changeNumber',
    'attachReceipt',
  ]);
  expect(allowedOrderActions(order('DRAFT'), editor)).toEqual([
    'update',
    'changeNumber',
    'submit',
    'cancel',
    'attachReceipt',
  ]);
  expect(allowedOrderActions(order('CANCELLED'), viewer)).toEqual([]);
  expect(allowedOrderActions(order('COMPLETED'), viewer)).toEqual([]);
});
