import { requireSession } from '@/features/auth/server-session';
import { TripEnd } from '@/features/trips/trip-detail';

export default async function EndTripPage({
  params,
}: {
  params: Promise<{ checklistId: string }>;
}) {
  const [session, { checklistId }] = await Promise.all([
    requireSession('driver'),
    params,
  ]);
  return <TripEnd id={checklistId} csrfToken={session.csrfToken} />;
}
