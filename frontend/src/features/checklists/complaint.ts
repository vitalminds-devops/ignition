import type { Trip } from '@/features/trips/api';
import { inspectionItems, resultLabels } from '@/features/trips/api';
import { formatManilaDate } from '@/lib/formatters';

export interface ChecklistPrefill {
  vehicleId: string;
  driverId: string;
  odometer: string;
  complaint: string;
  sourceChecklistId: string;
}

/** AC-29.2: a job order starts from the checklist's vehicle, driver, odometer, and flagged items. */
export function checklistPrefill(trip: Trip): ChecklistPrefill {
  const flagged = inspectionItems
    .filter(({ key }) => trip.inspection[key] !== 'GOOD')
    .map(({ key, label }) => `${label}: ${resultLabels[trip.inspection[key]]}`);
  return {
    vehicleId: trip.vehicle.id,
    driverId: trip.driver.id,
    odometer: trip.odometerOut ?? trip.odometerIn,
    complaint: `From trip checklist ${formatManilaDate(trip.startedAt)}: ${flagged.join('; ')}`,
    sourceChecklistId: trip.id,
  };
}
