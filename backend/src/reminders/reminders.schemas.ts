import { z } from 'zod';
import { paginationQuerySchema } from '#src/common/schemas.js';

export const listRemindersQuerySchema = paginationQuerySchema.extend({
  kind: z.enum(['REGISTRATION', 'INSURANCE', 'DRIVER_LICENSE']).optional(),
  status: z.enum(['EXPIRING_SOON', 'EXPIRED']).optional(),
  sort: z.enum(['dueDate:asc', 'dueDate:desc']).default('dueDate:asc'),
});

export type ListRemindersQuery = z.infer<typeof listRemindersQuerySchema>;
