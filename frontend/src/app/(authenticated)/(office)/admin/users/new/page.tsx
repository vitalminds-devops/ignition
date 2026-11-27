import Link from 'next/link';
import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { canManageUsers } from '@/features/users/server-data';
import { UserForm } from '@/features/users/user-form';

export default async function NewUserPage() {
  const session = await requireSession('office');
  if (!canManageUsers(session)) return <ForbiddenState />;
  return (
    <section className="space-y-5">
      <header className="space-y-2">
        <Link
          href="/admin/users"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Users
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">New user</h1>
      </header>
      <UserForm actorId={session.user.id} csrfToken={session.csrfToken} />
    </section>
  );
}
