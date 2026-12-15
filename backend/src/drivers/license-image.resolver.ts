import type { FileOwnerResolver } from '#src/files/file-owner.registry.js';

function driverWith(fileId: string) {
  return {
    OR: [{ licenseFrontFileId: fileId }, { licenseBackFileId: fileId }],
  };
}

/** AC-25.4: license images go only to roles that can read them (Admin and Fleet Officer). */
export const licenseImageResolver: FileOwnerResolver = {
  async isReferenced(fileId, tx) {
    return (await tx.driver.count({ where: driverWith(fileId) })) > 0;
  },

  async canRead(fileId, ability, tx) {
    if (
      !ability.can('read', 'Driver', 'licenseFront') ||
      !ability.can('read', 'Driver', 'licenseBack')
    )
      return false;
    return (await tx.driver.count({ where: driverWith(fileId) })) > 0;
  },
};
