import { z } from 'zod';

const password = z.string().min(1, 'Enter your password.').max(64);

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Enter your username.').max(50),
  password,
});

export const passwordSchema = (username: string) =>
  z
    .object({
      currentPassword: password,
      newPassword: z
        .string()
        .min(10, 'Use at least 10 characters.')
        .max(64)
        .refine(
          (value) => !value.toLowerCase().includes(username.toLowerCase()),
          'Password must not contain the username.',
        ),
      confirmPassword: z.string(),
    })
    .refine(
      ({ newPassword, confirmPassword }) => newPassword === confirmPassword,
      {
        path: ['confirmPassword'],
        message: 'Passwords must match.',
      },
    );

export const profileSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name.').max(100),
  middleName: z.string().trim().max(100),
  lastName: z.string().trim().min(1, 'Enter your last name.').max(100),
  jobTitle: z.string().trim().max(100),
});
