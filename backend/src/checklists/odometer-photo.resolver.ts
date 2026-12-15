import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { FileOwnerResolver } from '#src/files/file-owner.registry.js';
import type { Prisma } from '#src/generated/prisma/client.js';

function checklistWith(fileId: string): Prisma.ChecklistWhereInput {
  return {
    OR: [{ odometerInPhotoId: fileId }, { odometerOutPhotoId: fileId }],
  };
}

/** BR-28: an odometer photo is readable by whoever may read its checklist. */
export const odometerPhotoResolver: FileOwnerResolver = {
  async isReferenced(fileId, tx) {
    return (await tx.checklist.count({ where: checklistWith(fileId) })) > 0;
  },

  async canRead(fileId, ability, tx) {
    const where = {
      AND: [
        accessibleBy(ability, 'read').ofType('Checklist'),
        checklistWith(fileId),
      ],
    };
    return (await tx.checklist.count({ where })) > 0;
  },
};
