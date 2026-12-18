'use client';

import {
  ArrowUpRight,
  Ellipsis,
  Fuel,
  Pencil,
  UserPlus,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ReasonDialog } from '@/features/compliance/reason-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AssignDialog } from '@/features/assignments/assign-dialog';
import { RecordFuelButton } from '@/features/fuel/fuel-dialogs';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import { getBrowserApi } from '@/lib/api-client';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  vehicleKeys,
  vehicleStatusLabels,
  vehicleUrl,
  vehiclesPath,
} from './api';
import type { Vehicle } from './api';
import { EditVehicleDialog } from './vehicle-form-dialog';
import { clearStatusSteps, SET_STATUS_TUTORIAL } from './vehicle-tutorials';

/** The ⋯ menu in each Vehicles row; Edit returns focus to the menu button. */
export function VehicleRowActions({
  vehicle,
  csrfToken,
  canUpdate,
  canAssign = false,
  canRecordFuel = false,
  canCreateJobOrder = false,
}: {
  vehicle: Vehicle;
  csrfToken: string;
  canUpdate: boolean;
  canAssign?: boolean;
  canRecordFuel?: boolean;
  canCreateJobOrder?: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [isRecordingFuel, setIsRecordingFuel] = useState(false);
  const [isSettingStatus, setIsSettingStatus] = useState(false);
  const [manualStatus, setManualStatus] = useState<
    'OUT_OF_SERVICE' | 'FOR_DISPOSAL' | 'DISPOSED'
  >('OUT_OF_SERVICE');
  const queryClient = useQueryClient();
  const menuButton = useRef<HTMLButtonElement>(null);
  const canUseCompanyActions =
    vehicle.ownership === 'COMPANY' && vehicle.status !== 'DISPOSED';
  const canAssignDriver =
    canAssign && canUseCompanyActions && !vehicle.currentDriver;
  const canRecordFuelForVehicle =
    canRecordFuel && vehicle.status !== 'DISPOSED';
  const canStartJobOrder = canCreateJobOrder && canUseCompanyActions;
  const canSetManualStatus = canUpdate && vehicle.ownership === 'COMPANY';

  async function saveManualStatus(json?: {
    status: 'OUT_OF_SERVICE' | 'FOR_DISPOSAL' | 'DISPOSED';
    reason: string;
  }) {
    const saved = await getBrowserApi().request<Vehicle>(
      vehicleUrl(vehicle.id) + '/manual-status',
      { method: json ? 'PUT' : 'DELETE', csrfToken, json },
    );
    queryClient.setQueryData(vehicleKeys.detail(vehicle.id), saved);
    void queryClient.invalidateQueries({ queryKey: vehicleKeys.lists });
    toast.success(json ? 'Status set' : 'Manual status cleared');
  }

  function clearManualStatus(): void {
    toast.promise(saveManualStatus(), {
      loading: 'Clearing status…',
      error: 'Could not clear the status. Try again.',
    });
  }
  const guardedClear = useGuardedAction(
    {
      id: 'action:vehicle.clear-status',
      label: 'Clear manual status',
      steps: clearStatusSteps('vehicle-row-menu'),
      // A replay from Take a tour can't tell which row to clear.
      isRepeated: true,
      isEnabled: canSetManualStatus && Boolean(vehicle.manualStatusReason),
    },
    clearManualStatus,
  );
  const isClearChosen = useRef(false);
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            size="icon-sm"
            aria-label={'Actions for ' + vehicle.plateNumber}
            data-tour="vehicle-row-menu"
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-48"
          onCloseAutoFocus={(event) => {
            // Clear is gone once the menu closes, so the tip points at the menu button.
            if (!isClearChosen.current) return;
            isClearChosen.current = false;
            event.preventDefault();
            menuButton.current?.focus();
            guardedClear({ currentTarget: menuButton.current });
          }}
        >
          {canStartJobOrder && (
            <DropdownMenuItem asChild>
              <Link href={`/job-orders/new?vehicleId=${vehicle.id}`}>
                <Wrench aria-hidden /> New job order
              </Link>
            </DropdownMenuItem>
          )}
          {canRecordFuelForVehicle && (
            <DropdownMenuItem onSelect={() => setIsRecordingFuel(true)}>
              <Fuel aria-hidden /> Record fuel
            </DropdownMenuItem>
          )}
          {canAssignDriver && (
            <DropdownMenuItem onSelect={() => setIsAssigning(true)}>
              <UserPlus aria-hidden /> Assign driver
            </DropdownMenuItem>
          )}
          {canUpdate && (
            <DropdownMenuItem onSelect={() => setIsEditing(true)}>
              <Pencil aria-hidden /> Edit
            </DropdownMenuItem>
          )}
          {canSetManualStatus && (
            <DropdownMenuItem onSelect={() => setIsSettingStatus(true)}>
              Set manual status
            </DropdownMenuItem>
          )}
          {canSetManualStatus && vehicle.manualStatusReason && (
            <DropdownMenuItem
              onSelect={() => {
                isClearChosen.current = true;
              }}
            >
              Clear manual status
            </DropdownMenuItem>
          )}
          {(canUpdate ||
            canStartJobOrder ||
            canRecordFuelForVehicle ||
            canAssignDriver) && <DropdownMenuSeparator />}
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
      {canAssignDriver && (
        <AssignDialog
          csrfToken={csrfToken}
          vehicle={{ id: vehicle.id, label: vehicle.plateNumber }}
          title="Assign driver"
          open={isAssigning}
          onOpenChange={setIsAssigning}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
      {canRecordFuelForVehicle && (
        <RecordFuelButton
          vehicle={vehicle}
          csrfToken={csrfToken}
          open={isRecordingFuel}
          onOpenChange={setIsRecordingFuel}
          trigger={undefined}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
      {canSetManualStatus && (
        <ReasonDialog
          title={'Set a manual status for ' + vehicle.plateNumber}
          description="A manual status overrides the derived one until you clear it."
          confirmLabel="Set status"
          tutorial={SET_STATUS_TUTORIAL}
          open={isSettingStatus}
          onOpenChange={setIsSettingStatus}
          onConfirm={(reason) =>
            saveManualStatus({ status: manualStatus, reason })
          }
        >
          <div className="grid gap-1.5">
            <Label htmlFor={'manual-status-' + vehicle.id}>Status</Label>
            <Select
              value={manualStatus}
              onValueChange={(value) =>
                setManualStatus(
                  value as 'OUT_OF_SERVICE' | 'FOR_DISPOSAL' | 'DISPOSED',
                )
              }
            >
              <SelectTrigger
                id={'manual-status-' + vehicle.id}
                className="w-full"
                data-tour="vehicle-manual-status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['OUT_OF_SERVICE', 'FOR_DISPOSAL', 'DISPOSED'] as const).map(
                  (status) => (
                    <SelectItem key={status} value={status}>
                      {vehicleStatusLabels[status]}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>
        </ReasonDialog>
      )}
    </>
  );
}
