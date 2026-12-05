import { redirect } from 'next/navigation';
import { AccountCard } from '@/features/auth/account-card';
import { LoginForm } from '@/features/auth/account-forms';
import { getSession } from '@/features/auth/server-session';
import { safeNext, signedInDestination } from '@/features/auth/session';
import type { ReturnPathSearchParams } from '@/features/auth/session';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: ReturnPathSearchParams;
}) {
  const value = (await searchParams).next;
  const next = safeNext(typeof value === 'string' ? value : undefined);
  const session = await getSession();
  if (session) redirect(signedInDestination(session.user, next));
  return (
    <AccountCard
      title="Sign in to Ignition"
      intro="Use the username your administrator gave you."
      note="Forgot your password? Your administrator can reset it."
    >
      <LoginForm next={next} />
    </AccountCard>
  );
}
