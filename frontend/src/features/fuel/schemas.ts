import { z } from 'zod';

const positive = (pattern: RegExp, places: number, label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${label}.`)
    .regex(pattern, `Use up to ${places} decimals.`)
    .refine(
      (value) => /[1-9]/.test(value),
      `The ${label} must be more than zero.`,
    );

/** §4.9, mirroring the API: one consumer, positive amounts, and the odometer for vehicles. */
export function fuelFormSchema(today: string) {
  return z
    .strictObject({
      purchaseDate: z
        .string()
        .min(1, 'Choose the purchase date.')
        .refine((value) => value <= today, "The date can't be in the future."),
      consumerType: z.enum(['VEHICLE', 'CONTAINER']),
      vehicleId: z.string(),
      containerId: z.string(),
      odometer: z
        .string()
        .trim()
        .regex(/^(\d+(\.\d)?)?$/, 'Use up to one decimal.'),
      poNumber: z
        .string()
        .trim()
        .min(1, 'Enter the PO number.')
        .max(50, 'Use 50 characters or fewer.'),
      poAmount: positive(/^\d+(\.\d{1,2})?$/, 2, 'PO amount'),
      actualAmount: positive(/^\d+(\.\d{1,2})?$/, 2, 'actual amount'),
      liters: positive(/^\d+(\.\d{1,3})?$/, 3, 'liters'),
      salesInvoice: z.string().trim().max(50, 'Use 50 characters or fewer.'),
      fuelStationId: z.string().min(1, 'Choose the fuel station.'),
      departmentId: z.string().min(1, 'Choose the department.'),
      siteAreaId: z.string().min(1, 'Choose the site area.'),
      driverId: z.string(),
      note: z.string().trim().max(2000, 'Use 2,000 characters or fewer.'),
    })
    .superRefine((values, context) => {
      const require = (path: keyof typeof values, message: string) => {
        if (!values[path])
          context.addIssue({ code: 'custom', path: [path], message });
      };
      if (values.consumerType === 'VEHICLE') {
        require('vehicleId', 'Choose the vehicle.');
        require('odometer', 'Enter the odometer reading.');
      } else {
        require('containerId', 'Choose the container.');
      }
    });
}

export type FuelFormValues = z.infer<ReturnType<typeof fuelFormSchema>>;
