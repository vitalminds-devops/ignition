import { z } from 'zod';
import { toE164Mobile } from '#src/drivers/driver-rules.js';
import {
  booleanQuerySchema,
  databaseText,
  paginationQuerySchema,
} from './schemas.js';

export const maintenanceListSchema = paginationQuerySchema.extend({
  isActive: booleanQuerySchema.optional(),
  q: z.string().trim().optional(),
});

export const maintenanceContactFields = {
  address: databaseText.trim().max(255).nullish(),
  contactNumber: z
    .string()
    .regex(/^(09\d{9}|\+639\d{9})$/)
    .overwrite((value) => toE164Mobile(value) ?? value)
    .nullish(),
};
