import { randomUUID } from 'node:crypto';
import { ApiException } from '#src/common/api-error.js';
import type { Warning } from '#src/common/confirmations.js';
import { Prisma } from '#src/generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

/** `NNNN` in `JO-{YYYY}-{NNNN}` (BR-19). */
export const MAX_NUMBER_SEQ = 9999;
// An entered number this far past the last one used is likely a typo (e.g. 9999 for 0999).
const NUMBER_JUMP_LIMIT = 100;

export function formatOrderNumber(year: number, seq: number): string {
  return `JO-${String(year)}-${String(seq).padStart(4, '0')}`;
}

export function numberJumpWarnings(
  year: number,
  lastSeq: number,
  enteredSeq: number | undefined,
): Warning[] {
  if (enteredSeq === undefined || enteredSeq <= lastSeq + NUMBER_JUMP_LIMIT)
    return [];
  const last = lastSeq ? formatOrderNumber(year, lastSeq) : 'none yet';
  return [
    {
      code: 'JO_NUMBER_JUMP',
      field: 'numberSeq',
      message: `${formatOrderNumber(year, enteredSeq)} is more than ${String(NUMBER_JUMP_LIMIT)} after the last JO number used in ${String(year)} (${last}). Check it before saving.`,
    },
  ];
}

/** The year's counter: the highest number assigned or entered so far. */
export async function lastOrderNumber(tx: Tx, year: number): Promise<number> {
  const rows = await tx.$queryRaw<{ last_value: number }[]>`
    SELECT last_value FROM document_counters
    WHERE type = 'JOB_ORDER' AND year = ${year}
  `;
  return rows.length ? rows[0].last_value : 0;
}

/**
 * The next number for the year, or the entered sequence. An entered sequence
 * raises the counter so automatic numbers continue after it (AC-17.6).
 */
export async function claimOrderNumber(
  tx: Tx,
  year: number,
  enteredSeq?: number,
): Promise<{ number: string; numberYear: number; numberSeq: number }> {
  await tx.$executeRaw`
    INSERT INTO document_counters (id, type, year, last_value, updated_at)
    VALUES (${randomUUID()}::uuid, 'JOB_ORDER', ${year}, 0, CURRENT_TIMESTAMP)
    ON CONFLICT (type, year) DO NOTHING
  `;
  const entered = enteredSeq ?? null;
  const [counter] = await tx.$queryRaw<{ last_value: number }[]>`
    UPDATE document_counters
    SET last_value = CASE WHEN ${entered}::int IS NULL THEN last_value + 1
        ELSE GREATEST(last_value, ${entered}::int) END,
      updated_at = CURRENT_TIMESTAMP
    WHERE type = 'JOB_ORDER' AND year = ${year}
    RETURNING last_value
  `;
  const numberSeq = enteredSeq ?? counter.last_value;
  // The transaction rolls back, so the counter keeps its value.
  if (numberSeq > MAX_NUMBER_SEQ) {
    const message = `Automatic JO numbers for ${String(year)} have reached ${formatOrderNumber(year, MAX_NUMBER_SEQ)}. Enter a JO number instead.`;
    throw new ApiException(422, 'JO_NUMBER_LIMIT', {
      message,
      details: [{ field: 'numberSeq', message }],
    });
  }
  return {
    number: formatOrderNumber(year, numberSeq),
    numberYear: year,
    numberSeq,
  };
}

export async function saveNumber<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const message = 'This JO number is already in use.';
      throw new ApiException(409, 'CONFLICT', {
        message,
        details: [{ field: 'numberSeq', message }],
      });
    }
    throw error;
  }
}
