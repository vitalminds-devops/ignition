import { describe, expect, it } from 'vitest';
import { ApiException } from './api-error.js';
import { assertConfirmed } from './confirmations.js';

const expired = {
  code: 'LICENSE_EXPIRED',
  field: 'driverId',
  message: 'The license expired on 1 Nov 2026.',
} as const;

describe('assertConfirmed (TC-CONF-01)', () => {
  it('passes when nothing needs confirming', () => {
    expect(() => {
      assertConfirmed([], []);
    }).not.toThrow();
  });

  it('asks for confirmation of each unconfirmed warning', () => {
    try {
      assertConfirmed([expired], ['ODOMETER_JUMP']);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      expect(error).toMatchObject({
        code: 'CONFIRMATION_REQUIRED',
        details: [expired],
      });
      expect((error as ApiException).getStatus()).toBe(422);
    }
  });

  it('passes once the warning is confirmed', () => {
    expect(() => {
      assertConfirmed([expired], ['LICENSE_EXPIRED']);
    }).not.toThrow();
  });
});
