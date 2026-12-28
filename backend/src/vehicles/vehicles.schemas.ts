import { z } from 'zod';
import {
  databaseText,
  idSchema,
  paginationQuerySchema,
} from '#src/common/schemas.js';
import { booleanQuerySchema } from '#src/common/schemas.js';
import {
  initialPeriodsSchema,
  overallSchema,
} from '#src/compliance/compliance.schemas.js';
import {
  DerivedVehicleStatus,
  ManualVehicleStatus,
  VehicleOwnership,
} from '#src/generated/prisma/enums.js';

const plateNumberSchema = databaseText
  .trim()
  .min(2)
  .max(20)
  .refine((plate) => /[A-Za-z0-9]/.test(plate), 'Enter a plate number.');
const nameSchema = (max: number) => databaseText.trim().min(1).max(max);
const optionalText = (max: number) =>
  databaseText.trim().max(max).nullable().optional();

const commonFields = {
  plateNumber: plateNumberSchema,
  brand: nameSchema(60),
  model: nameSchema(60),
  hasTopLoad: z.boolean().optional(),
};
export const TOP_LOAD_COMPANY_ONLY =
  'Top load applies only to Company vehicles.';
const companyFields = {
  companyId: idSchema,
  categoryId: idSchema,
  partnerId: idSchema.nullable().optional(),
  mvNumber: optionalText(30),
  orNumber: optionalText(30),
};
const ownerFields = {
  ownerFirstName: nameSchema(100),
  ownerMiddleName: optionalText(100),
  ownerLastName: nameSchema(100),
  ownerDepartmentId: idSchema,
};

export const COMPANY_FIELDS = Object.keys(companyFields);
export const OWNER_FIELDS = Object.keys(ownerFields);

export const createVehicleSchema = z.discriminatedUnion('ownership', [
  z.strictObject({
    ownership: z.literal('COMPANY'),
    ...commonFields,
    ...companyFields,
    initialPeriods: initialPeriodsSchema.optional(),
  }),
  z.strictObject({
    ownership: z.literal('PERSONAL'),
    ...commonFields,
    hasTopLoad: z.literal(false, TOP_LOAD_COMPANY_ONLY).optional(),
    ...ownerFields,
  }),
]);

export const updateVehicleSchema = z
  .strictObject({ ...commonFields, ...companyFields, ...ownerFields })
  .partial();

export const vehicleStatusSchema = z.enum([
  ...Object.values(DerivedVehicleStatus),
  ...Object.values(ManualVehicleStatus),
]);

export const listVehiclesQuerySchema = paginationQuerySchema.extend({
  ownership: z.enum(VehicleOwnership).default('COMPANY'),
  status: vehicleStatusSchema.optional(),
  categoryId: idSchema.optional(),
  companyId: idSchema.optional(),
  partnerId: idSchema.optional(),
  isDisposed: booleanQuerySchema.optional(),
  compliance: overallSchema.optional(),
  q: z.string().trim().max(100).optional(),
  sort: z
    .templateLiteral([
      z.enum(['plateNumber', 'brand', 'status', 'updatedAt']),
      ':',
      z.enum(['asc', 'desc']),
    ])
    .default('plateNumber:asc'),
});

export const setManualStatusSchema = z.strictObject({
  status: z.enum(ManualVehicleStatus),
  reason: z.string().trim().min(1).max(500),
});

export const historyQuerySchema = paginationQuerySchema;

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
export type ListVehiclesQuery = z.infer<typeof listVehiclesQuerySchema>;
export type SetManualStatusInput = z.infer<typeof setManualStatusSchema>;
export type HistoryQuery = z.infer<typeof historyQuerySchema>;

export const summaryQuerySchema = z
  .strictObject({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    error: 'The end date must be on or after the start date.',
  });

export type SummaryQuery = z.infer<typeof summaryQuerySchema>;
