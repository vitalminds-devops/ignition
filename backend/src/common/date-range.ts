/**
 * The given range, or the whole Manila month of `today` (YYYY-MM-DD) when
 * neither end is given; lists and summaries default to the current month.
 */
export function rangeOrMonth(
  range: { from?: string; to?: string },
  today: string,
): { from?: string; to?: string } {
  return range.from || range.to ? range : manilaMonthRange(today);
}

export function manilaMonthRange(today: string): { from: string; to: string } {
  const [year, month] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = today.slice(0, 8);
  return { from: prefix + '01', to: prefix + String(lastDay).padStart(2, '0') };
}

const DAY_MS = 86_400_000;

/** Whole Manila days for timestamp columns, with an exclusive upper bound. */
export function manilaTimestampRange({
  from,
  to,
}: {
  from?: string;
  to?: string;
}) {
  return {
    gte: from ? new Date(from + 'T00:00:00+08:00') : undefined,
    lt: to ? new Date(Date.parse(to + 'T00:00:00+08:00') + DAY_MS) : undefined,
  };
}
