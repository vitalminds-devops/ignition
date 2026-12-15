import { z } from 'zod';

export const usernameSchema = z.string().trim().toLowerCase().min(1).max(50);
export const passwordSchema = z.string().min(1).max(64);

export function getNewPasswordSchema(username: string): z.ZodType<string> {
  return z
    .string()
    .min(10)
    .max(64)
    .refine(
      (password) => !password.toLowerCase().includes(username.toLowerCase()),
      'Password must not contain the username.',
    );
}
