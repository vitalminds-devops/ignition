import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { JobOrderForm } from '@/features/job-orders/job-order-form';
import { JobOrderFormBreadcrumb } from '@/features/job-orders/job-order-form-breadcrumb';
import { createAbility } from '@/features/shell/navigation';

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

export default async function NewJobOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ vehicleId?: string | string[] }>;
}) {
  const session = await requireSession('office');
  const ability = createAbility(session.rules);
  if (!ability.can('create', 'JobOrder')) return <ForbiddenState />;
  const { vehicleId } = await searchParams;
  const prefill =
    typeof vehicleId === 'string' && UUID_PATTERN.test(vehicleId)
      ? { vehicleId }
      : undefined;
  return (
    <section className="min-w-0 space-y-6">
      <header className="space-y-2">
        <JobOrderFormBreadcrumb />
        <h1 className="text-2xl font-semibold tracking-tight">New job order</h1>
        <p className="text-muted-foreground">
          Saved as a draft. Submit it for approval from the job order.
        </p>
      </header>
      <JobOrderForm prefill={prefill} csrfToken={session.csrfToken} />
    </section>
  );
}
