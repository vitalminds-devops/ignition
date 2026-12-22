import { z } from 'zod';
import { parseCalendarDay } from '@/lib/formatters';

export function carWashFormSchema(
  today: string | (() => string),
  office: boolean,
  originalDate?: string,
) {
  return z.strictObject({
    vehicleId: z.uuid({ error: 'Choose a vehicle.' }),
    driverId: office ? z.uuid({ error: 'Choose a driver.' }) : z.literal(''),
    washDate: z
      .string()
      .refine(
        (day) => day === originalDate || !!parseCalendarDay(day),
        'Choose a wash date from year 0001 through 9999.',
      )
      .refine(
        (day) =>
          day === originalDate ||
          day <= (typeof today === 'function' ? today() : today),
        'Choose today or an earlier date.',
      ),
    location: z.string().trim().min(1, 'Enter a location.').max(100),
    notes: z.string().trim().max(2000),
    photoFileId: z.uuid({ error: 'Attach a photo of the wash.' }),
  });
}

export type CarWashFormValues = z.infer<ReturnType<typeof carWashFormSchema>>;
