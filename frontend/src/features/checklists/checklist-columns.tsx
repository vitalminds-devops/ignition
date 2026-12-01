'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { PlateChip } from '@/components/plate-chip';
import { StatusBadge } from '@/components/status-badge';
import type { TripSummary } from '@/features/trips/api';
import { formatManilaDateTime, formatOdometer } from '@/lib/formatters';
import { checklistUrl } from './api';

const LINK_CLASS =
  'rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Open, Overdue, or Completed, then the Issues flag (AC-29.1). */
export function ChecklistBadges({
  checklist,
}: {
  checklist: Pick<TripSummary, 'status' | 'isOverdue' | 'hasIssues'>;
}) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {checklist.status === 'COMPLETED' ? (
        <StatusBadge tone="done">Completed</StatusBadge>
      ) : checklist.isOverdue ? (
        <StatusBadge tone="warning">Overdue</StatusBadge>
      ) : (
        <StatusBadge tone="progress" icon="waiting">
          Open
        </StatusBadge>
      )}
      {checklist.hasIssues && <StatusBadge tone="danger">Issues</StatusBadge>}
    </span>
  );
}

/** The checklist columns; a vehicle's Trips tab leaves out the vehicle. */
export function checklistColumns({
  withVehicle = true,
  canSort = false,
}: {
  withVehicle?: boolean;
  canSort?: boolean;
} = {}): ColumnDef<TripSummary>[] {
  return [
    {
      accessorKey: 'startedAt',
      enableSorting: canSort,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Started" />
      ),
      cell: ({ row: { original } }) => (
        <Link
          href={checklistUrl(original.id)}
          className={LINK_CLASS + ' font-medium hover:underline'}
        >
          {formatManilaDateTime(original.startedAt)}
        </Link>
      ),
    },
    ...(withVehicle
      ? [
          {
            id: 'vehicle',
            header: 'Vehicle',
            cell: ({ row: { original } }) => (
              <Link
                href={'/vehicles/' + original.vehicle.id}
                className={LINK_CLASS}
              >
                <PlateChip>{original.vehicle.plateNumber}</PlateChip>
              </Link>
            ),
          } satisfies ColumnDef<TripSummary>,
        ]
      : []),
    {
      id: 'driver',
      header: 'Driver',
      cell: ({ row: { original } }) => original.driver.name,
    },
    {
      id: 'route',
      header: 'Route',
      cell: ({ row: { original } }) =>
        `${original.origin.name} to ${original.destination.name}`,
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row: { original } }) => <ChecklistBadges checklist={original} />,
    },
    {
      id: 'distance',
      header: () => <span className="block text-right">Distance</span>,
      cell: ({ row: { original } }) => (
        <span className="block text-right font-mono">
          {original.distance ? formatOdometer(original.distance) : '—'}
        </span>
      ),
    },
  ];
}
