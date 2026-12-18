import type { AppAbility } from '#src/authz/casl-prisma.js';
import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { FileOwnerResolver } from '#src/files/file-owner.registry.js';
import type { Prisma } from '#src/generated/prisma/client.js';

/** Periods that use, or once used, a file as their OR, CR, or policy. Replaced documents stay referenced (BR-10, AC-11.1). */
async function periodIdsFor(
  fileId: string,
  tx: Prisma.TransactionClient,
): Promise<string[]> {
  const [current, replaced] = await Promise.all([
    tx.compliancePeriod.findMany({
      where: {
        OR: [{ documentFileId: fileId }, { crDocumentFileId: fileId }],
      },
      select: { id: true },
    }),
    tx.auditLog.findMany({
      where: {
        entityType: 'CompliancePeriod',
        OR: [
          { changes: { path: ['documentFileId', 'from'], equals: fileId } },
          { changes: { path: ['crDocumentFileId', 'from'], equals: fileId } },
        ],
      },
      select: { entityId: true },
    }),
  ]);
  return [
    ...current.map(({ id }) => id),
    ...replaced.flatMap(({ entityId }) => (entityId ? [entityId] : [])),
  ];
}

export const complianceDocumentResolver: FileOwnerResolver = {
  async isReferenced(fileId, tx) {
    return (await periodIdsFor(fileId, tx)).length > 0;
  },

  // AC-12.2: only users who may read periods and can see the vehicle.
  async canRead(fileId: string, ability: AppAbility, tx) {
    if (!ability.can('read', 'CompliancePeriod')) return false;
    const ids = await periodIdsFor(fileId, tx);
    if (!ids.length) return false;
    const visible = await tx.compliancePeriod.count({
      where: {
        id: { in: ids },
        vehicle: accessibleBy(ability, 'read').ofType('Vehicle'),
      },
    });
    return visible > 0;
  },
};
