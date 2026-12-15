import { describe, expect, it } from 'vitest';
import { safeNext } from './session';

describe('same-origin return paths', () => {
  it.each([
    'https://example.test',
    '//example.test',
    '/\\example.test',
    '/%2Fexample.test',
    '/login?q=1',
    '/api/v1',
    '/dashboard/../login',
    '/\t/host',
  ])('rejects %j', (destination) => {
    expect(safeNext(destination)).toBeUndefined();
  });

  it('preserves a local route, query and fragment', () => {
    expect(safeNext('/job-orders?page=2#list')).toBe('/job-orders?page=2#list');
  });
});
