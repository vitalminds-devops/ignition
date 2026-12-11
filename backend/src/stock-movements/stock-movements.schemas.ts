import { z } from 'zod';
import { idSchema, paginationQuerySchema } from '#src/common/schemas.js';
import { StockMovementType } from '#src/generated/prisma/enums.js';
import { stockAmount } from '#src/spare-parts/spare-parts.schemas.js';

const date = z.iso.date();
const base = { sparePartId: idSchema, movementDate: date };
const quantity = stockAmount.refine(
  (value) => Number(value) > 0,
  'Quantity must be positive.',
);
const reference = z.string().trim().max(100).nullish();
const vehicle = { vehicleId: idSchema, quantity };
export const movementCreateSchema = z.discriminatedUnion('type', [
  z.strictObject({
    ...base,
    type: z.literal('RECEIVED'),
    quantity,
    unitPrice: z.string().regex(/^\d{1,16}(\.\d{1,2})?$/),
    vendorId: idSchema.nullish(),
    reference,
  }),
  z.strictObject({
    ...base,
    ...vehicle,
    type: z.literal('ISSUED'),
    jobOrderId: idSchema.nullish(),
    reference,
  }),
  z.strictObject({
    ...base,
    ...vehicle,
    type: z.literal('RETURNED'),
    reason: z.string().trim().max(500).nullish(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('ADJUSTED'),
    quantityChange: z
      .string()
      .regex(/^-?\d{1,10}(\.\d{1,2})?$/)
      .refine(
        (value) => Number(value) !== 0,
        'Quantity change cannot be zero.',
      ),
    reason: z.string().trim().min(1).max(500),
  }),
]);
export const movementListSchema = paginationQuerySchema
  .extend({
    sparePartId: idSchema.optional(),
    vehicleId: idSchema.optional(),
    jobOrderId: idSchema.optional(),
    type: z.enum(StockMovementType).optional(),
    from: date.optional(),
    to: date.optional(),
    sort: z
      .enum(['createdAt:desc', 'movementDate:asc', 'movementDate:desc'])
      .default('createdAt:desc'),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    error: 'End date must follow start date.',
  });
export type MovementCreate = z.infer<typeof movementCreateSchema>;
export type MovementList = z.infer<typeof movementListSchema>;
