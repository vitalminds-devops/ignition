import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { createAbility } from '@/features/shell/navigation';
import { EditVehiclePage } from '@/features/vehicles/vehicle-pages';

export default async function EditVehicleRoute({
  params,
}: {
  params: Promise<{ vehicleId: string }>;
}) {
  const { vehicleId } = await params;
  const session = await requireSession('office');
  if (!createAbility(session.rules).can('update', 'Vehicle'))
    return <ForbiddenState />;
  return (
    <EditVehiclePage vehicleId={vehicleId} csrfToken={session.csrfToken} />
  );
}
