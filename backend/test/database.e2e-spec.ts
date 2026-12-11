import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { verify } from 'argon2';
import { afterAll, describe, expect, it } from 'vitest';
import { AbilityFactory } from '#src/authz/ability.factory.js';
import { accessibleBy } from '#src/authz/casl-prisma.js';
import { createPrismaClient } from '#src/prisma/prisma-client.js';
import { createFile } from './factories/file.factory.js';
import { createLookupValue } from './factories/lookup-value.factory.js';
import { createUser } from './factories/user.factory.js';
import { getTestDatabaseUrl } from './setup-database.js';

const prisma = createPrismaClient(getTestDatabaseUrl());
const runFile = promisify(execFile);

afterAll(async () => {
  await prisma.$disconnect();
});

describe('database foundation', () => {
  it('seeds settings, reference values and the first Admin once without replacing their password', async () => {
    const username = 'test-admin';
    const originalPassword = 'First-seed-fixture-135!';
    await runSeed(username, originalPassword);
    const before = await prisma.user.findUniqueOrThrow({ where: { username } });
    expect(before.mustChangePassword).toBe(true);
    expect(before.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verify(before.passwordHash, originalPassword)).toBe(true);

    await runSeed(username, 'Rerun-fixture-246!');
    const after = await prisma.user.findUniqueOrThrow({ where: { username } });
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
    expect(await prisma.systemSettings.count()).toBe(1);
    const references = await prisma.lookupValue.findMany({
      where: { name: { not: { startsWith: 'Test ' } } },
    });
    expect(references).toHaveLength(43);
    expect(references).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'SITE_AREA', name: 'Lalud' }),
        expect.objectContaining({ type: 'SITE_AREA', name: 'Parang' }),
        expect.objectContaining({ type: 'FUEL_STATION', name: 'Shell' }),
        expect.objectContaining({ type: 'FUEL_STATION', name: 'Caltex' }),
        expect.objectContaining({ type: 'FUEL_STATION', name: 'Seaoil' }),
      ]),
    );
  }, 30_000);

  it('inserts and reads an audit row as the runtime database role', async () => {
    const entry = await prisma.auditLog.create({
      data: { action: 'test.insert', entityType: 'Example' },
    });
    expect(
      await prisma.auditLog.findUnique({ where: { id: entry.id } }),
    ).toMatchObject({ action: 'test.insert' });
  });

  it('returns no audit records for a Viewer regardless of existing rows', async () => {
    const entry = await prisma.auditLog.create({
      data: { action: 'test.visibility', entityType: 'Example' },
    });
    const ability = new AbilityFactory().createForUser({
      id: 'test-viewer',
      role: 'VIEWER',
      canApproveJobOrders: false,
      isActive: true,
    });
    const rows = await prisma.auditLog.findMany({
      where: {
        AND: [{ id: entry.id }, accessibleBy(ability).ofType('AuditLog')],
      },
    });
    expect(rows).toEqual([]);
  });

  it('denies updating audit rows as the runtime database role', async () => {
    const entry = await prisma.auditLog.create({
      data: { action: 'test.update', entityType: 'Example' },
    });
    await expect(
      prisma.$executeRaw`UPDATE audit_logs SET action = 'altered' WHERE id = ${entry.id}::uuid`,
    ).rejects.toMatchObject({
      code: 'P2010',
      meta: { driverAdapterError: { cause: { code: '42501' } } },
    });
  });

  it('denies deleting audit rows as the runtime database role', async () => {
    const entry = await prisma.auditLog.create({
      data: { action: 'test.delete', entityType: 'Example' },
    });
    await expect(
      prisma.$executeRaw`DELETE FROM audit_logs WHERE id = ${entry.id}::uuid`,
    ).rejects.toMatchObject({
      code: 'P2010',
      meta: { driverAdapterError: { cause: { code: '42501' } } },
    });
  });

  it('rejects a driver with the approval flag', async () => {
    await expect(
      createUser(prisma, { role: 'DRIVER', canApproveJobOrders: true }),
    ).rejects.toThrow('users_driver_cannot_approve');
  });

  it('rejects a Driver user without a driver record (AC-03.3)', async () => {
    await expect(
      prisma.user.create({
        data: {
          username: 'unlinked-' + String(Date.now()),
          passwordHash: 'unused-test-fixture',
          firstName: 'Test',
          lastName: 'Driver',
          role: 'DRIVER',
        },
      }),
    ).rejects.toThrow('users_driver_link_matches_role');
  });

  it('links file uploads and users to the seeded models', async () => {
    const department = await createLookupValue(prisma);
    const user = await createUser(prisma, {
      department: { connect: { id: department.id } },
    });
    const file = await createFile(prisma, user.id);
    expect(user.departmentId).toBe(department.id);
    expect(file.uploadedById).toBe(user.id);
  });
});

async function runSeed(username: string, password: string): Promise<void> {
  await runFile(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
    env: {
      ...process.env,
      DATABASE_URL: getTestDatabaseUrl(),
      SEED_ADMIN_USERNAME: username,
      SEED_ADMIN_PASSWORD: password,
    },
  });
}
