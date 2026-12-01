import { requireSession } from '@/features/auth/server-session';
import { TripEdit } from '@/features/trips/trip-detail';

export default async function EditTripPage({
  params,
}: {
  params: Promise<{ checklistId: string }>;
}) {
  const [session, { checklistId }] = await Promise.all([
    requireSession('driver'),
    params,
  ]);
  return <TripEdit id={checklistId} csrfToken={session.csrfToken} />;
}
