import { z } from 'zod';
import {
  booleanQuerySchema,
  paginationQuerySchema,
} from '#src/common/schemas.js';
import { LookupType } from '#src/generated/prisma/enums.js';

const nameSchema = z.string().trim().min(1).max(100);
const sortOrderSchema = z.number().int().min(0).max(2_147_483_647);

export const listLookupsQuerySchema = paginationQuerySchema.extend({
  type: z.enum(LookupType).optional(),
  isActive: booleanQuerySchema.optional(),
  q: z.string().trim().max(100).optional(),
  sort: z
    .enum(['sortOrder:asc', 'sortOrder:desc', 'name:asc', 'name:desc'])
    .default('sortOrder:asc'),
});

export const createLookupSchema = z.strictObject({
  type: z.enum(LookupType),
  name: nameSchema,
  sortOrder: sortOrderSchema.optional(),
});

export const updateLookupSchema = z
  .strictObject({
    name: nameSchema,
    sortOrder: sortOrderSchema,
    isActive: z.boolean(),
  })
  .partial();

export type ListLookupsQuery = z.infer<typeof listLookupsQuerySchema>;
export type CreateLookupInput = z.infer<typeof createLookupSchema>;
export type UpdateLookupInput = z.infer<typeof updateLookupSchema>;
