import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPublicEnv, getServerEnv } from './env';

afterEach(() => vi.unstubAllEnvs());

describe('frontend API environment', () => {
  it('uses the same-origin API path by default', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', undefined);
    expect(getPublicEnv().NEXT_PUBLIC_API_URL).toBe('/api/v1');
  });

  it('requires an absolute server API URL', () => {
    expect(() => getServerEnv({})).toThrow();
    expect(() => getServerEnv({ API_INTERNAL_URL: '/api/v1' })).toThrow();
    expect(
      getServerEnv({ API_INTERNAL_URL: 'http://localhost:3001/api/v1/' })
        .API_INTERNAL_URL,
    ).toBe('http://localhost:3001/api/v1');
  });

  it('rejects credentials and invalid paths', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://sample:example@ignition.test/api/v1');
    expect(() => getPublicEnv()).toThrow();
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://ignition.test/other');
    expect(() => getPublicEnv()).toThrow();
  });
});
