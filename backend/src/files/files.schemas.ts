import { z } from 'zod';
import { ComplianceType, FileCategory } from '#src/generated/prisma/enums.js';

export const uploadBody = z.discriminatedUnion('category', [
  z.strictObject({
    category: z.literal('COMPLIANCE_DOCUMENT'),
    complianceType: z.enum(ComplianceType),
  }),
  z.strictObject({
    category: z.enum(FileCategory).exclude(['COMPLIANCE_DOCUMENT']),
  }),
]);
export type UploadInput = z.infer<typeof uploadBody>;
export const fileParams = z.strictObject({ fileId: z.uuid() });
