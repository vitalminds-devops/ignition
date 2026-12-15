import { randomUUID } from 'node:crypto';
import type {
  LookupValue,
  Prisma,
  PrismaClient,
} from '#src/generated/prisma/client.js';

export function createLookupValue(
  prisma: PrismaClient,
  overrides: Partial<Prisma.LookupValueCreateInput> = {},
): Promise<LookupValue> {
  const name = overrides.name ?? `Test ${randomUUID()}`;
  return prisma.lookupValue.create({
    data: {
      type: 'DEPARTMENT',
      name,
      nameKey: name.toLowerCase(),
      ...overrides,
    },
  });
}
