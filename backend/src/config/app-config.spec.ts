import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './app-config.js';

describe('startup environment', () => {
  const databaseUrl = 'postgresql://ignition_app@localhost/ignition_test';

  it('reports only the setting name for a malformed origin', () => {
    expect(() =>
      validateEnv({ APP_ORIGIN: 'invalid-url', UPLOADS_DIR: tmpdir() }),
    ).toThrow('Invalid environment settings: DATABASE_URL, APP_ORIGIN');
  });

  it('rejects missing required settings', () => {
    expect(() => validateEnv({})).toThrow(
      'DATABASE_URL, APP_ORIGIN, UPLOADS_DIR',
    );
  });

  it('rejects an origin containing a path', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: databaseUrl,
        APP_ORIGIN: 'http://localhost:3000/login',
        UPLOADS_DIR: tmpdir(),
      }),
    ).toThrow('APP_ORIGIN');
  });

  it('accepts an HTTP origin and absolute uploads path', () => {
    expect(
      validateEnv({
        DATABASE_URL: databaseUrl,
        APP_ORIGIN: 'http://localhost:3000',
        UPLOADS_DIR: tmpdir(),
      }).NODE_ENV,
    ).toBe('development');
  });

  it('defaults the port to 3001 and reads PORT when set', () => {
    const required = {
      DATABASE_URL: databaseUrl,
      APP_ORIGIN: 'http://localhost:3000',
      UPLOADS_DIR: tmpdir(),
    };
    expect(validateEnv(required).PORT).toBe(3001);
    expect(validateEnv({ ...required, PORT: '4000' }).PORT).toBe(4000);
  });

  it('rejects an invalid port', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: databaseUrl,
        APP_ORIGIN: 'http://localhost:3000',
        UPLOADS_DIR: tmpdir(),
        PORT: '70000',
      }),
    ).toThrow('PORT');
  });
});

describe('mail settings', () => {
  const base = {
    DATABASE_URL: 'postgresql://ignition_app@localhost/ignition_test',
    APP_ORIGIN: 'http://localhost:3000',
    UPLOADS_DIR: tmpdir(),
  };

  it('leaves email off when no transport is set', () => {
    expect(validateEnv(base).MAIL_TRANSPORT).toBeUndefined();
  });

  it('requires the SMTP host and sender when SMTP is chosen', () => {
    expect(() => validateEnv({ ...base, MAIL_TRANSPORT: 'smtp' })).toThrow(
      'Invalid environment settings: SMTP_HOST, MAIL_FROM',
    );
  });

  it('rejects an invalid redirect address', () => {
    expect(() =>
      validateEnv({ ...base, MAIL_REDIRECT_TO: 'not-an-email' }),
    ).toThrow('MAIL_REDIRECT_TO');
  });
});

describe('S3 storage settings', () => {
  const settings = {
    DATABASE_URL: 'postgresql://vms_app@localhost/vms_test',
    APP_ORIGIN: 'http://localhost:3000',
    FILE_STORAGE_DRIVER: 's3',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_BUCKET: 'vms-test-uploads',
    S3_ACCESS_KEY_ID: 'test-access-key',
    S3_SECRET_ACCESS_KEY: 'test-secret-key',
  };

  it('allows S3 storage without a local uploads directory', () => {
    expect(validateEnv(settings)).toMatchObject({
      FILE_STORAGE_DRIVER: 's3',
      S3_REGION: 'us-east-1',
    });
  });

  it('reports a missing credential by setting name', () => {
    expect(() =>
      validateEnv({ ...settings, S3_SECRET_ACCESS_KEY: '' }),
    ).toThrow('Invalid environment settings: S3_SECRET_ACCESS_KEY');
  });

  it('reports an invalid S3 endpoint by setting name', () => {
    expect(() => validateEnv({ ...settings, S3_ENDPOINT: 'invalid' })).toThrow(
      'Invalid environment settings: S3_ENDPOINT',
    );
  });

  it('accepts a staging prefix with a trailing slash', () => {
    expect(
      validateEnv({ ...settings, S3_PREFIX: 'uploads-staging/' }),
    ).toMatchObject({
      S3_PREFIX: 'uploads-staging',
    });
  });
});

it('treats empty optional mail settings as unset', () => {
  const env = validateEnv({
    DATABASE_URL: 'postgresql://ignition_app@localhost/ignition_test',
    APP_ORIGIN: 'http://localhost:3000',
    UPLOADS_DIR: tmpdir(),
    MAIL_TRANSPORT: 'smtp',
    SMTP_HOST: '127.0.0.1',
    MAIL_FROM: 'Ignition <reminders@example.test>',
    SMTP_USER: '',
    SMTP_PASSWORD: '',
    MAIL_REDIRECT_TO: '',
  });
  expect(env.SMTP_USER).toBeUndefined();
  expect(env.MAIL_REDIRECT_TO).toBeUndefined();
});
