import { expect, it } from 'vitest';
import { nextStatus, resetForScopeChange } from './job-order-transitions.js';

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
