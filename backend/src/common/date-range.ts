/**
 * The given range, or the whole Manila month of `today` (YYYY-MM-DD) when
 * neither end is given; lists and summaries default to the current month.
 */
export function rangeOrMonth(
  range: { from?: string; to?: string },
  today: string,
): { from?: string; to?: string } {
  if (range.from || range.to) return range;
  const [year, month] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = today.slice(0, 8);
  return { from: prefix + '01', to: prefix + String(lastDay).padStart(2, '0') };
}
