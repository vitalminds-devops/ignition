import { TripDetail } from '@/features/trips/trip-detail';

export default async function TripPage({
  params,
}: {
  params: Promise<{ checklistId: string }>;
}) {
  const { checklistId } = await params;
  return <TripDetail id={checklistId} />;
}
