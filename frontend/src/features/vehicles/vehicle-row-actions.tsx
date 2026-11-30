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
import { vehiclesPath } from './api';
import type { Vehicle } from './api';
import { EditVehicleDialog } from './vehicle-form-dialog';

/** The ⋯ menu in each Vehicles row; Edit returns focus to the menu button. */
export function VehicleRowActions({
  vehicle,
  csrfToken,
  canUpdate,
}: {
  vehicle: Vehicle;
  csrfToken: string;
  canUpdate: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            size="icon-sm"
            aria-label={'Actions for ' + vehicle.plateNumber}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {canUpdate && (
            <DropdownMenuItem onSelect={() => setIsEditing(true)}>
              <Pencil aria-hidden /> Edit
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link href={vehiclesPath + '/' + vehicle.id}>
              <ArrowUpRight aria-hidden /> View profile
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {canUpdate && (
        <EditVehicleDialog
          vehicle={vehicle}
          csrfToken={csrfToken}
          open={isEditing}
          onOpenChange={setIsEditing}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
    </>
  );
}
