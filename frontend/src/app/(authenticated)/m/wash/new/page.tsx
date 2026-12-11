import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { DriverCarWash } from '@/features/car-washes/driver-car-wash';
import { createAbility } from '@/features/shell/navigation';

export default async function DriverNewWashPage() {
  const session = await requireSession('driver');
  const ability = createAbility(session.rules);
  if (!ability.can('create', 'CarWash')) return <ForbiddenState />;
  return <DriverCarWash csrfToken={session.csrfToken} />;
}
