import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './app-config.js';

describe('startup environment', () => {
  it('reports only the setting name for a malformed origin', () => {
    expect(() =>
      validateEnv({ APP_ORIGIN: 'invalid-url', UPLOADS_DIR: tmpdir() }),
    ).toThrow('Invalid environment settings: APP_ORIGIN');
  });

  it('rejects missing required settings', () => {
    expect(() => validateEnv({})).toThrow('APP_ORIGIN, UPLOADS_DIR');
  });

  it('rejects an origin containing a path', () => {
    expect(() =>
      validateEnv({
        APP_ORIGIN: 'http://localhost:3000/login',
        UPLOADS_DIR: tmpdir(),
      }),
    ).toThrow('APP_ORIGIN');
  });

  it('accepts an HTTP origin and absolute uploads path', () => {
    expect(
      validateEnv({
        APP_ORIGIN: 'http://localhost:3000',
        UPLOADS_DIR: tmpdir(),
      }).NODE_ENV,
    ).toBe('development');
  });
});
