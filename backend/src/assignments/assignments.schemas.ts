import { z } from 'zod';
import { confirmWarningsSchema } from '#src/common/confirmations.js';
import {
  booleanQuerySchema,
  databaseText,
  idSchema,
  paginationQuerySchema,
} from '#src/common/schemas.js';

const noteSchema = databaseText.trim().max(500).nullable().optional();

export const createAssignmentSchema = z.strictObject({
  driverId: idSchema,
  vehicleId: idSchema,
  // What the form saw; null means "had no current assignment" (AC-26.4).
  expectedDriverAssignmentId: idSchema.nullable(),
  expectedVehicleAssignmentId: idSchema.nullable(),
  note: noteSchema,
  confirmWarnings: confirmWarningsSchema,
});

export const endAssignmentSchema = z.strictObject({ note: noteSchema });

export const listAssignmentsQuerySchema = paginationQuerySchema
  .extend({
    driverId: idSchema.optional(),
    vehicleId: idSchema.optional(),
    current: booleanQuerySchema.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    sort: z.enum(['startedAt:desc', 'startedAt:asc']).default('startedAt:desc'),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    error: 'The end date must be on or after the start date.',
  });

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;
export type EndAssignmentInput = z.infer<typeof endAssignmentSchema>;
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;
