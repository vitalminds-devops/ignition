import { redirect } from 'next/navigation';

/** Editing a vehicle happens in the Edit vehicle Dialog on its profile. */
export default async function EditVehicleRoute({
  params,
}: {
  params: Promise<{ vehicleId: string }>;
}): Promise<never> {
  const { vehicleId } = await params;
  redirect('/vehicles/' + encodeURIComponent(vehicleId));
}
