import { z } from 'zod';
import {
  maintenanceContactFields,
  maintenanceListSchema,
} from '#src/common/maintenance-schemas.js';

export const listSchema = maintenanceListSchema.extend({
  sort: z
    .enum(['name:asc', 'name:desc', 'code:asc', 'code:desc'])
    .default('name:asc'),
});
export const createSchema = z.strictObject({
  name: z.string().trim().min(1).max(150),
  ...maintenanceContactFields,
});
export const updateSchema = createSchema
  .partial()
  .extend({ isActive: z.boolean().optional() });
export type ListQuery = z.infer<typeof listSchema>;
export type CreateInput = z.infer<typeof createSchema>;
export type UpdateInput = z.infer<typeof updateSchema>;
