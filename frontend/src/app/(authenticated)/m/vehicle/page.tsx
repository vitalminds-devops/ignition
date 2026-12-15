import { headers } from 'next/headers';
import { requireSession } from '@/features/auth/server-session';
import { RECENT_TRIPS } from '@/features/trips/api';
import type { TripSummary } from '@/features/trips/api';
import { MyVehicle } from '@/features/trips/my-vehicle';
import { vehicleUrl } from '@/features/vehicles/api';
import type { Vehicle } from '@/features/vehicles/api';
import { ApiError } from '@/lib/api-client';
import { getServerApi } from '@/lib/server-api';

export default async function MyVehiclePage() {
  const { user } = await requireSession('driver');
  if (!user.assignedVehicleId) return <MyVehicle vehicle={null} trips={[]} />;

  const api = getServerApi();
  const options = {
    headers: { cookie: (await headers()).get('cookie') ?? '' },
  };
  const query = new URLSearchParams({
    vehicleId: user.assignedVehicleId,
    pageSize: String(RECENT_TRIPS),
  });
  const [vehicle, trips] = await Promise.all([
    api
      .request<Vehicle>(vehicleUrl(user.assignedVehicleId), options)
      .catch((error: unknown) => {
        // A reassignment during the request can revoke access to this vehicle.
        if (error instanceof ApiError && [403, 404].includes(error.status))
          return null;
        throw error;
      }),
    api.list<TripSummary>('/checklists?' + query.toString(), options),
  ]);
  return <MyVehicle vehicle={vehicle} trips={vehicle ? trips.data : []} />;
}
