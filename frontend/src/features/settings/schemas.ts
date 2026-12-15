import { z } from 'zod';

export const settingsFormSchema = z.strictObject({
  reminderWindowDays: z
    .number({ error: 'Enter a number of days.' })
    .int('Use whole days.')
    .min(1, 'Use 1 to 180 days.')
    .max(180, 'Use 1 to 180 days.'),
  reminderSendTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):(00|30)$/, 'Choose a time.'),
});

export type SettingsFormValues = z.infer<typeof settingsFormSchema>;
