'use client';

import type { ColumnDef } from '@/components/data-table';
import {
  ArrowUpRight,
  CarFront,
  Ellipsis,
  UserMinus,
  UserX,
} from 'lucide-react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { PlateChip } from '@/components/plate-chip';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatManilaDate } from '@/lib/formatters';
import { driverKeys, getDriver } from '@/features/drivers/api';
import { AssignDialog } from './assign-dialog';
import { DriverStatusDialog } from '@/features/drivers/driver-actions';
import type { Assignment } from './api';
import { ReleaseDialog } from './release-dialog';

const LINK_CLASS =
  'rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function When({ at, by }: { at: string; by: { name: string } | null }) {
  return (
    <span className="grid">
      <span>{formatManilaDate(at)}</span>
      {by && (
        <span className="text-[13px] text-muted-foreground">by {by.name}</span>
      )}
    </span>
  );
}

const driverColumn: ColumnDef<Assignment> = {
  id: 'driver',
  header: 'Driver',
  cell: ({ row: { original } }) => (
    <Link
      href={'/drivers/' + original.driver.id}
      className={LINK_CLASS + ' font-medium hover:underline'}
    >
      {original.driver.name}
    </Link>
  ),
};

const vehicleColumn: ColumnDef<Assignment> = {
  id: 'vehicle',
  header: 'Vehicle',
  cell: ({ row: { original } }) => (
    <Link href={'/vehicles/' + original.vehicle.id} className={LINK_CLASS}>
      <PlateChip>{original.vehicle.plateNumber}</PlateChip>
    </Link>
  ),
};

const periodColumns: ColumnDef<Assignment>[] = [
  {
    id: 'started',
    header: 'Started',
    cell: ({ row: { original } }) => (
      <When at={original.startedAt} by={original.startedBy} />
    ),
  },
  {
    id: 'ended',
    header: 'Ended',
    cell: ({ row: { original } }) =>
      original.endedAt ? (
        <When at={original.endedAt} by={original.endedBy} />
      ) : (
        <StatusBadge tone="progress" icon="waiting">
          Current
        </StatusBadge>
      ),
  },
  {
    id: 'reason',
    header: 'Reason',
    cell: ({ row }) =>
      row.original.endReason ?? (
        <span className="text-muted-foreground">—</span>
      ),
  },
];

/**
 * The history columns. A list for one driver leaves out the driver column,
 * and one for a vehicle leaves out the vehicle column.
 */
export function assignmentColumns({
  csrfToken,
  canRelease,
  canAssign,
  canDeactivateDriver,
  omit,
}: {
  csrfToken: string;
  canRelease: boolean;
  canAssign?: boolean;
  canDeactivateDriver?: boolean;
  omit?: 'driver' | 'vehicle';
}): ColumnDef<Assignment>[] {
  return [
    ...(omit === 'driver' ? [] : [driverColumn]),
    ...(omit === 'vehicle' ? [] : [vehicleColumn]),
    ...periodColumns,
    {
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      meta: { className: 'w-14 px-2 text-right' },
      cell: ({ row }) => (
        <AssignmentRowActions
          assignment={row.original}
          csrfToken={csrfToken}
          canRelease={canRelease}
          canAssign={canAssign ?? false}
          canDeactivateDriver={canDeactivateDriver ?? false}
        />
      ),
    },
  ];
}

function AssignmentRowActions({
  assignment,
  csrfToken,
  canRelease,
  canAssign,
  canDeactivateDriver,
}: {
  assignment: Assignment;
  csrfToken: string;
  canRelease: boolean;
  canAssign: boolean;
  canDeactivateDriver: boolean;
}) {
  const [isReleasing, setIsReleasing] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const isReleasable = !assignment.endedAt && canRelease;
  const canManageDriver = !assignment.endedAt;
  const driver = useQuery({
    queryKey: driverKeys.detail(assignment.driver.id),
    queryFn: ({ signal }) => getDriver(assignment.driver.id, signal),
    enabled: isDeactivating,
    retry: false,
  });
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${assignment.driver.name} on ${assignment.vehicle.plateNumber}`}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {canAssign && canManageDriver && (
            <DropdownMenuItem onSelect={() => setIsAssigning(true)}>
              <CarFront aria-hidden /> Transfer vehicle
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link href={'/drivers/' + assignment.driver.id}>
              <ArrowUpRight aria-hidden /> View driver
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={'/vehicles/' + assignment.vehicle.id}>
              <ArrowUpRight aria-hidden /> View vehicle
            </Link>
          </DropdownMenuItem>
          {((canAssign && canManageDriver) ||
            isReleasable ||
            (canDeactivateDriver && canManageDriver)) && (
            <DropdownMenuSeparator />
          )}
          {canDeactivateDriver && canManageDriver && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setIsDeactivating(true)}
            >
              <UserX aria-hidden /> Deactivate driver
            </DropdownMenuItem>
          )}
          {isReleasable && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setIsReleasing(true)}
            >
              <UserMinus aria-hidden /> Release
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {isReleasable && (
        <ReleaseDialog
          assignment={assignment}
          csrfToken={csrfToken}
          open={isReleasing}
          onOpenChange={setIsReleasing}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
      {canAssign && canManageDriver && (
        <AssignDialog
          csrfToken={csrfToken}
          driver={{ id: assignment.driver.id, label: assignment.driver.name }}
          title="Transfer driver"
          open={isAssigning}
          onOpenChange={setIsAssigning}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
      {canDeactivateDriver && canManageDriver && driver.data && (
        <DriverStatusDialog
          driver={driver.data}
          csrfToken={csrfToken}
          open={isDeactivating}
          onOpenChange={setIsDeactivating}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
    </>
  );
}
