import { requireSession } from '@/features/auth/server-session';
import { TripForm } from '@/features/trips/trip-form';

export default async function NewTripPage() {
  const session = await requireSession('driver');
  return <TripForm csrfToken={session.csrfToken} />;
}
