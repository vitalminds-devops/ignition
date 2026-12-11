import { z } from 'zod';
import {
  booleanQuerySchema,
  idSchema,
  paginationQuerySchema,
} from '#src/common/schemas.js';
import {
  PartCondition,
  PartSource,
  PartUnit,
} from '#src/generated/prisma/enums.js';

export const stockAmount = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);
export const partListSchema = paginationQuerySchema.extend({
  lowStock: booleanQuerySchema.optional(),
  isActive: booleanQuerySchema.optional(),
  defaultVendorId: idSchema.optional(),
  q: z.string().trim().optional(),
  sort: z
    .enum([
      'name:asc',
      'name:desc',
      'code:asc',
      'code:desc',
      'currentStock:asc',
      'currentStock:desc',
    ])
    .default('name:asc'),
});
export const partCreateSchema = z.strictObject({
  name: z.string().trim().min(1).max(150),
  unit: z.enum(PartUnit),
  source: z.enum(PartSource),
  condition: z.enum(PartCondition),
  minimumStock: stockAmount.optional(),
  defaultVendorId: idSchema.nullish(),
  remarks: z.string().trim().max(2000).nullish(),
});
export const partUpdateSchema = partCreateSchema
  .partial()
  .extend({ isActive: z.boolean().optional() });
export type PartList = z.infer<typeof partListSchema>;
export type PartCreate = z.infer<typeof partCreateSchema>;
export type PartUpdate = z.infer<typeof partUpdateSchema>;
