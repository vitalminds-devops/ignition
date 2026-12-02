'use client';

import { ArrowUpRight, CarFront, Ellipsis, Pencil, UserX } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AssignDialog } from '@/features/assignments/assign-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { driverName, driverUrl } from './api';
import type { Driver } from './api';
import { EditDriverDialog } from './driver-form-dialog';
import { DriverStatusDialog } from './driver-actions';

/** The ⋯ menu in each Drivers row; Edit returns focus to the menu button. */
export function DriverRowActions({
  driver,
  csrfToken,
  canUpdate,
  canAssign = false,
}: {
  driver: Driver;
  csrfToken: string;
  canUpdate: boolean;
  canAssign?: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  // An anonymized driver has nothing left to edit (NFR-08).
  const canEdit = canUpdate && !driver.anonymizedAt;
  const canManage = !driver.anonymizedAt;
  const canAssignVehicle = canAssign && canManage && driver.isActive;
  const canDeactivate = canUpdate && canManage && driver.isActive;
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            size="icon-sm"
            aria-label={'Actions for ' + driverName(driver)}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {canEdit && (
            <DropdownMenuItem onSelect={() => setIsEditing(true)}>
              <Pencil aria-hidden /> Edit
            </DropdownMenuItem>
          )}
          {canAssignVehicle && (
            <DropdownMenuItem onSelect={() => setIsAssigning(true)}>
              <CarFront aria-hidden />
              {driver.currentVehicle ? 'Transfer vehicle' : 'Assign vehicle'}
            </DropdownMenuItem>
          )}
          {(canEdit || canAssignVehicle) && canDeactivate && (
            <DropdownMenuSeparator />
          )}
          {canDeactivate && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setIsDeactivating(true)}
            >
              <UserX aria-hidden /> Deactivate
            </DropdownMenuItem>
          )}
          {(canEdit || canAssignVehicle || canDeactivate) && (
            <DropdownMenuSeparator />
          )}
          <DropdownMenuItem asChild>
            <Link href={driverUrl(driver.id)}>
              <ArrowUpRight aria-hidden /> View details
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {canEdit && (
        <EditDriverDialog
          driver={driver}
          csrfToken={csrfToken}
          open={isEditing}
          onOpenChange={setIsEditing}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
      {canAssignVehicle && (
        <AssignDialog
          csrfToken={csrfToken}
          driver={{ id: driver.id, label: driverName(driver) }}
          title={driver.currentVehicle ? 'Transfer driver' : 'Assign vehicle'}
          open={isAssigning}
          onOpenChange={setIsAssigning}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
      {canDeactivate && (
        <DriverStatusDialog
          driver={driver}
          csrfToken={csrfToken}
          open={isDeactivating}
          onOpenChange={setIsDeactivating}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
    </>
  );
}
