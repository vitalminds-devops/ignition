import type {
  Checklist,
  Prisma,
  PrismaClient,
} from '#src/generated/prisma/client.js';
import { createFile } from './file.factory.js';
import { createLookupValue } from './lookup-value.factory.js';
import { createCompanyVehicle } from './vehicle.factory.js';

const ALL_GOOD = {
  brakes: 'GOOD',
  lights: 'GOOD',
  oil: 'GOOD',
  water: 'GOOD',
  battery: 'GOOD',
  air: 'GOOD',
  gas: 'GOOD',
  engine: 'GOOD',
  tires: 'GOOD',
  tools: 'GOOD',
  self: 'GOOD',
} as const;

/** An Open checklist with its own vehicle, sites, and odometer photo unless given. */
export async function createChecklist(
  prisma: PrismaClient,
  required: { driverId: string; createdById: string },
  overrides: Partial<Prisma.ChecklistUncheckedCreateInput> = {},
): Promise<Checklist> {
  const [vehicleId, site, photoId] = await Promise.all([
    overrides.vehicleId ?? createCompanyVehicle(prisma).then(({ id }) => id),
    createLookupValue(prisma, { type: 'SITE_AREA' }),
    overrides.odometerInPhotoId ??
      createFile(prisma, required.createdById, {
        category: 'ODOMETER_PHOTO',
      }).then(({ id }) => id),
  ]);
  return prisma.checklist.create({
    data: {
      ...ALL_GOOD,
      ...required,
      vehicleId,
      startedAt: new Date(),
      originSiteId: site.id,
      destinationSiteId: site.id,
      odometerIn: '1000.0',
      odometerInPhotoId: photoId,
      remarks: 'Ready',
      ...overrides,
    },
  });
}
