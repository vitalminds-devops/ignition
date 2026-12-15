import { describe, expect, it } from 'vitest';
import { postgresSessionOptions } from './prisma-client.js';

describe('PostgreSQL session options', () => {
  it('sets UTC and preserves the selected schema search path', () => {
    expect(postgresSessionOptions('public')).toBe(
      '-c search_path=public -c timezone=UTC',
    );
    expect(postgresSessionOptions()).toBe('-c timezone=UTC');
  });
});
