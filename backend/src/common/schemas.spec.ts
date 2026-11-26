import { describe, expect, it } from 'vitest';
import { idSchema, moneySchema, paginationQuerySchema } from './schemas.js';

describe('API schemas', () => {
  it('defaults pagination and rejects pages over the size limit', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(paginationQuerySchema.safeParse({ pageSize: '101' }).success).toBe(
      false,
    );
  });

  it('preserves money as a decimal string', () => {
    const value = { amount: '1250.00', currency: 'PHP' };
    expect(moneySchema.parse(value)).toEqual(value);
    expect(moneySchema.safeParse({ ...value, amount: 1250 }).success).toBe(
      false,
    );
  });

  it('rejects invalid ids', () => {
    expect(idSchema.safeParse('not-a-uuid').success).toBe(false);
  });
});
