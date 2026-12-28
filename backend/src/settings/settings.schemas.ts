import { z } from 'zod';

/** The digest stops sending after this, Asia/Manila (ADR-0006). */
export const LAST_SEND_TIME = '18:00';

export const updateSettingsSchema = z
  .strictObject({
    reminderWindowDays: z.number().int().min(1).max(180),
    reminderSendTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):(00|30)$/, {
        error: 'Use HH:MM in 30-minute steps.',
        abort: true,
      })
      .refine(
        (time) => time <= LAST_SEND_TIME,
        `Use a time up to ${LAST_SEND_TIME}.`,
      ),
  })
  .partial();

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
