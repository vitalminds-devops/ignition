import { z } from 'zod';
import { manilaToday, parseCalendarDay } from '@/lib/formatters';

export const FUEL_AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;
export const FUEL_LITERS = /^\d{1,7}(\.\d{1,3})?$/;
const FUEL_ODOMETER = /^\d{1,9}(\.\d)?$/;

const positive = (
  pattern: RegExp,
  whole: number,
  places: number,
  label: string,
) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${label}.`)
    .regex(pattern, `Use up to ${whole} whole digits and ${places} decimals.`)
    .refine(
      (value) => /[1-9]/.test(value),
      `The ${label} must be more than zero.`,
    );

/** §4.9, mirroring the API: one consumer, positive amounts, and the odometer for vehicles. */
export function fuelFormSchema(originalDate?: string) {
  return z
    .strictObject({
      purchaseDate: z
        .string()
        .min(1, 'Choose the purchase date.')
        .refine(
          (value) => value === originalDate || !!parseCalendarDay(value),
          'Use a date from year 0001 through 9999.',
        )
        .refine(
          (value) => value === originalDate || value <= manilaToday(),
          "The date can't be in the future.",
        ),
      consumerType: z.enum(['VEHICLE', 'CONTAINER']),
      vehicleId: z.string(),
      containerId: z.string(),
      odometer: z
        .string()
        .trim()
        .refine(
          (value) => !value || FUEL_ODOMETER.test(value),
          'Use up to 9 whole digits and one decimal.',
        ),
      poNumber: z
        .string()
        .trim()
        .min(1, 'Enter the PO number.')
        .max(50, 'Use 50 characters or fewer.'),
      poAmount: positive(FUEL_AMOUNT, 16, 2, 'PO amount'),
      actualAmount: positive(FUEL_AMOUNT, 16, 2, 'actual amount'),
      liters: positive(FUEL_LITERS, 7, 3, 'liters'),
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
