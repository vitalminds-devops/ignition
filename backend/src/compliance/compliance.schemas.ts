import { z } from 'zod';
import {
  databaseText,
  idSchema,
  paginationQuerySchema,
  storedDaySchema,
} from '#src/common/schemas.js';
import { ComplianceType, PeriodStatus } from '#src/generated/prisma/enums.js';

const END_AFTER_START = 'End date must be after the start date';
const referenceSchema = databaseText.trim().min(1).max(50);

const periodFields = z.strictObject({
  type: z.enum(ComplianceType),
  referenceNumber: referenceSchema,
  startDate: storedDaySchema,
  endDate: storedDaySchema,
  documentFileId: idSchema,
  crDocumentFileId: idSchema.optional(),
});

interface PeriodDocuments {
  type: ComplianceType;
  documentFileId?: string;
  crDocumentFileId?: string | null;
}

/** AC-09.5, AC-46.1: registration needs a separate OR and CR; insurance and top load have one document. */
export function periodDocumentsIssue({
  type,
  documentFileId,
  crDocumentFileId,
}: PeriodDocuments): string | undefined {
  if (type !== 'REGISTRATION')
    return crDocumentFileId
      ? `${type === 'INSURANCE' ? 'Insurance' : 'Top load'} periods have one document.`
      : undefined;
  if (!crDocumentFileId) return 'Attach the CR.';
  if (crDocumentFileId === documentFileId)
    return 'Use different files for the OR and the CR.';
  return undefined;
}

export const createPeriodSchema = periodFields
  .refine(({ startDate, endDate }) => endDate > startDate, {
    path: ['endDate'],
    error: END_AFTER_START,
  })
  .superRefine((period, ctx) => {
    const message = periodDocumentsIssue(period);
    if (message)
      ctx.addIssue({ code: 'custom', path: ['crDocumentFileId'], message });
  });

/** AC-04.4, US-46: at most one first period of each type. */
export const initialPeriodsSchema = z
  .array(createPeriodSchema)
  .max(Object.values(ComplianceType).length)
  .refine(
    (periods) =>
      new Set(periods.map(({ type }) => type)).size === periods.length,
    'Add at most one period of each type.',
  );

export const updatePeriodSchema = periodFields
  .omit({ type: true })
  .partial()
  .refine(
    ({ startDate, endDate }) => !startDate || !endDate || endDate > startDate,
    { path: ['endDate'], error: END_AFTER_START },
  );

export const voidPeriodSchema = z.strictObject({
  reason: z.string().trim().min(1).max(500),
});

export const listPeriodsQuerySchema = paginationQuerySchema.extend({
  type: z.enum(ComplianceType).optional(),
  status: z.enum(PeriodStatus).optional(),
  sort: z.enum(['startDate:desc', 'startDate:asc']).default('startDate:desc'),
});

const typeStatusSchema = z.enum([
  'MISSING',
  'UPCOMING',
  'ACTIVE',
  'EXPIRING_SOON',
  'EXPIRED',
  'NOT_APPLICABLE',
]);
export const overallSchema = z.enum([
  'COMPLIANT',
  'EXPIRING_SOON',
  'EXPIRED',
  'MISSING',
]);

export const listComplianceQuerySchema = paginationQuerySchema
  .extend({
    overall: overallSchema.optional(),
    type: z.enum(ComplianceType).optional(),
    status: typeStatusSchema.optional(),
    q: z.string().trim().max(100).optional(),
    sort: z
      .enum([
        'daysLeft:asc',
        'daysLeft:desc',
        'plateNumber:asc',
        'plateNumber:desc',
      ])
      .default('daysLeft:asc'),
  })
  .refine(({ type, status }) => !status || type, {
    path: ['status'],
    error: 'Choose a type to filter by status.',
  });

export type CreatePeriodInput = z.infer<typeof createPeriodSchema>;
export type UpdatePeriodInput = z.infer<typeof updatePeriodSchema>;
export type VoidPeriodInput = z.infer<typeof voidPeriodSchema>;
export type ListPeriodsQuery = z.infer<typeof listPeriodsQuerySchema>;
export type ListComplianceQuery = z.infer<typeof listComplianceQuerySchema>;
