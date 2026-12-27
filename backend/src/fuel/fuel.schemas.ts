import { z } from 'zod';
import { confirmWarningsSchema } from '#src/common/confirmations.js';
import {
  booleanQuerySchema,
  databaseText,
  idSchema,
  paginationQuerySchema,
  storedDaySchema,
} from '#src/common/schemas.js';
import { FuelConsumerType } from '#src/generated/prisma/enums.js';

const DECIMAL_PATTERNS = {
  2: /^\d{1,16}(\.\d{1,2})?$/,
  3: /^\d{1,7}(\.\d{1,3})?$/,
} as const;

/** A positive decimal string with at most 2 (money) or 3 (liters) decimals (BR-14). */
function positiveDecimal(places: keyof typeof DECIMAL_PATTERNS, label: string) {
  return z
    .string()
    .trim()
    .regex(
      DECIMAL_PATTERNS[places],
      `Use a number with up to ${String(places)} decimals.`,
    )
    .refine((value) => Number(value) > 0, `${label} must be more than zero.`);
}

const fuelFields = {
  purchaseDate: storedDaySchema,
  consumerType: z.enum(FuelConsumerType),
  vehicleId: idSchema.nullable().optional(),
  containerId: idSchema.nullable().optional(),
  odometer: z
    .string()
    .trim()
    .regex(/^\d{1,9}(\.\d)?$/, 'Use a reading with up to one decimal.')
    .nullable()
    .optional(),
  poNumber: databaseText.trim().min(1).max(50),
  poAmount: positiveDecimal(2, 'The PO amount'),
  actualAmount: positiveDecimal(2, 'The actual amount'),
  liters: positiveDecimal(3, 'Liters'),
  // AC-15.1: a blank invoice is a missing one.
  salesInvoice: databaseText
    .trim()
    .max(50)
    .transform((invoice) => invoice || null)
    .nullable()
    .optional(),
  fuelStationId: idSchema,
  departmentId: idSchema,
  siteAreaId: idSchema,
  driverId: idSchema.nullable().optional(),
  note: databaseText.trim().max(2000).nullable().optional(),
  confirmWarnings: confirmWarningsSchema,
};

export const createFuelEntrySchema = z.strictObject(fuelFields);

export const updateFuelEntrySchema = z
  .strictObject(fuelFields)
  .partial()
  .extend({ confirmWarnings: confirmWarningsSchema });

const fuelSorts = ['purchaseDate', 'actualAmount', 'liters'] as const;

export const listFuelEntriesQuerySchema = paginationQuerySchema
  .extend({
    consumerType: z.enum(FuelConsumerType).optional(),
    vehicleId: idSchema.optional(),
    containerId: idSchema.optional(),
    departmentId: idSchema.optional(),
    siteAreaId: idSchema.optional(),
    fuelStationId: idSchema.optional(),
    driverId: idSchema.optional(),
    missingInvoice: booleanQuerySchema.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    q: z.string().trim().max(50).optional(),
    sort: z
      .templateLiteral([z.enum(fuelSorts), ':', z.enum(['asc', 'desc'])])
      .default('purchaseDate:desc'),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    error: 'The end date must be on or after the start date.',
  });

export type CreateFuelEntryInput = z.infer<typeof createFuelEntrySchema>;
export type UpdateFuelEntryInput = z.infer<typeof updateFuelEntrySchema>;
export type ListFuelEntriesQuery = z.infer<typeof listFuelEntriesQuerySchema>;
