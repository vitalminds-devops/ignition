import { StatusBadge } from '@/components/status-badge';
import { formatManilaDate, manilaToday } from '@/lib/formatters';
import type { Driver } from './api';

const DAY_MS = 86_400_000;

function daysLeft(expiresOn: string): number {
  return Math.round(
    (Date.parse(expiresOn) - Date.parse(manilaToday())) / DAY_MS,
  );
}

/** The license as a dated fact (DESIGN.md): Valid is plain text, the rest are badges. */
export function LicenseStatusBadge({
  driver,
}: {
  driver: Pick<Driver, 'licenseStatus' | 'licenseExpiresOn'>;
}) {
  const { licenseStatus, licenseExpiresOn } = driver;
  if (licenseStatus === 'EXPIRED')
    return (
      <StatusBadge tone="danger">
        Expired {formatManilaDate(licenseExpiresOn)}
      </StatusBadge>
    );
  if (licenseStatus === 'EXPIRING_SOON') {
    const days = daysLeft(licenseExpiresOn);
    return (
      <StatusBadge tone="warning">
        {days <= 0
          ? 'Expires today'
          : `Expires in ${days} ${days === 1 ? 'day' : 'days'}`}
      </StatusBadge>
    );
  }
  return (
    <span className="text-muted-foreground">
      Valid to {formatManilaDate(licenseExpiresOn)}
    </span>
  );
}

/** Active is plain text; Inactive is a neutral badge (DESIGN.md, Status tones). */
export function DriverStatusText({ isActive }: { isActive: boolean }) {
  return isActive ? (
    <span className="text-muted-foreground">Active</span>
  ) : (
    <StatusBadge tone="neutral" icon="off">
      Inactive
    </StatusBadge>
  );
}
