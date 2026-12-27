import { z } from 'zod';
import { manilaToday, parseCalendarDay } from '@/lib/formatters';

const MOBILE_PATTERN = /^(09|\+639)\d{9}$/;
const name = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${label}.`)
    .max(100, 'Use 100 characters or fewer.');
const MIN_DRIVER_AGE = 18;

/** BR-44: the latest birthdate of someone who is at least 18 today. */
export function latestBirthdate(today: string): string {
  const year = Number(today.slice(0, 4)) - MIN_DRIVER_AGE;
  return String(year) + today.slice(4).replace('-02-29', '-02-28');
}

const date = (message: string) => z.string().min(1, message);

/** §4.7, mirroring the API: E.164 mobile numbers, expiry after issue, both images. */
export function driverFormSchema(original?: {
  birthdate?: string | null;
  licenseIssuedOn?: string | null;
  licenseNumber: string;
}) {
  return z
    .strictObject({
      firstName: name('first name'),
      middleName: z.string().trim().max(100, 'Use 100 characters or fewer.'),
      lastName: name('last name'),
      birthdate: date('Choose the birthdate.')
        .refine(
          (value) => value === original?.birthdate || !!parseCalendarDay(value),
          'Use a date from year 0001 through 9999.',
        )
        .refine(
          (value) =>
            value === original?.birthdate ||
            value <= latestBirthdate(manilaToday()),
          'The driver must be at least 18 years old.',
        ),
      contactNumber: z
        .string()
        .transform((value) => value.replace(/[\s-]/g, ''))
        .refine(
          (value) => MOBILE_PATTERN.test(value),
          'Enter 09XXXXXXXXX or +639XXXXXXXXX.',
        ),
      partnerId: z.string(),
      licenseNumber: z
        .string()
        .trim()
        .max(30, 'Use 30 characters or fewer.')
        .refine(
          (value) =>
            value === original?.licenseNumber.trim() ||
            /[A-Za-z0-9]/.test(value),
          'Enter a license number with a letter or digit.',
        ),
      // A string so a new driver starts with no type chosen.
      licenseType: z
        .string()
        .refine(
          (value) => value === 'PROFESSIONAL' || value === 'NON_PROFESSIONAL',
          'Choose the license type.',
        ),
      licenseIssuedOn: z
        .union([z.literal(''), z.iso.date()])
        .refine(
          (value) =>
            value === original?.licenseIssuedOn || value <= manilaToday(),
          'Choose today or an earlier date.',
        ),
      licenseExpiresOn: date('Choose the expiry date.'),
      // AC-47.5: on edit the images change only through the License history.
      licenseFrontFileId: original
        ? z.string()
        : z.string().min(1, 'Attach the front of the license.'),
      licenseBackFileId: original
        ? z.string()
        : z.string().min(1, 'Attach the back of the license.'),
    })
    .refine(
      ({ birthdate, licenseIssuedOn }) =>
        !licenseIssuedOn ||
        (licenseIssuedOn === original?.licenseIssuedOn &&
          birthdate === original.birthdate) ||
        licenseIssuedOn > birthdate,
      {
        path: ['licenseIssuedOn'],
        message: 'The issue date must be after the birthdate.',
      },
    )
    .refine(
      ({ licenseIssuedOn, licenseExpiresOn }) =>
        !licenseIssuedOn ||
        !licenseExpiresOn ||
        licenseExpiresOn > licenseIssuedOn,
      original
        ? {
            path: ['licenseIssuedOn'],
            message:
              "The issue date must be before the current license's expiry.",
          }
        : {
            path: ['licenseExpiresOn'],
            message: 'The expiry date must be after the issue date.',
          },
    );
}

export type DriverFormInput = z.input<ReturnType<typeof driverFormSchema>>;
export type DriverFormValues = z.output<ReturnType<typeof driverFormSchema>>;

export const PERSON_FIELDS = [
  'firstName',
  'middleName',
  'lastName',
  'birthdate',
  'contactNumber',
  'partnerId',
] as const;
export const LICENSE_FIELDS = [
  'licenseNumber',
  'licenseType',
  'licenseIssuedOn',
  'licenseExpiresOn',
  'licenseFrontFileId',
  'licenseBackFileId',
] as const;
