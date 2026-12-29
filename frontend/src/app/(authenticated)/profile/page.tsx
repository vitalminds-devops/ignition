import { redirect } from 'next/navigation';
import { requireSession } from '@/features/auth/server-session';
import { homeFor } from '@/features/auth/session';

/** An old address: a person's own settings are a window over their home page now. */
export default async function ProfilePage(): Promise<never> {
  const { user } = await requireSession();
  redirect(homeFor(user.role) + '?settings=account');
}
