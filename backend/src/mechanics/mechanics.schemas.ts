import { z } from 'zod';
import {
  maintenanceContactFields,
  maintenanceListSchema,
} from '#src/common/maintenance-schemas.js';

export const listSchema = maintenanceListSchema.extend({
  sort: z.enum(['lastName:asc', 'lastName:desc']).default('lastName:asc'),
});
export const createSchema = z.strictObject({
  firstName: z.string().trim().min(1).max(100),
  middleName: z.string().trim().max(100).nullish(),
  lastName: z.string().trim().min(1).max(100),
  ...maintenanceContactFields,
});
export const updateSchema = createSchema
  .partial()
  .extend({ isActive: z.boolean().optional() });
export type ListQuery = z.infer<typeof listSchema>;
export type CreateInput = z.infer<typeof createSchema>;
export type UpdateInput = z.infer<typeof updateSchema>;
