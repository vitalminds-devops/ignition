import { z } from 'zod';
import { workDayError } from '@/lib/formatters';

export function carWashFormSchema(
  today: string | (() => string),
  office: boolean,
  originalDate?: string,
) {
  return z.strictObject({
    vehicleId: z.uuid({ error: 'Choose a vehicle.' }),
    driverId: office ? z.uuid({ error: 'Choose a driver.' }) : z.literal(''),
    washDate: z.string().superRefine((day, context) => {
      if (day === originalDate) return;
      const message = workDayError(
        day,
        typeof today === 'function' ? today() : today,
      );
      if (message) context.addIssue({ code: 'custom', message });
    }),
    location: z.string().trim().min(1, 'Enter a location.').max(100),
    notes: z.string().trim().max(2000),
    photoFileId: z.uuid({ error: 'Attach a photo of the wash.' }),
  });
}

export type CarWashFormValues = z.infer<ReturnType<typeof carWashFormSchema>>;
