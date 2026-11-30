import { redirect } from 'next/navigation';

/** Registering a vehicle happens in the New vehicle Dialog on the list. */
export default function NewVehicleRoute(): never {
  redirect('/vehicles');
}
