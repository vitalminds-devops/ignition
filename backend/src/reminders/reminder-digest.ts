export type ReminderKind =
  | 'REGISTRATION'
  | 'INSURANCE'
  | 'TOP_LOAD'
  | 'DRIVER_LICENSE';

export interface ReminderItem {
  kind: ReminderKind;
  status: 'EXPIRING_SOON' | 'EXPIRED';
  dueDate: string;
  daysLeft: number;
  vehicle: { id: string; plateNumber: string; brand: string; model: string } | null;
  driver: { id: string; name: string } | null;
  recordId: string;
}

export interface DigestLine {
  plate: string;
  vehicle: string;
  due: string;
  when: string;
  url: string;
}

export interface Digest {
  total: number;
  groups: { title: string; lines: DigestLine[] }[];
}

const GROUP_TITLES: Record<ReminderKind, string> = {
  REGISTRATION: 'Registration',
  INSURANCE: 'Insurance',
  TOP_LOAD: 'Top load',
  DRIVER_LICENSE: 'Driver licenses',
};
// "10 Dec 2026", the app's date style (DESIGN.md).
const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function describeDays(item: ReminderItem): string {
  if (item.daysLeft < 0) {
    const days = -item.daysLeft;
    return `Expired ${String(days)} ${days === 1 ? 'day' : 'days'} ago`;
  }
  if (item.daysLeft === 0) return 'Expires today';
  return `Expires in ${String(item.daysLeft)} ${item.daysLeft === 1 ? 'day' : 'days'}`;
}

/** A license line shows the driver's name; BR-13 rules out the license number. */
function describeRecord(
  item: ReminderItem,
  appOrigin: string,
): Pick<DigestLine, 'plate' | 'vehicle' | 'url'> {
  if (item.vehicle) {
    return {
      plate: item.vehicle.plateNumber,
      vehicle: `${item.vehicle.brand} ${item.vehicle.model}`,
      url: `${appOrigin}/vehicles/${item.vehicle.id}?tab=compliance`,
    };
  }
  return {
    plate: item.driver?.name ?? '',
    vehicle: 'license',
    url: `${appOrigin}/drivers/${item.recordId}`,
  };
}

/**
 * The digest groups items by type, most urgent first. BR-13: plates, vehicle
 * names, and dates only; no documents, numbers, or other personal data.
 */
export function buildDigest(items: ReminderItem[], appOrigin: string): Digest {
  const kinds = Object.keys(GROUP_TITLES) as ReminderKind[];
  const groups = kinds
    .map((kind) => ({
      title: GROUP_TITLES[kind],
      lines: items
        .filter((item) => item.kind === kind)
        .sort((a, b) => a.daysLeft - b.daysLeft)
        .map((item) => ({
          ...describeRecord(item, appOrigin),
          due: dayFormat.format(new Date(item.dueDate + 'T00:00:00Z')),
          when: describeDays(item),
        })),
    }))
    .filter((group) => group.lines.length);
  return { total: items.length, groups };
}
