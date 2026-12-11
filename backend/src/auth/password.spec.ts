import { describe, expect, it } from 'vitest';
import { getNewPasswordSchema } from './password.js';

describe('BR-02 password validation', () => {
  const schema = getNewPasswordSchema('example-admin');

  it('accepts 10 characters without requiring a character mix', () => {
    expect(schema.safeParse('abcdefghij').success).toBe(true);
  });

  it('accepts 64 characters and rejects longer or shorter passwords', () => {
    expect(schema.safeParse('x'.repeat(64)).success).toBe(true);
    expect(schema.safeParse('x'.repeat(65)).success).toBe(false);
    expect(schema.safeParse('too short').success).toBe(false);
  });

  it('rejects a username contained in a password regardless of case', () => {
    expect(schema.safeParse('Prefix-EXAMPLE-ADMIN-Suffix').success).toBe(false);
  });
});
