import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';
import { VehicleProfile } from '@/features/vehicles/vehicle-pages';

export default async function VehicleRoute({
  params,
}: {
  params: Promise<{ vehicleId: string }>;
}) {
  const { vehicleId } = await params;
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'Vehicle')) return <ForbiddenState />;
  return (
    <VehicleProfile
      vehicleId={vehicleId}
      csrfToken={session.csrfToken}
      permissions={{
        canUpdateVehicle: ability.can('update', 'Vehicle'),
        canReadCompliance: ability.can('read', 'CompliancePeriod'),
        canReadHistory: ability.can('read', 'History'),
        canReadAssignments: ability.can('read', 'Assignment'),
        canAssign: ability.can('create', 'Assignment'),
        canDeactivateDriver: ability.can('update', 'Driver'),
        canRecordFuel: ability.can('create', 'FuelEntry'),
        canReadSummary: ability.can('read', 'History'),
        canReadFuel: ability.can('read', 'FuelEntry'),
        canReadParts: ability.can('read', 'StockMovement'),
        canUpdateFuel: ability.can('update', 'FuelEntry'),
        canReadJobOrders: ability.can('read', 'JobOrder'),
        canCreateJobOrder: ability.can('create', 'JobOrder'),
        canReadChecklists: ability.can('read', 'Checklist'),
        canReadCarWashes: ability.can('read', 'CarWash'),
        canCreate: ability.can('create', 'CompliancePeriod'),
        canUpdate: ability.can('update', 'CompliancePeriod'),
        canVoid: ability.can('void', 'CompliancePeriod'),
      }}
    />
  );
}
