import { randomUUID } from 'node:crypto';
import type {
  Prisma,
  PrismaClient,
  User,
} from '#src/generated/prisma/client.js';

export function createUser(
  prisma: PrismaClient,
  overrides: Partial<Prisma.UserCreateInput> = {},
): Promise<User> {
  return prisma.user.create({
    data: {
      username: `test-${randomUUID()}`,
      passwordHash: 'unused-test-fixture',
      firstName: 'Test',
      lastName: 'User',
      role: 'VIEWER',
      ...overrides,
    },
  });
}
