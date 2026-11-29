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
      canUpdate={ability.can('update', 'Vehicle')}
    />
  );
}
