import { redirect } from 'next/navigation';
import { signedInDestination } from '@/features/auth/session';
import { getSession } from '@/features/auth/server-session';

export default async function Home() {
  const session = await getSession();
  redirect(session ? signedInDestination(session.user) : '/login');
}
