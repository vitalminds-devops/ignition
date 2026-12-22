import type { Prisma } from '#src/generated/prisma/client.js';

interface LicenseEntry {
  expiresOn: Date;
  voidedAt: Date | null;
  createdAt: Date;
}

/** BR-41: the non-voided entry with the latest expiry; the newest one wins a tie. */
export function pickCurrentLicense<T extends LicenseEntry>(
  entries: readonly T[],
): T | null {
  return entries.reduce<T | null>((current, entry) => {
    if (entry.voidedAt) return current;
    if (!current) return entry;
    const byExpiry = entry.expiresOn.getTime() - current.expiresOn.getTime();
    const byCreated = entry.createdAt.getTime() - current.createdAt.getTime();
    return byExpiry > 0 || (byExpiry === 0 && byCreated > 0) ? entry : current;
  }, null);
}

/** The only writer of `drivers.license_expires_on` after create: call it in the transaction that changed the entries. */
export async function recalculateCurrentLicense(
  tx: Prisma.TransactionClient,
  driverId: string,
): Promise<void> {
  const entries = await tx.driverLicense.findMany({
    where: { driverId, voidedAt: null },
    select: { expiresOn: true, voidedAt: true, createdAt: true },
  });
  const current = pickCurrentLicense(entries);
  // Voiding the last entry is refused before this runs, so there is always one.
  if (!current) throw new Error(`Driver ${driverId} has no current license`);
  await tx.driver.update({
    where: { id: driverId },
    data: { licenseExpiresOn: current.expiresOn },
    select: { id: true },
  });
}
