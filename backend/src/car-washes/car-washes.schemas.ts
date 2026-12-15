import { z } from 'zod';
import { capturedAtSchema } from '#src/common/captured-at.js';
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';

const carWashFields = {
  vehicleId: idSchema,
  // Ignored for Drivers, who always record for themselves; required for office roles.
  driverId: idSchema.optional(),
  washDate: z.iso.date(),
  location: z.string().trim().min(1).max(100),
  notes: z.string().trim().max(2000).nullable().optional(),
  photoFileId: idSchema,
};

export const createCarWashSchema = z.strictObject({
  ...carWashFields,
  // BR-39: an offline wash; when sent, washDate is its Manila date.
  capturedAt: capturedAtSchema,
});
export const updateCarWashSchema = z.strictObject(carWashFields).partial();

export const listCarWashVehicleOptionsSchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
});

export const listCarWashesQuerySchema = paginationQuerySchema
  .extend({
    vehicleId: idSchema.optional(),
    driverId: idSchema.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    sort: z.enum(['washDate:desc', 'washDate:asc']).default('washDate:desc'),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    error: 'The end date must be on or after the start date.',
  });

export type CreateCarWashInput = z.infer<typeof createCarWashSchema>;
export type UpdateCarWashInput = z.infer<typeof updateCarWashSchema>;
export type ListCarWashesQuery = z.infer<typeof listCarWashesQuerySchema>;
export type ListCarWashVehicleOptionsQuery = z.infer<
  typeof listCarWashVehicleOptionsSchema
>;
