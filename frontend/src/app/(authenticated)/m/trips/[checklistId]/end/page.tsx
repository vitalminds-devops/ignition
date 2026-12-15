import { redirect } from 'next/navigation';
import { endTripUrl } from '@/features/trips/api';

/** The old end trip address; one static page now serves every trip (offline, ADR-0010). */
export default async function LegacyEndTripPage({
  params,
}: {
  params: Promise<{ checklistId: string }>;
}) {
  const { checklistId } = await params;
  redirect(endTripUrl({ id: checklistId }));
}
