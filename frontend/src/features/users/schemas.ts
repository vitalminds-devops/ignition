import { z } from 'zod';

export const userFormSchema = z.strictObject({
  username: z
    .string()
    .regex(
      /^[A-Za-z0-9._-]{3,50}$/,
      'Use 3–50 letters, digits, periods, underscores, or hyphens.',
    ),
  firstName: z.string().trim().min(1, 'Enter a first name.').max(100),
  middleName: z.string().trim().max(100),
  lastName: z.string().trim().min(1, 'Enter a last name.').max(100),
  jobTitle: z.string().trim().max(100),
  email: z
    .string()
    .trim()
    .max(254, 'Use 254 characters or fewer.')
    .refine(
      (value) => !value || z.email().safeParse(value).success,
      'Enter a valid email address.',
    ),
  departmentId: z.union([z.uuid(), z.literal('')]),
  role: z.enum([
    'ADMIN',
    'FLEET_OFFICER',
    'MAINTENANCE_OFFICER',
    'VIEWER',
    'DRIVER',
  ]),
  canApproveJobOrders: z.boolean(),
  driverId: z.string(),
  temporaryPassword: z.string(),
});

export type UserFormValues = z.infer<typeof userFormSchema>;

// AC-03.3: a Driver account links exactly one driver record.
const hasDriverLink = ({ role, driverId }: UserFormValues): boolean =>
  role !== 'DRIVER' || !!driverId;
const driverLinkIssue = { path: ['driverId'], message: 'Choose a driver.' };

export const editUserFormSchema = userFormSchema.refine(
  hasDriverLink,
  driverLinkIssue,
);
export const createUserFormSchema = userFormSchema
  .extend({
    temporaryPassword: z
      .string()
      .min(10, 'Use at least 10 characters.')
      .max(64, 'Use at most 64 characters.'),
  })
  .refine(
    ({ username, temporaryPassword }) =>
      !username ||
      !temporaryPassword.toLowerCase().includes(username.toLowerCase()),
    {
      path: ['temporaryPassword'],
      message: 'Password must not contain the username.',
    },
  )
  .refine(hasDriverLink, driverLinkIssue);

// No look-alikes (0/o, 1/l/i) so the password can be read out or typed from paper.
const PASSWORD_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const PASSWORD_GROUPS = 3;
const PASSWORD_GROUP_LENGTH = 4;
// Largest multiple of the alphabet size below 256, so every character is equally likely.
const UNBIASED_BYTE_LIMIT = 256 - (256 % PASSWORD_ALPHABET.length);

function randomCharacters(count: number): string {
  let result = '';
  while (result.length < count) {
    for (const byte of crypto.getRandomValues(new Uint8Array(count))) {
      if (byte < UNBIASED_BYTE_LIMIT && result.length < count)
        result += PASSWORD_ALPHABET[byte % PASSWORD_ALPHABET.length];
    }
  }
  return result;
}

/**
 * A readable one-time password such as "k7mp-4xra-93tq" (14 characters, about
 * 59 bits). It never contains the username; the user must change it at sign-in.
 */
export function generateTemporaryPassword(username: string): string {
  let password: string;
  do {
    const characters = randomCharacters(
      PASSWORD_GROUPS * PASSWORD_GROUP_LENGTH,
    );
    password = Array.from({ length: PASSWORD_GROUPS }, (_, group) =>
      characters.slice(
        group * PASSWORD_GROUP_LENGTH,
        (group + 1) * PASSWORD_GROUP_LENGTH,
      ),
    ).join('-');
  } while (username && password.includes(username.toLowerCase()));
  return password;
}
