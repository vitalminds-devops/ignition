import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AccountCard } from '@/features/auth/account-card';
import { PasswordForm } from '@/features/auth/account-forms';
import { getSession } from '@/features/auth/server-session';
import { safeNext } from '@/features/auth/session';
import type { ReturnPathSearchParams } from '@/features/auth/session';

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: ReturnPathSearchParams;
}) {
  const session = await getSession();
  if (!session) redirect('/login');
  const value = (await searchParams).next;
  const next = safeNext(typeof value === 'string' ? value : undefined);
  return (
    <AccountCard
      title={
        session.user.mustChangePassword
          ? 'Set a new password to continue'
          : 'Change password'
      }
    >
      <PasswordForm session={session} next={next} />
      {!session.user.mustChangePassword && (
        <Link className="mt-4 inline-block underline" href="/profile">
          Back to profile
        </Link>
      )}
    </AccountCard>
  );
}
