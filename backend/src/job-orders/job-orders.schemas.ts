import { z } from 'zod';
import { confirmWarningsSchema } from '#src/common/confirmations.js';
import {
  booleanQuerySchema,
  databaseText,
  idSchema,
  paginationQuerySchema,
  storedDaySchema,
} from '#src/common/schemas.js';
import { JobOrderStatus, ServiceType } from '#src/generated/prisma/enums.js';
import { MAX_NUMBER_SEQ } from './job-order-numbers.js';

const date = z.iso.date();
export const returnOrderSchema = z.strictObject({
  note: z.string().trim().min(1).max(2000),
});
export const reasonSchema = z.strictObject({
  reason: z.string().trim().min(1).max(500),
});
export const approveOrderSchema = z.strictObject({
  expectedUpdatedAt: z.iso
    .datetime()
    .refine(
      (value) => !value.startsWith('0000-'),
      'Use a valid date and time.',
    ),
});
export const startOrderSchema = z
  .strictObject({ dateStarted: storedDaySchema.optional() })
  .default({});
export const completeOrderSchema = z.strictObject({
  dateCompleted: storedDaySchema,
});
export const attachReceiptsSchema = z.strictObject({
  fileIds: z
    .array(idSchema.overwrite((id) => id.toLowerCase()))
    .min(1)
    .max(10)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'Choose distinct receipt files.',
    ),
});
const text = databaseText.trim().max(5000).nullish();
const money = z.string().regex(/^\d{1,16}(\.\d{1,2})?$/);
const quantity = z
  .string()
  .regex(/^\d{1,10}(\.\d{1,2})?$/)
  .refine((value) => Number(value) > 0, 'Quantity must be positive.');
const material = z.strictObject({
  description: databaseText.trim().min(1).max(200),
  quantity,
  unit: databaseText.trim().min(1).max(20),
  unitPrice: money,
  sparePartId: idSchema.nullish(),
  remarks: databaseText.trim().max(500).nullish(),
});
const editable = z.strictObject({
  serviceType: z.enum(ServiceType),
  vehicleId: idSchema,
  driverId: idSchema.nullish(),
  mechanicId: idSchema.nullish(),
  dateRequested: date,
  odometer: z
    .string()
    .regex(/^\d{1,9}(\.\d)?$/)
    .nullish(),
  complaint: databaseText.trim().min(1).max(5000),
  diagnosis: text,
  workDescription: text,
  otherCost: money.optional(),
  remarks: text,
  materials: z.array(material).max(100).optional(),
  confirmWarnings: confirmWarningsSchema,
});
const numberSeq = z.number().int().min(1).max(MAX_NUMBER_SEQ);
export const orderCreateSchema = editable.extend({
  sourceChecklistId: idSchema.nullish(),
  numberSeq: numberSeq.optional(),
});
export const changeNumberSchema = z.strictObject({
  numberSeq,
  confirmWarnings: confirmWarningsSchema,
});
export const orderUpdateSchema = editable.partial().extend({
  dateStarted: storedDaySchema.nullish(),
  dateCompleted: storedDaySchema.nullish(),
});
export const orderListSchema = paginationQuerySchema
  .extend({
    status: z.enum(JobOrderStatus).optional(),
    serviceType: z.enum(ServiceType).optional(),
    vehicleId: idSchema.optional(),
    mechanicId: idSchema.optional(),
    awaitingMyApproval: booleanQuerySchema.optional(),
    q: z.string().trim().optional(),
    from: date.optional(),
    to: date.optional(),
    sort: z
      .enum([
        'dateRequested:asc',
        'dateRequested:desc',
        'number:asc',
        'number:desc',
        'totalCost:asc',
        'totalCost:desc',
        'submittedAt:asc',
        'submittedAt:desc',
      ])
      .default('dateRequested:desc'),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    error: 'End date must follow start date.',
  });

export type MaterialInput = z.infer<typeof material>;
export type OrderCreate = z.infer<typeof orderCreateSchema>;
export type OrderUpdate = z.infer<typeof orderUpdateSchema>;
export type ChangeNumber = z.infer<typeof changeNumberSchema>;
export type OrderList = z.infer<typeof orderListSchema>;
