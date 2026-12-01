import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { DriverCarWash } from '@/features/car-washes/driver-car-wash';
import { washServerOptions } from '@/features/car-washes/server';
import { createAbility } from '@/features/shell/navigation';
import type { VehicleRef } from '@/features/trips/api';
import { vehicleUrl } from '@/features/vehicles/api';
import type { Vehicle } from '@/features/vehicles/api';
import { ApiError } from '@/lib/api-client';
import { getServerApi } from '@/lib/server-api';

async function readAssignedVehicle(id: string): Promise<VehicleRef | null> {
  try {
    const vehicle = await getServerApi().request<Vehicle>(
      vehicleUrl(id),
      await washServerOptions(),
    );
    const { plateNumber, brand, model, status } = vehicle;
    return status === 'DISPOSED' ? null : { id, plateNumber, brand, model };
  } catch (error) {
    if (error instanceof ApiError && [403, 404].includes(error.status))
      return null;
    throw error;
  }
}

export default async function DriverNewWashPage() {
  const session = await requireSession('driver');
  const ability = createAbility(session.rules);
  if (!ability.can('create', 'CarWash')) return <ForbiddenState />;
  const assigned = session.user.assignedVehicleId;
  return (
    <DriverCarWash
      csrfToken={session.csrfToken}
      assignedVehicle={assigned ? await readAssignedVehicle(assigned) : null}
    />
  );
}
