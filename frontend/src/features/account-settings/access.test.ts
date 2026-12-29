import { createMongoAbility } from '@casl/ability';
import type { MongoAbility, RawRuleOf } from '@casl/ability';
import { expect, it } from 'vitest';
import { accessGroups } from './access';

type Rules = RawRuleOf<MongoAbility>[];

function accessOf(rules: Rules, label: string): string | undefined {
  return accessGroups(createMongoAbility(rules))
    .flatMap(({ items }) => items)
    .find((item) => item.label === label)?.access;
}

it.each<[Rules, string]>([
  [[], 'No access'],
  [[{ action: 'read', subject: 'JobOrder' }], 'View only'],
  [[{ action: ['read', 'update'], subject: 'JobOrder' }], 'View and edit'],
  [[{ action: ['read', 'approve'], subject: 'JobOrder' }], 'View and approve'],
  [
    [{ action: ['read', 'create', 'approve'], subject: 'JobOrder' }],
    'View, edit, and approve',
  ],
  [[{ action: 'manage', subject: 'all' }], 'View, edit, and approve'],
])('describes job order rules %j as %s', (rules, access) => {
  expect(accessOf(rules, 'Job orders')).toBe(access);
});

it('shows Reports as View and export', () => {
  expect(accessOf([{ action: 'export', subject: 'Report' }], 'Reports')).toBe(
    'View and export',
  );
});

it('shows a managed area as View and edit', () => {
  expect(accessOf([{ action: 'manage', subject: 'Vendor' }], 'Vendors')).toBe(
    'View and edit',
  );
});

it('leaves out Overview, and Admin for everyone else', () => {
  const groups = accessGroups(
    createMongoAbility<MongoAbility>([{ action: 'read', subject: 'Lookup' }]),
  );

  expect(groups.map(({ label }) => label)).toEqual([
    'Fleet',
    'Maintenance',
    'Records',
  ]);
});

it('shows an Admin the audit log as View only', () => {
  const rules: Rules = [
    { action: 'manage', subject: 'User' },
    { action: 'read', subject: 'AuditLog' },
  ];

  expect(accessOf(rules, 'Users')).toBe('View and edit');
  expect(accessOf(rules, 'Audit log')).toBe('View only');
});
