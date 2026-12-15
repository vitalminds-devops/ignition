import { redirect } from 'next/navigation';

/** Editing a driver happens in the Edit Dialog on the driver page. */
export default async function EditDriverRoute({
  params,
}: {
  params: Promise<{ driverId: string }>;
}): Promise<never> {
  const { driverId } = await params;
  redirect('/drivers/' + encodeURIComponent(driverId));
}
