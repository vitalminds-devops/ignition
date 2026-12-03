import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { Dashboard } from '@/features/dashboard/dashboard';
import { createAbility } from '@/features/shell/navigation';

export default async function DashboardPage() {
  const { rules } = await requireSession('office');
  const ability = createAbility(rules);
  if (!ability.can('read', 'Dashboard')) return <ForbiddenState />;
  return (
    <Dashboard
      canApprove={ability.can('approve', 'JobOrder')}
      sections={{
        fleet: ability.can('read', 'Vehicle'),
        compliance: ability.can('read', 'CompliancePeriod'),
        jobOrders: ability.can('read', 'JobOrder'),
        checklists: ability.can('read', 'Checklist'),
        fuel: ability.can('read', 'FuelEntry'),
        lowStockParts: ability.can('read', 'SparePart'),
        recentActivity: ability.can('read', 'History'),
      }}
    />
  );
}
