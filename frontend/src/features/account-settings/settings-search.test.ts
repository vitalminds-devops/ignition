import { createMongoAbility } from '@casl/ability';
import { expect, it } from 'vitest';
import { findSettings, listSettings } from './settings-search';

const settings = listSettings(createMongoAbility([]), false);

it.each([
  ['PASS', ['Password']],
  ['theme', ['Theme']],
  ['zzz', []],
  ['  ', []],
])('finds %j', (query, labels) => {
  expect(findSettings(query, settings).map(({ label }) => label)).toEqual(
    labels,
  );
});

it('leaves the sidebar setting out on phones', () => {
  const labels = listSettings(createMongoAbility([]), true).map(
    ({ label }) => label,
  );

  expect(labels).not.toContain('Collapse the sidebar');
});
