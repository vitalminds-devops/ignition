import { z } from 'zod';
import { parseCalendarDay } from '@/lib/formatters';

const text = (max: number) =>
  z.string().trim().max(max, `Use ${max} characters or fewer.`);
const id = z.union([z.uuid(), z.literal('')]);
const periodDraft = z.strictObject({
  include: z.boolean(),
  referenceNumber: text(50),
  startDate: z.string(),
  endDate: z.string(),
  documentFileId: z.string(),
  crDocumentFileId: z.string(),
});
export type PeriodDraft = z.infer<typeof periodDraft>;
export const FIRST_PERIOD_TYPES = [
  'REGISTRATION',
  'INSURANCE',
  'TOP_LOAD',
] as const;

/** The first periods a new vehicle offers: top load only with Has top load on (BR-40). */
export function firstPeriodTypes(
  hasTopLoad: boolean,
): (typeof FIRST_PERIOD_TYPES)[number][] {
  return FIRST_PERIOD_TYPES.filter((type) => type !== 'TOP_LOAD' || hasTopLoad);
}

export const vehicleFormSchema = z
  .strictObject({
    ownership: z.enum(['COMPANY', 'PERSONAL']),
    plateNumber: z
      .string()
      .trim()
      .min(2, 'Enter the plate number.')
      .max(20, 'Use 20 characters or fewer.'),
    brand: text(60).min(1, 'Enter the brand.'),
    model: text(60).min(1, 'Enter the model.'),
    companyId: id,
    categoryId: id,
    partnerId: id,
    mvNumber: text(30),
    orNumber: text(30),
    hasTopLoad: z.boolean(),
    ownerFirstName: text(100),
    ownerMiddleName: text(100),
    ownerLastName: text(100),
    ownerDepartmentId: id,
    firstPeriods: z.strictObject({
      REGISTRATION: periodDraft,
      INSURANCE: periodDraft,
      TOP_LOAD: periodDraft,
    }),
  })
  .superRefine((values, ctx) => {
    const required: [keyof typeof values, string][] =
      values.ownership === 'COMPANY'
        ? [
            ['companyId', 'Choose a company.'],
            ['categoryId', 'Choose a category.'],
          ]
        : [
            ['ownerFirstName', "Enter the owner's first name."],
            ['ownerLastName', "Enter the owner's last name."],
            ['ownerDepartmentId', 'Choose a department.'],
          ];
    for (const [field, message] of required) {
      if (!values[field])
        ctx.addIssue({ code: 'custom', path: [field], message });
    }
    if (values.ownership !== 'COMPANY') return;
    for (const type of firstPeriodTypes(values.hasTopLoad)) {
      const draft = values.firstPeriods[type];
      if (!draft.include) continue;
      const issue = (field: keyof PeriodDraft, message: string) =>
        ctx.addIssue({
          code: 'custom',
          path: ['firstPeriods', type, field],
          message,
        });
      if (!draft.referenceNumber) issue('referenceNumber', 'Enter the number.');
      if (!draft.startDate) issue('startDate', 'Choose the start date.');
      else if (!parseCalendarDay(draft.startDate))
        issue('startDate', 'Use a date from year 0001 through 9999.');
      if (!draft.endDate) issue('endDate', 'Choose the end date.');
      else if (!parseCalendarDay(draft.endDate))
        issue('endDate', 'Use a date from year 0001 through 9999.');
      if (draft.startDate && draft.endDate && draft.endDate <= draft.startDate)
        issue('endDate', 'End date must be after the start date');
      const isRegistration = type === 'REGISTRATION';
      if (!draft.documentFileId)
        issue(
          'documentFileId',
          isRegistration ? 'Attach the OR.' : 'Attach the document.',
        );
      // AC-09.5: registration takes the OR and the CR as separate files.
      if (isRegistration && !draft.crDocumentFileId)
        issue('crDocumentFileId', 'Attach the CR.');
    }
  });

export type VehicleFormValues = z.infer<typeof vehicleFormSchema>;

export const COMPANY_FORM_FIELDS = [
  'companyId',
  'categoryId',
  'partnerId',
  'mvNumber',
  'orNumber',
] as const;
export const OWNER_FORM_FIELDS = [
  'ownerFirstName',
  'ownerMiddleName',
  'ownerLastName',
  'ownerDepartmentId',
] as const;
