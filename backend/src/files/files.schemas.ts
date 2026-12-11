import { z } from 'zod';
import { FileCategory } from '#src/generated/prisma/enums.js';

export const uploadBody = z.strictObject({ category: z.enum(FileCategory) });
export const fileParams = z.strictObject({ fileId: z.uuid() });
