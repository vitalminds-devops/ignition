import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PasswordForm } from '@/features/auth/account-forms';
import {
  AccountTheme,
  AccountThemeScript,
} from '@/features/auth/account-theme';
import { AuthLayout } from '@/features/auth/auth-layout';
import { getSession } from '@/features/auth/server-session';
import { safeNext } from '@/features/auth/session';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import { TutorialProvider } from '@/features/tutorials/tutorial-provider';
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
  const { id, mustChangePassword } = session.user;
  return (
    // Outside the signed-in shell, so the page brings its own tutorial provider.
    <TutorialProvider userId={id}>
      <AccountThemeScript userId={id} />
      <AccountTheme userId={id} />
      <AuthLayout
        title={
          mustChangePassword
            ? 'Set a new password to continue'
            : 'Change password'
        }
        intro="Enter your current password and choose a new one."
        footer={
          <div className="flex flex-wrap items-center justify-center gap-x-4">
            <TutorialReplayLink id="page:change-password" />
            {!mustChangePassword && (
              <Link
                className="inline-flex min-h-11 items-center rounded-md underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                href="/profile"
              >
                {session.user.role === 'DRIVER'
                  ? 'Back to profile'
                  : 'Back to account settings'}
              </Link>
            )}
          </div>
        }
      >
        <PasswordForm session={session} next={next} />
      </AuthLayout>
    </TutorialProvider>
  );
}
