import { hash, argon2id } from 'argon2';
import { z } from 'zod';
import { createPrismaClient } from '../src/prisma/prisma-client.js';
import type { LookupType } from '../src/generated/prisma/enums.js';
import { postgresUrlSchema } from '../src/config/postgres-url.js';

const referenceLists: Partial<Record<LookupType, string[]>> = {
  DEPARTMENT: [
    'Executive',
    'Accounting',
    'Network',
    'Sales',
    'Technical',
    'Motorpool',
    'Human Resource',
    'Business Center',
    'Enablement',
    'Marketing',
    'Engineering',
    'Admin',
    'Maintenance',
  ],
  SITE_AREA: [
    'Baco',
    'Bansud',
    'Bongabong',
    'Bulalacao',
    'Calapan',
    'Gloria',
    'Mansalay',
    'Naujan',
    'Pinamalayan',
    'Pola',
    'Puerto Galera',
    'Roxas',
    'San Teodoro',
    'Socorro',
    'Victoria',
    'Lalud',
    'Parang',
  ],
  VEHICLE_CATEGORY: ['Toktok', 'L300', 'Lite Ace', 'Others'],
  PARTNER: ['JK2L2', 'MYFI', 'ICE', 'Optimus'],
  FUEL_STATION: ['Petron', 'Others'],
};

const adminSettings = z.object({
  SEED_ADMIN_USERNAME: z.string().trim().toLowerCase().min(1).max(50),
  SEED_ADMIN_PASSWORD: z.string().min(12).max(128),
});

const seedDatabase = postgresUrlSchema.safeParse(process.env.DATABASE_URL);
if (!seedDatabase.success)
  throw new Error('Invalid environment setting: DATABASE_URL');

const prisma = createPrismaClient(seedDatabase.data);
try {
  await prisma.$transaction(async (tx) => {
    // Serialize fresh installations so competing seeds cannot create two first Admins.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(194333231, 1)`;
    await tx.systemSettings.upsert({
      where: { singleton: true },
      update: {},
      create: { singleton: true },
    });

    for (const [type, names] of Object.entries(referenceLists)) {
      const lookupType = type as LookupType;
      await tx.lookupValue.createMany({
        skipDuplicates: true,
        data: names.map((name, sortOrder) => ({
          type: lookupType,
          name,
          nameKey: name.toLowerCase(),
          sortOrder,
        })),
      });
    }

    if (
      await tx.user.findFirst({
        where: { role: 'ADMIN' },
        select: { id: true },
      })
    )
      return;

    const settings = adminSettings.safeParse(process.env);
    if (!settings.success) {
      const fields = settings.error.issues.map(({ path }) => path.join('.'));
      throw new Error(
        `Invalid first-Admin seed settings: ${fields.join(', ')}`,
      );
    }

    await tx.user.create({
      data: {
        username: settings.data.SEED_ADMIN_USERNAME,
        passwordHash: await hash(settings.data.SEED_ADMIN_PASSWORD, {
          type: argon2id,
        }),
        firstName: 'VMS',
        lastName: 'Administrator',
        role: 'ADMIN',
        mustChangePassword: true,
      },
      select: { id: true },
    });
  });
} finally {
  await prisma.$disconnect();
}
