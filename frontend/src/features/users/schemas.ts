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
  departmentId: z.union([z.uuid(), z.literal('')]),
  role: z.enum([
    'ADMIN',
    'FLEET_OFFICER',
    'MAINTENANCE_OFFICER',
    'VIEWER',
    'DRIVER',
  ]),
  canApproveJobOrders: z.boolean(),
  temporaryPassword: z.string(),
});

export type UserFormValues = z.infer<typeof userFormSchema>;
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
  );

export function generateTemporaryPassword(username: string): string {
  let password: string;
  do {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    password = Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
  } while (username && password.includes(username.toLowerCase()));
  return password;
}
