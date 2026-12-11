import { redirect } from 'next/navigation';

/** Editing a fuel entry happens in the Edit Dialog on its page. */
export default async function EditFuelRoute({
  params,
}: {
  params: Promise<{ fuelEntryId: string }>;
}): Promise<never> {
  const { fuelEntryId } = await params;
  redirect('/fuel/' + encodeURIComponent(fuelEntryId));
}
