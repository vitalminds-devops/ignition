import { ApiException } from '#src/common/api-error.js';
import type { FilesService } from '#src/files/files.service.js';
import type { Prisma } from '#src/generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

export const LICENSE_AUDIT_ENTITY = 'DriverLicense';

interface LicenseImages {
  front: string | undefined;
  back: string | undefined;
  /** The request field to blame when front and back are the same file. */
  backField: string;
  uploaderId: string;
  current?: { frontFileId: string | null; backFileId: string | null };
}

/** Locks newly chosen license images for attachment (ADR-0004); unchanged ones are skipped. */
export async function attachLicenseImages(
  files: FilesService,
  tx: Tx,
  { front, back, backField, uploaderId, current }: LicenseImages,
): Promise<void> {
  const finalFront = front ?? current?.frontFileId;
  const finalBack = back ?? current?.backFileId;
  if (finalFront && finalFront === finalBack) {
    throw new ApiException(400, 'VALIDATION_FAILED', {
      message: 'Some fields are invalid.',
      details: [
        { field: backField, message: 'Upload a different image for the back.' },
      ],
    });
  }
  for (const [fileId, currentId] of [
    [front, current?.frontFileId],
    [back, current?.backFileId],
  ] as const) {
    if (fileId && fileId !== currentId)
      await files.lockForAttachment(tx, fileId, 'LICENSE_IMAGE', uploaderId);
  }
}

/** License entries that use, or once used (AC-47.4), a file as an image. */
export async function licenseIdsForImage(
  tx: Tx,
  fileId: string,
): Promise<string[]> {
  const [current, replaced] = await Promise.all([
    tx.driverLicense.findMany({
      where: { OR: [{ frontFileId: fileId }, { backFileId: fileId }] },
      select: { id: true },
    }),
    tx.auditLog.findMany({
      where: {
        entityType: LICENSE_AUDIT_ENTITY,
        OR: [
          { changes: { path: ['frontFileId', 'from'], equals: fileId } },
          { changes: { path: ['backFileId', 'from'], equals: fileId } },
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

/**
 * NFR-08: detaches every image of the driver's entries, voided ones included,
 * and returns those plus the replaced ones for deletion.
 */
export async function releaseLicenseImages(
  tx: Tx,
  driverId: string,
): Promise<string[]> {
  const entries = await tx.driverLicense.findMany({
    where: { driverId },
    select: { id: true, frontFileId: true, backFileId: true },
  });
  const replaced = await tx.auditLog.findMany({
    where: {
      entityType: LICENSE_AUDIT_ENTITY,
      entityId: { in: entries.map(({ id }) => id) },
    },
    select: { changes: true },
  });
  await tx.driverLicense.updateMany({
    where: { driverId },
    data: { frontFileId: null, backFileId: null },
  });
  const ids = [
    ...entries.flatMap(({ frontFileId, backFileId }) => [
      frontFileId,
      backFileId,
    ]),
    ...replaced.flatMap(({ changes }) => [
      replacedFileId(changes, 'frontFileId'),
      replacedFileId(changes, 'backFileId'),
    ]),
  ];
  return [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
}

function replacedFileId(
  changes: Prisma.JsonValue,
  field: 'frontFileId' | 'backFileId',
): unknown {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes))
    return null;
  const change = changes[field];
  if (!change || typeof change !== 'object' || Array.isArray(change))
    return null;
  return change.from;
}
