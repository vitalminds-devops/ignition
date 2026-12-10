import Link from 'next/link';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ProfileForm } from '@/features/auth/account-forms';
import { AppearanceSettings } from '@/features/auth/account-theme';
import { requireSession } from '@/features/auth/server-session';
import { roleLabels } from '@/features/auth/session';

export default async function ProfilePage() {
  const session = await requireSession();
  const { user } = session;
  return (
    <section className="grid max-w-2xl gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="text-muted-foreground">
          Your name, sign-in, and appearance in Ignition.
        </p>
      </header>
      <Card>
        <CardContent>
          <ProfileForm session={session} />
        </CardContent>
      </Card>
      <DetailCard>
        <DetailSection title="Sign-in">
          <DetailRow label="Username">
            <span className="font-mono text-[13px]">{user.username}</span>
          </DetailRow>
          <DetailRow label="Role">{roleLabels[user.role]}</DetailRow>
          <DetailRow label="Department">{user.department?.name}</DetailRow>
          <DetailRow label="Password">
            <Button asChild variant="outline" size="sm" className="-my-1">
              <Link href="/change-password">Change password</Link>
            </Button>
          </DetailRow>
        </DetailSection>
      </DetailCard>
      <Card>
        <CardContent>
          <AppearanceSettings userId={user.id} />
        </CardContent>
      </Card>
    </section>
  );
}
