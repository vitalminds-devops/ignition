import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { CarWashesList } from '@/features/car-washes/car-washes-list';
import { readCarWashPage } from '@/features/car-washes/server';
import type { WashSearchParams } from '@/features/car-washes/server';
import { createAbility } from '@/features/shell/navigation';

export default async function OfficeCarWashesPage({
  searchParams,
}: {
  searchParams: Promise<WashSearchParams>;
}) {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('read', 'CarWash')) return <ForbiddenState />;
  return (
    <CarWashesList
      {...await readCarWashPage(await searchParams)}
      csrfToken={session.csrfToken}
      canCreate={ability.can('create', 'CarWash')}
    />
  );
}
