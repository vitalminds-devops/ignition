import { randomUUID } from 'node:crypto';
import type {
  Prisma,
  PrismaClient,
  Vehicle,
} from '#src/generated/prisma/client.js';
import { createLookupValue } from './lookup-value.factory.js';

/** A plate no other test uses, e.g. "T 1A2B3C4D". */
export function uniquePlate(): string {
  return 'T ' + randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
}

export async function createCompanyVehicle(
  prisma: PrismaClient,
  overrides: Partial<Prisma.VehicleUncheckedCreateInput> = {},
): Promise<Vehicle> {
  const [company, category] = await Promise.all([
    createLookupValue(prisma, { type: 'VEHICLE_COMPANY' }),
    createLookupValue(prisma, { type: 'VEHICLE_CATEGORY' }),
  ]);
  const plateNumber = overrides.plateNumber ?? uniquePlate();
  return prisma.vehicle.create({
    data: {
      ownership: 'COMPANY',
      plateNumber,
      plateKey: plateNumber.toUpperCase().replace(/[\s-]+/g, ''),
      brand: 'Mitsubishi',
      model: 'L300',
      companyId: company.id,
      categoryId: category.id,
      ...overrides,
    },
  });
}
