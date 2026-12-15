import { z } from 'zod';

export const updateSettingsSchema = z
  .strictObject({
    reminderWindowDays: z.number().int().min(1).max(180),
    reminderSendTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):(00|30)$/, 'Use HH:MM in 30-minute steps.'),
  })
  .partial();

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
