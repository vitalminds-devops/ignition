import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { FileOwnerResolver } from '#src/files/file-owner.registry.js';

/** BR-30: a car wash photo is readable by whoever may read its car wash. */
export const carWashPhotoResolver: FileOwnerResolver = {
  async isReferenced(fileId, tx) {
    return (await tx.carWash.count({ where: { photoFileId: fileId } })) > 0;
  },

  async canRead(fileId, ability, tx) {
    const where = {
      AND: [
        accessibleBy(ability, 'read').ofType('CarWash'),
        { photoFileId: fileId },
      ],
    };
    return (await tx.carWash.count({ where })) > 0;
  },
};
