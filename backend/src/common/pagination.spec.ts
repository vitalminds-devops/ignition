import { expect, it, vi } from 'vitest';
import { findPage, pageOffset } from './pagination.js';

it.each([
  [1, 20, 0],
  [2, 20, 20],
  [2_147_483_648, 1, 2_147_483_647],
  [2_147_483_649, 1, null],
  [21_474_837, 100, 2_147_483_600],
  [21_474_838, 100, null],
  [Number.MAX_SAFE_INTEGER, 100, null],
])('bounds the offset for page %s with size %s', (page, pageSize, offset) => {
  expect(pageOffset(page, pageSize)).toBe(offset);
});

it('skips the database item query for an unrepresentable offset', async () => {
  const select = vi.fn().mockResolvedValue(['row']);
  await expect(findPage(2, 20, select)).resolves.toEqual(['row']);
  await expect(findPage(Number.MAX_SAFE_INTEGER, 100, select)).resolves.toEqual(
    [],
  );
  expect(select).toHaveBeenCalledExactlyOnceWith(20);
});
