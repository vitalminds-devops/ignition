import Link from 'next/link';
import { ProfileForm } from '@/features/auth/account-forms';
import { requireSession } from '@/features/auth/server-session';

export default async function ProfilePage() {
  const session = await requireSession();
  return (
    <div className="max-w-xl space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight">Profile</h1>
      <section className="rounded-lg border bg-card p-5 sm:p-6">
        <ProfileForm session={session} />
      </section>
      <Link href="/change-password" className="inline-block underline">
        Change password
      </Link>
    </div>
  );
}
