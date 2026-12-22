import { z } from 'zod';
import {
  booleanQuerySchema,
  databaseText,
  idSchema,
  paginationQuerySchema,
  storedDaySchema,
} from '#src/common/schemas.js';
import { LicenseType } from '#src/generated/prisma/enums.js';
import { toE164Mobile } from './driver-rules.js';

const nameSchema = databaseText.trim().min(1).max(100);
const daySchema = z.iso.date();
const contactNumberSchema = z
  .string()
  .trim()
  .transform((value, context) => {
    const e164 = toE164Mobile(value);
    if (e164) return e164;
    context.addIssue({
      code: 'custom',
      message: 'Enter 09XXXXXXXXX or +639XXXXXXXXX.',
    });
    return z.NEVER;
  })
  .pipe(z.string());

const driverFields = {
  firstName: nameSchema,
  middleName: databaseText.trim().max(100).nullable().optional(),
  lastName: nameSchema,
  birthdate: storedDaySchema,
  contactNumber: contactNumberSchema,
  partnerId: idSchema.nullable().optional(),
  licenseNumber: databaseText
    .trim()
    .min(1)
    .max(30)
    .refine((value) => /[A-Za-z0-9]/.test(value), 'Enter a license number.'),
  licenseType: z.enum(LicenseType),
  licenseIssuedOn: daySchema.nullish(),
  licenseExpiresOn: daySchema,
  licenseFrontFileId: idSchema,
  licenseBackFileId: idSchema,
};

const datesOrdered = (input: {
  licenseIssuedOn?: string | null;
  licenseExpiresOn?: string;
}) =>
  !input.licenseIssuedOn ||
  !input.licenseExpiresOn ||
  input.licenseExpiresOn > input.licenseIssuedOn;
const datesOrderedIssue = {
  message: 'The expiry date must be after the issue date.',
  path: ['licenseExpiresOn'],
};

export const createDriverSchema = z
  .strictObject(driverFields)
  .refine(datesOrdered, datesOrderedIssue);

// AC-47.5: the expiry and images change only through the license history.
export const updateDriverSchema = z
  .strictObject(driverFields)
  .omit({
    licenseExpiresOn: true,
    licenseFrontFileId: true,
    licenseBackFileId: true,
  })
  .partial();

const licenseEntryFields = {
  expiresOn: daySchema,
  frontFileId: idSchema,
  backFileId: idSchema,
};

export const createDriverLicenseSchema = z.strictObject(licenseEntryFields);
export const updateDriverLicenseSchema = z
  .strictObject(licenseEntryFields)
  .partial();
export const voidDriverLicenseSchema = z.strictObject({
  reason: z.string().trim().min(1).max(500),
});

export const listDriversQuerySchema = paginationQuerySchema.extend({
  isActive: booleanQuerySchema.optional(),
  partnerId: idSchema.optional(),
  licenseStatus: z.enum(['VALID', 'EXPIRING_SOON', 'EXPIRED']).optional(),
  hasVehicle: booleanQuerySchema.optional(),
  q: z.string().trim().max(100).optional(),
  sort: z
    .templateLiteral([
      z.enum(['lastName', 'licenseExpiresOn']),
      ':',
      z.enum(['asc', 'desc']),
    ])
    .default('lastName:asc'),
});

export type CreateDriverInput = z.infer<typeof createDriverSchema>;
export type UpdateDriverInput = z.infer<typeof updateDriverSchema>;
export type ListDriversQuery = z.infer<typeof listDriversQuerySchema>;
export type CreateDriverLicenseInput = z.infer<
  typeof createDriverLicenseSchema
>;
export type UpdateDriverLicenseInput = z.infer<
  typeof updateDriverLicenseSchema
>;
export type VoidDriverLicenseInput = z.infer<typeof voidDriverLicenseSchema>;
