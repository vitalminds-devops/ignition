import { describe, expect, it } from 'vitest';
import { hasIssues, isOverdue } from './checklist-view.js';
import type { Inspection } from './checklists.schemas.js';

const allGood: Inspection = {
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
};
const startedAt = new Date('2026-12-01T00:00:00.000Z');

describe('hasIssues (AC-29.1)', () => {
  it('is false when every item is Good', () => {
    expect(hasIssues(allGood)).toBe(false);
  });

  it.each(['BAD', 'FOR_REPAIR'] as const)(
    'is true for an item marked %s',
    (result) => {
      expect(hasIssues({ ...allGood, self: result })).toBe(true);
    },
  );
});

describe('isOverdue', () => {
  it('is false for an Open checklist at exactly 24 hours', () => {
    const now = new Date('2026-12-02T00:00:00.000Z');
    expect(isOverdue({ status: 'OPEN', startedAt }, now)).toBe(false);
  });

  it('is true for an Open checklist past 24 hours', () => {
    const now = new Date('2026-12-02T00:00:00.001Z');
    expect(isOverdue({ status: 'OPEN', startedAt }, now)).toBe(true);
  });

  it('is false for a Completed checklist', () => {
    const now = new Date('2026-12-05T00:00:00.000Z');
    expect(isOverdue({ status: 'COMPLETED', startedAt }, now)).toBe(false);
  });
});
