import { z } from 'zod';
import {
  booleanQuerySchema,
  databaseText,
  idSchema,
  paginationQuerySchema,
} from '#src/common/schemas.js';
import { LookupType } from '#src/generated/prisma/enums.js';

const nameSchema = databaseText.trim().min(1).max(100);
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

export const reorderLookupsSchema = z
  .strictObject({
    type: z.enum(LookupType),
    // Desired order, with the ranks and (for alphabetical sorts) names the user saw.
    order: z.array(
      z.tuple([idSchema, sortOrderSchema, z.string().max(100).optional()]),
    ),
  })
  .refine(
    ({ order }) => new Set(order.map(([id]) => id)).size === order.length,
    {
      path: ['order'],
      error: 'Each lookup must appear only once.',
    },
  );

export type ListLookupsQuery = z.infer<typeof listLookupsQuerySchema>;
export type CreateLookupInput = z.infer<typeof createLookupSchema>;
export type UpdateLookupInput = z.infer<typeof updateLookupSchema>;
export type ReorderLookupsInput = z.infer<typeof reorderLookupsSchema>;
