import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EmptyState, ForbiddenState } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
  const ability = createAbility(session.rules);
  if (!canOpen(ability, item)) return <ForbiddenState />;
  const awaiting =
    path === '/dashboard' && ability.can('approve', 'JobOrder')
      ? session.counts.awaitingMyApproval
      : 0;
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight">{item.label}</h1>
      {/* shortcut: the M5 dashboard (T-5.2) replaces this placeholder banner. */}
      {awaiting > 0 && (
        <Alert>
          <AlertTitle>Awaiting my approval · {awaiting}</AlertTitle>
          <AlertDescription>
            <Link
              href="/job-orders?awaitingMyApproval=true"
              className="underline"
            >
              Review job orders waiting for your approval
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <EmptyState
        title={
          path === '/dashboard' ? 'No fleet activity yet' : 'No records yet'
        }
      />
    </div>
  );
}
