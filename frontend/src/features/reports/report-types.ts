import { subject } from '@casl/ability';
import type { Session } from '@/features/auth/session';
import { createAbility } from '@/features/shell/navigation';

export const reportLabels = {
  vehicles: 'Vehicles master list',
  compliance: 'Compliance status',
  drivers: 'Drivers master list',
  assignments: 'Driver assignments',
  'fuel-entries': 'Fuel usage',
  'job-orders': 'Job orders',
  'job-orders-with-materials': 'Job orders with materials',
  'spare-parts': 'Spare parts inventory',
  'stock-ledger': 'Stock ledger',
  checklists: 'Daily checklists',
  'car-washes': 'Car washes',
  'vehicle-summary': 'Vehicle summary',
} as const;

export type ReportType = keyof typeof reportLabels;

export function allowedReports(rules: Session['rules']): ReportType[] {
  const ability = createAbility(rules);
  return (Object.keys(reportLabels) as ReportType[]).filter((type) =>
    ability.can('export', subject('Report', { type })),
  );
}
