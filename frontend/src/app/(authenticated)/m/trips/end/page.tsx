import { requireSession } from '@/features/auth/server-session';
import { TripEndPage } from '@/features/trips/trip-end';

export default async function EndTripPage() {
  const session = await requireSession('driver');
  return <TripEndPage csrfToken={session.csrfToken} />;
}
