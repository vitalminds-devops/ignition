import { z } from 'zod';
import { getNewPasswordSchema } from '#src/auth/password.js';
import {
  booleanQuerySchema,
  databaseText,
  idSchema,
  paginationQuerySchema,
} from '#src/common/schemas.js';
import { UserRole } from '#src/generated/prisma/enums.js';

const sortPairSchema = z.templateLiteral([
  z.enum(['lastName', 'username', 'createdAt']),
  ':',
  z.enum(['asc', 'desc']),
]);

export const listUsersQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  role: z.enum(UserRole).optional(),
  isActive: booleanQuerySchema.optional(),
  canApproveJobOrders: booleanQuerySchema.optional(),
  sort: z
    .string()
    .refine((value) => {
      const pairs = value.split(',');
      return (
        z.array(sortPairSchema).min(1).max(3).safeParse(pairs).success &&
        new Set(pairs.map((pair) => pair.split(':')[0])).size === pairs.length
      );
    }, 'Use unique field:direction pairs for lastName, username, or createdAt.')
    .default('lastName:asc'),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

const requiredName = databaseText.trim().min(1).max(100);
const temporaryPasswordSchema = z.string().min(10).max(64);
const accountFields = {
  username: z
    .string()
    .regex(
      /^[A-Za-z0-9._-]{3,50}$/,
      'Use 3–50 letters, digits, periods, underscores, or hyphens.',
    )
    .toLowerCase(),
  firstName: requiredName,
  middleName: databaseText.trim().max(100).nullable().optional(),
  lastName: requiredName,
  jobTitle: databaseText.trim().max(100).nullable().optional(),
  email: databaseText
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email('Enter a valid email address.'))
    .nullable()
    .optional(),
  departmentId: idSchema.nullable().optional(),
  role: z.enum(UserRole),
  canApproveJobOrders: z.boolean().optional(),
  driverId: idSchema.nullable().optional(),
};

export const createUserSchema = z
  .strictObject({
    ...accountFields,
    temporaryPassword: temporaryPasswordSchema,
  })
  .superRefine(({ username, temporaryPassword }, ctx) => {
    const result = getNewPasswordSchema(username).safeParse(temporaryPassword);
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({
          code: 'custom',
          path: ['temporaryPassword'],
          message: issue.message,
        });
      }
    }
  });

export const updateUserSchema = z.strictObject(accountFields).partial();
export const resetPasswordSchema = z.strictObject({
  temporaryPassword: temporaryPasswordSchema,
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
