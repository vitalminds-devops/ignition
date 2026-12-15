import { ApiException } from '#src/common/api-error.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import type { LookupType } from '#src/generated/prisma/enums.js';

export interface LookupReference {
  field: string;
  type: LookupType;
  id?: string | null;
  /** The value already on the record; it may stay even after it's deactivated (BR-33). */
  currentId?: string | null;
}

export async function assertLookupReferences(
  tx: Prisma.TransactionClient,
  references: LookupReference[],
): Promise<void> {
  const given = references.filter(
    (reference): reference is LookupReference & { id: string } =>
      Boolean(reference.id),
  );
  if (!given.length) return;
  const values = await tx.lookupValue.findMany({
    where: { id: { in: given.map(({ id }) => id) } },
    select: { id: true, type: true, isActive: true },
  });
  const byId = new Map(values.map((value) => [value.id, value]));
  for (const { field, type, id, currentId } of given) {
    const value = byId.get(id);
    if (!value) {
      throw new ApiException(400, 'VALIDATION_FAILED', {
        message: 'Some fields are invalid.',
        details: [{ field, message: 'Select a value from the list.' }],
      });
    }
    if (value.type !== type) {
      throw new ApiException(422, 'LOOKUP_TYPE_MISMATCH', {
        message: 'The selected value belongs to another list.',
        details: [{ field, message: 'Select a value from the right list.' }],
      });
    }
    if (!value.isActive && id !== currentId) {
      throw new ApiException(422, 'INACTIVE_REFERENCE', {
        message: 'The selected value is no longer active.',
        details: [{ field, message: 'Select an active value.' }],
      });
    }
  }
}
