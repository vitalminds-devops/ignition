import { randomUUID } from 'node:crypto';
import type {
  Driver,
  Prisma,
  PrismaClient,
} from '#src/generated/prisma/client.js';

/** A license number no other test uses, e.g. "T01-1A2B3C4D". */
export function uniqueLicenseNumber(): string {
  return 'T01-' + randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
}

export function createDriver(
  prisma: PrismaClient,
  overrides: Partial<Prisma.DriverUncheckedCreateInput> = {},
): Promise<Driver> {
  const licenseNumber = overrides.licenseNumber ?? uniqueLicenseNumber();
  const licenseExpiresOn =
    overrides.licenseExpiresOn ?? new Date('2034-01-01T00:00:00.000Z');
  return prisma.driver.create({
    data: {
      firstName: 'Test',
      lastName: 'Driver',
      birthdate: new Date('1990-01-15T00:00:00.000Z'),
      contactNumber: '+639171234567',
      licenseNumber,
      licenseKey: licenseNumber.replace(/\s+/g, '').toUpperCase(),
      licenseType: 'PROFESSIONAL',
      licenseIssuedOn: new Date('2024-01-01T00:00:00.000Z'),
      ...overrides,
      licenseExpiresOn,
      // BR-41: every driver has a first license entry, as the API creates it.
      licenses: overrides.licenses ?? {
        create: { expiresOn: licenseExpiresOn },
      },
    },
  });
}
