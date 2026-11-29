import { expect, it, vi } from 'vitest';
import type { Prisma } from '#src/generated/prisma/client.js';
import { assertLookupReferences } from './lookup-references.js';

const stationId = '00000000-0000-4000-8000-000000000001';
const inactiveId = '00000000-0000-4000-8000-000000000002';
const missingId = '00000000-0000-4000-8000-000000000003';

function clientWith(): {
  tx: Prisma.TransactionClient;
  findMany: ReturnType<typeof vi.fn>;
} {
  const findMany = vi.fn().mockResolvedValue([
    { id: stationId, type: 'FUEL_STATION', isActive: true },
    { id: inactiveId, type: 'DEPARTMENT', isActive: false },
  ]);
  return {
    tx: { lookupValue: { findMany } } as unknown as Prisma.TransactionClient,
    findMany,
  };
}

it('accepts active values of the right type in one query', async () => {
  const { tx, findMany } = clientWith();
  await assertLookupReferences(tx, [
    { field: 'fuelStationId', type: 'FUEL_STATION', id: stationId },
    {
      field: 'departmentId',
      type: 'DEPARTMENT',
      id: inactiveId,
      currentId: inactiveId,
    },
  ]);
  expect(findMany).toHaveBeenCalledTimes(1);
  expect(findMany).toHaveBeenCalledWith({
    where: { id: { in: [stationId, inactiveId] } },
    select: { id: true, type: true, isActive: true },
  });
});

it('skips the query when no ids are given', async () => {
  const { tx, findMany } = clientWith();
  await assertLookupReferences(tx, [
    { field: 'departmentId', type: 'DEPARTMENT', id: null },
    { field: 'partnerId', type: 'PARTNER' },
  ]);
  expect(findMany).not.toHaveBeenCalled();
});

it('rejects an unknown id as a field validation error', async () => {
  const { tx } = clientWith();
  await expect(
    assertLookupReferences(tx, [
      { field: 'departmentId', type: 'DEPARTMENT', id: missingId },
    ]),
  ).rejects.toMatchObject({
    code: 'VALIDATION_FAILED',
    details: [{ field: 'departmentId' }],
  });
});

it('rejects a value of another type', async () => {
  const { tx } = clientWith();
  await expect(
    assertLookupReferences(tx, [
      { field: 'departmentId', type: 'DEPARTMENT', id: stationId },
    ]),
  ).rejects.toMatchObject({
    code: 'LOOKUP_TYPE_MISMATCH',
    details: [{ field: 'departmentId' }],
  });
});

it('rejects a deactivated value unless the record already has it', async () => {
  const { tx } = clientWith();
  await expect(
    assertLookupReferences(tx, [
      {
        field: 'departmentId',
        type: 'DEPARTMENT',
        id: inactiveId,
        currentId: stationId,
      },
    ]),
  ).rejects.toMatchObject({
    code: 'INACTIVE_REFERENCE',
    details: [{ field: 'departmentId' }],
  });
});
