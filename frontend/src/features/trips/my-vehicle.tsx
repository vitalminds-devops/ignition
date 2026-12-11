import type { JSX } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import { EmptyState } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import type { ComplianceState } from '@/features/compliance/api';
import { ComplianceStateBadge } from '@/features/compliance/compliance-badge';
import type { Vehicle } from '@/features/vehicles/api';
import { formatManilaDate, formatOdometer } from '@/lib/formatters';
import type { TripSummary } from './api';
import { TripCards } from './trip-list';

type AssignedVehicle = Pick<
  Vehicle,
  'plateNumber' | 'brand' | 'model' | 'latestOdometer' | 'compliance'
>;

function ComplianceFact({ state }: { state: ComplianceState }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <ComplianceStateBadge state={state} />
      {state.endDate &&
        (state.status === 'EXPIRING_SOON' || state.status === 'UPCOMING') && (
          <span className="text-sm text-muted-foreground">
            Valid to {formatManilaDate(state.endDate)}
          </span>
        )}
    </span>
  );
}

/** The driver's assigned vehicle and their own recent trips (AC-06.4). */
export function MyVehicle({
  vehicle,
  trips,
}: {
  vehicle: AssignedVehicle | null;
  trips: TripSummary[];
}): JSX.Element {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">My vehicle</h1>
      {vehicle ? (
        <>
          <DetailCard>
            <DetailSection title="Assigned vehicle">
              <DetailRow label="Plate">
                <PlateChip size="lg">{vehicle.plateNumber}</PlateChip>
              </DetailRow>
              <DetailRow label="Vehicle">
                {vehicle.brand} {vehicle.model}
              </DetailRow>
              <DetailRow label="Latest odometer">
                {vehicle.latestOdometer && (
                  <span className="font-mono">
                    {formatOdometer(vehicle.latestOdometer)}
                  </span>
                )}
              </DetailRow>
            </DetailSection>
            {vehicle.compliance && (
              <DetailSection title="Compliance">
                <DetailRow label="Registration">
                  <ComplianceFact state={vehicle.compliance.registration} />
                </DetailRow>
                <DetailRow label="Insurance">
                  <ComplianceFact state={vehicle.compliance.insurance} />
                </DetailRow>
              </DetailSection>
            )}
          </DetailCard>
          <section className="space-y-3" aria-labelledby="vehicle-recent-trips">
            <h2 id="vehicle-recent-trips" className="text-lg font-semibold">
              Recent trips
            </h2>
            {trips.length ? (
              <TripCards trips={trips} />
            ) : (
              <EmptyState title="No trips yet for this vehicle" />
            )}
          </section>
        </>
      ) : (
        <EmptyState title="No vehicle assigned" />
      )}
    </div>
  );
}
