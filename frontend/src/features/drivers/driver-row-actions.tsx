'use client';

import { ArrowUpRight, Ellipsis, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { driverName, driverUrl } from './api';
import type { Driver } from './api';
import { EditDriverDialog } from './driver-form-dialog';

/** The ⋯ menu in each Drivers row; Edit returns focus to the menu button. */
export function DriverRowActions({
  driver,
  csrfToken,
  canUpdate,
}: {
  driver: Driver;
  csrfToken: string;
  canUpdate: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  // An anonymized driver has nothing left to edit (NFR-08).
  const canEdit = canUpdate && !driver.anonymizedAt;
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
    </>
  );
}
