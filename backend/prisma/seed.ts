import { existsSync } from 'node:fs';
import { hash, argon2id } from 'argon2';
import { z } from 'zod';
import { getNewPasswordSchema, usernameSchema } from '../src/auth/password.js';
import { createPrismaClient } from '../src/prisma/prisma-client.js';
import type { LookupType } from '../src/generated/prisma/enums.js';
import { postgresUrlSchema } from '../src/config/postgres-url.js';

// Same order as prisma.config.ts: real env vars win, then .env.local, then .env.
for (const file of ['.env.local', '.env'])
  if (existsSync(file)) process.loadEnvFile(file);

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
  FUEL_STATION: ['Petron', 'Shell', 'Caltex', 'Seaoil', 'Others'],
};

const adminSettings = z.object({
  SEED_ADMIN_USERNAME: usernameSchema,
  SEED_ADMIN_PASSWORD: z.string(),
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

    const password = getNewPasswordSchema(
      settings.data.SEED_ADMIN_USERNAME,
    ).safeParse(settings.data.SEED_ADMIN_PASSWORD);
    if (!password.success)
      throw new Error('The first Admin password must follow BR-02.');

    await tx.user.create({
      data: {
        username: settings.data.SEED_ADMIN_USERNAME,
        passwordHash: await hash(password.data, {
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
