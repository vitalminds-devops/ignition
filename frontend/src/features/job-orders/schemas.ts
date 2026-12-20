import { z } from 'zod';

export const MATERIAL_MONEY = /^\d{1,16}(\.\d{1,2})?$/;
export const MATERIAL_QUANTITY = /^\d{1,10}(\.\d{1,2})?$/;
const longText = z.string().trim().max(5000, 'Use 5,000 characters or fewer.');
/** A JO sequence as typed; blank means the next automatic number (AC-17.4). */
export const joNumberSchema = z
  .string()
  .trim()
  .regex(/^\d{0,4}$/, 'Use up to 4 digits.')
  .refine((value) => !value || Number(value) > 0, 'Use 1 to 9999.');

export const materialLineSchema = z.strictObject({
  sparePartId: z.string(),
  description: z
    .string()
    .trim()
    .min(1, 'Enter the material.')
    .max(200, 'Use 200 characters or fewer.'),
  quantity: z
    .string()
    .trim()
    .regex(MATERIAL_QUANTITY, 'Use up to 10 whole digits and 2 decimals.')
    .refine((value) => /[1-9]/.test(value), 'Must be more than zero.'),
  unit: z
    .string()
    .trim()
    .min(1, 'Enter the unit.')
    .max(20, 'Use 20 characters or fewer.'),
  unitPrice: z
    .string()
    .trim()
    .regex(MATERIAL_MONEY, 'Use up to 16 whole digits and 2 decimals.'),
  remarks: z.string().trim().max(500, 'Use 500 characters or fewer.'),
});

/** §4.10, mirroring `POST /job-orders` and `PATCH /job-orders/{id}`. */
export const jobOrderFormSchema = z.strictObject({
  serviceType: z.enum(['REPAIR', 'MAINTENANCE']),
  vehicleId: z.string().min(1, 'Choose the vehicle.'),
  driverId: z.string(),
  mechanicId: z.string(),
  dateRequested: z.string().min(1, 'Choose the date requested.'),
  numberSeq: joNumberSchema,
  odometer: z
    .string()
    .trim()
    .regex(/^(\d{1,9}(\.\d)?)?$/, 'Use up to one decimal.'),
  complaint: longText.min(1, 'Describe the complaint.'),
  diagnosis: longText,
  workDescription: longText,
  remarks: longText,
  otherCost: z
    .string()
    .trim()
    .refine(
      (value) => !value || MATERIAL_MONEY.test(value),
      'Use up to 16 whole digits and 2 decimals.',
    ),
  materials: z.array(materialLineSchema).max(100, 'Use 100 lines or fewer.'),
  dateStarted: z.string(),
  dateCompleted: z.string(),
});

export type JobOrderFormValues = z.infer<typeof jobOrderFormSchema>;
export type MaterialLineValues = z.infer<typeof materialLineSchema>;
