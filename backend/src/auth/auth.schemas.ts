import { z } from 'zod';
import { passwordSchema, usernameSchema } from './password.js';

export const loginSchema = z.strictObject({
  username: usernameSchema,
  password: passwordSchema,
});
export type LoginInput = z.infer<typeof loginSchema>;

export const profileSchema = z.strictObject({
  firstName: z.string().trim().min(1).max(100).optional(),
  middleName: z.string().trim().max(100).nullable().optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  jobTitle: z.string().trim().max(100).nullable().optional(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const changePasswordSchema = z.strictObject({
  currentPassword: passwordSchema,
  newPassword: z.string().min(10).max(64),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
