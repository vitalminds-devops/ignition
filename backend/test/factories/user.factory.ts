import { randomUUID } from 'node:crypto';
import type {
  Prisma,
  PrismaClient,
  User,
} from '#src/generated/prisma/client.js';
import { createDriver } from './driver.factory.js';

export async function createUser(
  prisma: PrismaClient,
  overrides: Partial<Prisma.UserCreateInput> = {},
): Promise<User> {
  // The database requires every Driver user to link a driver record (AC-03.3).
  const driver =
    overrides.role === 'DRIVER' && !overrides.driver
      ? { connect: { id: (await createDriver(prisma)).id } }
      : undefined;
  return prisma.user.create({
    data: {
      username: `test-${randomUUID()}`,
      passwordHash: 'unused-test-fixture',
      firstName: 'Test',
      lastName: 'User',
      role: 'VIEWER',
      driver,
      ...overrides,
    },
  });
}
