import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { listActiveLookups, listAllLookups, toLookupType } from './api';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const list = vi.fn();
afterEach(() => vi.clearAllMocks());

function pageOf(names: string[], page: number, totalPages: number) {
  return {
    data: names.map((name) => ({ id: name, name })),
    meta: { page, pageSize: 100, totalItems: 150, totalPages },
  };
}

it('offers pickers only active values', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  list.mockResolvedValue(pageOf(['Calapan'], 1, 1));
  await listActiveLookups('PARTNER');
  expect(list).toHaveBeenCalledWith(
    '/lookups?type=PARTNER&pageSize=100&page=1&isActive=true',
    { signal: undefined },
  );
});

it('reads every page of a list in order', async () => {
  vi.mocked(getBrowserApi).mockReturnValue({
    list,
    request: vi.fn(),
    upload: vi.fn(),
  });
  list
    .mockResolvedValueOnce(pageOf(['A'], 1, 2))
    .mockResolvedValueOnce(pageOf(['B'], 2, 2));
  const values = await listAllLookups('DEPARTMENT');
  expect(values.map(({ name }) => name)).toEqual(['A', 'B']);
  expect(list).toHaveBeenLastCalledWith(
    '/lookups?type=DEPARTMENT&pageSize=100&page=2',
    { signal: undefined },
  );
});

it('falls back to the first list for an unknown type', () => {
  expect(toLookupType('FUEL_STATION')).toBe('FUEL_STATION');
  expect(toLookupType('COLOR')).toBe('DEPARTMENT');
  expect(toLookupType(null)).toBe('DEPARTMENT');
});
