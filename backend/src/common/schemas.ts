import { z } from 'zod';

export const idSchema = z.uuid();
export const storedDaySchema = z.iso
  .date()
  .refine(
    (day) => !day.startsWith('0000-'),
    'Use a date from year 0001 through 9999.',
  );
export const databaseText = z
  .string()
  .refine((value) => !value.includes('\0'), 'Remove the null character.');
export const booleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .pipe(z.boolean());
export const moneySchema = z.strictObject({
  amount: z.string().regex(/^-?\d{1,16}(\.\d{2})$/),
  currency: z.literal('PHP'),
});
export const paginationQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export interface Paginated<T> {
  items: T[];
  meta: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}
