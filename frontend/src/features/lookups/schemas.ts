import { z } from 'zod';

export const lookupNameSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name.')
    .max(100, 'Use 100 characters or fewer.'),
});

export type LookupNameValues = z.infer<typeof lookupNameSchema>;
