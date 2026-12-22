import type { FileOwnerResolver } from '#src/files/file-owner.registry.js';
import { licenseIdsForImage } from './license-images.js';

/** AC-25.4, AC-47.3: license images, voided and replaced ones included, go only to roles that can read them (Admin and Fleet Officer). */
export const licenseImageResolver: FileOwnerResolver = {
  async isReferenced(fileId, tx) {
    return (await licenseIdsForImage(tx, fileId)).length > 0;
  },

  async canRead(fileId, ability, tx) {
    if (
      !ability.can('read', 'Driver', 'licenseFront') ||
      !ability.can('read', 'Driver', 'licenseBack')
    )
      return false;
    return (await licenseIdsForImage(tx, fileId)).length > 0;
  },
};
