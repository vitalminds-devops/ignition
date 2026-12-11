import { z } from 'zod';

export function carWashFormSchema(today: string, office: boolean) {
  return z.strictObject({
    vehicleId: z.uuid({ error: 'Choose a vehicle.' }),
    driverId: office ? z.uuid({ error: 'Choose a driver.' }) : z.literal(''),
    washDate: z.iso
      .date({ error: 'Choose a wash date.' })
      .refine((day) => day <= today, 'Choose today or an earlier date.'),
    location: z.string().trim().min(1, 'Enter a location.').max(100),
    notes: z.string().trim().max(2000),
    photoFileId: z.uuid({ error: 'Attach a photo of the wash.' }),
  });
}

export type CarWashFormValues = z.infer<ReturnType<typeof carWashFormSchema>>;
