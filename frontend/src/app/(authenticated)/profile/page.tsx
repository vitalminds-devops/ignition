import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ProfileForm } from '@/features/auth/account-forms';
import { AppearanceSettings } from '@/features/auth/account-theme';
import { requireSession } from '@/features/auth/server-session';

export default async function ProfilePage() {
  const session = await requireSession();
  return (
    <div className="max-w-xl space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight">Profile</h1>
      <Card className="shadow-none">
        <CardContent>
          <ProfileForm session={session} />
        </CardContent>
      </Card>
      <Card className="shadow-none">
        <CardContent>
          <AppearanceSettings userId={session.user.id} />
        </CardContent>
      </Card>
      <Button asChild variant="outline">
        <Link href="/change-password">Change password</Link>
      </Button>
    </div>
  );
}
