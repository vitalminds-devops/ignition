import { notFound } from 'next/navigation';
import { EmptyState, ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import {
  canOpen,
  createAbility,
  officeNavigation,
} from '@/features/shell/navigation';

export default async function OfficeSection({
  params,
}: {
  params: Promise<{ section: string[] }>;
}) {
  const { section } = await params;
  const session = await requireSession('office');
  const path = '/' + section.join('/');
  const item = officeNavigation
    .flatMap(({ items }) => items)
    .find(({ href }) => href === path);
  if (!item) notFound();
  if (!canOpen(createAbility(session.rules), item)) return <ForbiddenState />;
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight">{item.label}</h1>
      <EmptyState
        title={
          path === '/dashboard' ? 'No fleet activity yet' : 'No records yet'
        }
      />
    </div>
  );
}
