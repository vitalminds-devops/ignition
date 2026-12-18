'use client';

import type { ColumnDef } from '@/components/data-table';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  ClipboardPlus,
  Ellipsis,
  Pencil,
  Route,
} from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { PlateChip } from '@/components/plate-chip';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EndTripForm } from '@/features/trips/end-trip-form';
import { getTrip, tripKeys } from '@/features/trips/api';
import type { TripSummary } from '@/features/trips/api';
import { formatManilaDateTime, formatOdometer } from '@/lib/formatters';
import { checklistUrl } from './api';
import { TripForm } from '@/features/trips/trip-form';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import {
  COMPLETE_CHECKLIST_TUTORIAL,
  EDIT_CHECKLIST_TUTORIAL,
} from './checklist-tutorials';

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
  actions,
}: {
  withVehicle?: boolean;
  canSort?: boolean;
  actions?: { csrfToken: string; canCreateJobOrder: boolean };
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
    ...(actions
      ? [
          {
            id: 'actions',
            header: () => <span className="sr-only">Actions</span>,
            meta: { className: 'w-14 px-2 text-right' },
            cell: ({ row: { original } }) => (
              <ChecklistRowActions
                trip={original}
                csrfToken={actions.csrfToken}
                canCreateJobOrder={actions.canCreateJobOrder}
              />
            ),
          } satisfies ColumnDef<TripSummary>,
        ]
      : []),
  ];
}

function ChecklistRowActions({
  trip,
  csrfToken,
  canCreateJobOrder,
}: {
  trip: TripSummary;
  csrfToken: string;
  canCreateJobOrder: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<'edit' | 'complete' | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const tutorial =
    dialog === 'edit' ? EDIT_CHECKLIST_TUTORIAL : COMPLETE_CHECKLIST_TUTORIAL;
  const detail = useQuery({
    queryKey: tripKeys.detail(trip.id),
    queryFn: ({ signal }) => getTrip(trip.id, signal),
    enabled: menuOpen,
    retry: false,
  });
  const record = detail.data;
  const canUpdate =
    record?.status === 'OPEN' && record.allowedActions.includes('update');
  return (
    <>
      <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={opener}
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${trip.driver.name} on ${trip.vehicle.plateNumber}`}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {canCreateJobOrder && trip.hasIssues && (
            <DropdownMenuItem asChild>
              <Link href={'/job-orders/new?fromChecklist=' + trip.id}>
                <ClipboardPlus aria-hidden /> Create job order
              </Link>
            </DropdownMenuItem>
          )}
          {!record ? (
            <DropdownMenuItem disabled>
              {detail.isError ? 'Could not load actions' : 'Loading actions…'}
            </DropdownMenuItem>
          ) : (
            <>
              {canUpdate && (
                <DropdownMenuItem onSelect={() => setDialog('complete')}>
                  <Route aria-hidden /> Complete for the driver
                </DropdownMenuItem>
              )}
              {canUpdate && (
                <DropdownMenuItem onSelect={() => setDialog('edit')}>
                  <Pencil aria-hidden /> Edit
                </DropdownMenuItem>
              )}
            </>
          )}
          {(canCreateJobOrder && trip.hasIssues) || canUpdate ? (
            <DropdownMenuSeparator />
          ) : null}
          <DropdownMenuItem asChild>
            <Link href={checklistUrl(trip.id)}>
              <ArrowUpRight aria-hidden /> View details
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog && record && (
        <Dialog open onOpenChange={(open) => !open && setDialog(null)}>
          <DialogContent
            size="md"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
            onPointerDownOutside={(event) => event.preventDefault()}
          >
            <Tutorial {...tutorial} />
            <DialogHeader>
              <DialogTitle>
                {dialog === 'edit'
                  ? 'Edit trip checklist'
                  : 'Complete for the driver'}
              </DialogTitle>
              {dialog === 'complete' && (
                <DialogDescription>
                  Record the odometer out with a photo of the odometer.
                </DialogDescription>
              )}
              <TutorialReplayLink
                id={tutorial.id}
                className="-ml-3 self-start"
              />
            </DialogHeader>
            {dialog === 'edit' ? (
              <TripForm
                csrfToken={csrfToken}
                trip={record}
                onDone={() => setDialog(null)}
                onCancel={() => setDialog(null)}
              />
            ) : (
              <EndTripForm
                csrfToken={csrfToken}
                trip={record}
                onDone={() => setDialog(null)}
                onCancel={() => setDialog(null)}
              />
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
