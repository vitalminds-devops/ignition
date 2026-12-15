import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { DriverWashList } from '@/features/car-washes/driver-wash-list';
import { readCarWashPage } from '@/features/car-washes/server';
import type { WashSearchParams } from '@/features/car-washes/server';
import { createAbility } from '@/features/shell/navigation';

export default async function DriverWashPage({
  searchParams,
}: {
  searchParams: Promise<WashSearchParams>;
}) {
  const session = await requireSession('driver');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'CarWash')) return <ForbiddenState />;
  return (
    <DriverWashList
      {...await readCarWashPage(await searchParams)}
      canCreate={ability.can('create', 'CarWash')}
    />
  );
}
