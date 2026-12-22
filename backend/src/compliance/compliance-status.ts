/** A calendar day as `YYYY-MM-DD`, in Asia/Manila. */
export type Day = string;

export type ComplianceStatus =
  | 'MISSING'
  | 'UPCOMING'
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'EXPIRED'
  | 'NOT_APPLICABLE';
export type OverallCompliance =
  'COMPLIANT' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';
export type PeriodCoverage = Exclude<
  ComplianceStatus,
  'MISSING' | 'NOT_APPLICABLE'
>;

export interface PeriodDates {
  startDate: Day;
  endDate: Day;
}

export interface ComplianceState {
  status: ComplianceStatus;
  /** The end of continuous coverage, or the last end date once Expired. */
  endDate: Day | null;
  /** Days from today to `endDate`; negative once Expired, null when Missing or Upcoming. */
  daysLeft: number | null;
}

const DAY_MS = 86_400_000;
const manilaCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function manilaDate(now: Date): Day {
  return manilaCalendar.format(now);
}

function daysBetween(from: Day, to: Day): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** Follows renewals that start on or the day after the coverage end (AC-10.1, AC-10.2). */
function coverageEnd(sorted: PeriodDates[], from: PeriodDates): Day {
  let end = from.endDate;
  for (const period of sorted) {
    if (daysBetween(end, period.startDate) <= 1 && period.endDate > end)
      end = period.endDate;
  }
  return end;
}

/** BR-08 for one type, from its non-voided periods. */
export function computeTypeState(
  periods: PeriodDates[],
  today: Day,
  windowDays: number,
): ComplianceState {
  const sorted = [...periods].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  );
  const first = sorted.at(0);
  if (!first) return { status: 'MISSING', endDate: null, daysLeft: null };
  const covering = sorted.find(
    ({ startDate, endDate }) => startDate <= today && today <= endDate,
  );
  if (covering) {
    const endDate = coverageEnd(sorted, covering);
    const daysLeft = daysBetween(today, endDate);
    const status = daysLeft > windowDays ? 'ACTIVE' : 'EXPIRING_SOON';
    return { status, endDate, daysLeft };
  }
  if (first.startDate > today)
    return {
      status: 'UPCOMING',
      endDate: coverageEnd(sorted, first),
      daysLeft: null,
    };
  const endDate = sorted
    .map((period) => period.endDate)
    .filter((end) => end < today)
    .sort()
    .at(-1) as Day;
  return { status: 'EXPIRED', endDate, daysLeft: daysBetween(today, endDate) };
}

const OVERALL_ORDER: [OverallCompliance, ComplianceStatus[]][] = [
  ['EXPIRED', ['EXPIRED']],
  ['MISSING', ['MISSING', 'UPCOMING']],
  ['EXPIRING_SOON', ['EXPIRING_SOON']],
];

/** Compliant only when every applicable type is Active; otherwise the worst state wins (BR-08, BR-40). */
export function computeOverall(
  typeStatuses: ComplianceStatus[],
): OverallCompliance {
  for (const [overall, statuses] of OVERALL_ORDER) {
    if (typeStatuses.some((status) => statuses.includes(status)))
      return overall;
  }
  return 'COMPLIANT';
}

/** One non-voided period's place on the timeline, given its type's state. */
export function computePeriodCoverage(
  period: PeriodDates,
  typeStatus: ComplianceStatus,
  today: Day,
): PeriodCoverage {
  if (period.startDate > today) return 'UPCOMING';
  if (period.endDate < today) return 'EXPIRED';
  return typeStatus === 'EXPIRING_SOON' ? 'EXPIRING_SOON' : 'ACTIVE';
}
