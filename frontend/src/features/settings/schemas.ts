import { z } from 'zod';
import { SEND_TIMES } from './api';

export const settingsFormSchema = z.strictObject({
  reminderWindowDays: z
    .number({ error: 'Enter a number of days.' })
    .int('Use whole days.')
    .min(1, 'Use 1 to 180 days.')
    .max(180, 'Use 1 to 180 days.'),
  reminderSendTime: z.enum(SEND_TIMES, { error: 'Choose a time.' }),
});

export type SettingsFormValues = z.infer<typeof settingsFormSchema>;
