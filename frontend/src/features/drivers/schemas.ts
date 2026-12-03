import { z } from 'zod';

const MOBILE_PATTERN = /^(09|\+639)\d{9}$/;
const name = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${label}.`)
    .max(100, 'Use 100 characters or fewer.');
const date = (message: string) => z.string().min(1, message);

/** §4.7, mirroring the API: E.164 mobile numbers, expiry after issue, both images. */
export function driverFormSchema(today: string) {
  return z
    .strictObject({
      firstName: name('first name'),
      middleName: z.string().trim().max(100, 'Use 100 characters or fewer.'),
      lastName: name('last name'),
      birthdate: date('Choose the birthdate.').refine(
        (value) => value < today,
        'The birthdate must be in the past.',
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
        .min(4, 'Use at least 4 characters.')
        .max(30, 'Use 30 characters or fewer.'),
      // A string so a new driver starts with no type chosen.
      licenseType: z
        .string()
        .refine(
          (value) => value === 'PROFESSIONAL' || value === 'NON_PROFESSIONAL',
          'Choose the license type.',
        ),
      licenseIssuedOn: z.union([z.literal(''), z.iso.date()]),
      licenseExpiresOn: date('Choose the expiry date.'),
      licenseFrontFileId: z.string().min(1, 'Attach the front of the license.'),
      licenseBackFileId: z.string().min(1, 'Attach the back of the license.'),
    })
    .refine(
      ({ licenseIssuedOn, licenseExpiresOn }) =>
        !licenseIssuedOn ||
        !licenseExpiresOn ||
        licenseExpiresOn > licenseIssuedOn,
      {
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
