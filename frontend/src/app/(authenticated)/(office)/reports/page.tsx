import { ForbiddenState } from '@/components/page-states';
import { requireSession } from '@/features/auth/server-session';
import { allowedReports } from '@/features/reports/report-types';
import { Reports } from '@/features/reports/reports';

export default async function ReportsPage() {
  const session = await requireSession('office');
  const reportTypes = allowedReports(session.rules);
  if (!reportTypes.length) return <ForbiddenState />;
  return <Reports reportTypes={reportTypes} />;
}
