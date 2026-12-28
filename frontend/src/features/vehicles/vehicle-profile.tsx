'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Ellipsis, UserPlus, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { PlateChip } from '@/components/plate-chip';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ComplianceStateBadge } from '@/features/compliance/compliance-badge';
import { ComplianceTab } from '@/features/compliance/compliance-tab';
import type { CompliancePermissions } from '@/features/compliance/compliance-tab';
import { ReasonDialog } from '@/features/compliance/reason-dialog';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import { getBrowserApi } from '@/lib/api-client';
import { formatOdometer } from '@/lib/formatters';
import {
  rangeQuery,
  vehicleKeys,
  vehiclesPath,
  vehicleStatusLabels,
  vehicleUrl,
} from './api';
import type { Vehicle } from './api';
import { HistoryList } from '@/components/history-list';
import { AssignDialog } from '@/features/assignments/assign-dialog';
import { AssignmentHistory } from '@/features/assignments/assignment-history';
import { RecordFuelButton } from '@/features/fuel/fuel-dialogs';
import { StockLedger } from '@/features/spare-parts/stock-ledger';
import { DatePicker } from '@/components/forms/date-picker';
import { VehicleCarWashesTab } from './vehicle-car-washes-tab';
import { VehicleFuelTab } from './vehicle-fuel-tab';
import { VehicleJobOrdersTab } from './vehicle-job-orders-tab';
import { VehicleTripsTab } from './vehicle-trips-tab';
import { VehicleOverviewTab } from './vehicle-overview-tab';
import { EditVehicleButton } from './vehicle-form-dialog';
import { VehicleStatusBadge } from './vehicle-status-badge';
import { clearStatusSteps, SET_STATUS_TUTORIAL } from './vehicle-tutorials';

export interface ProfilePermissions extends CompliancePermissions {
  canUpdateVehicle: boolean;
  canReadCompliance: boolean;
  canReadHistory: boolean;
  canReadAssignments: boolean;
  canAssign: boolean;
  canDeactivateDriver: boolean;
  canRecordFuel: boolean;
  canReadSummary: boolean;
  canReadFuel: boolean;
  canReadParts: boolean;
  canUpdateFuel: boolean;
  canReadJobOrders: boolean;
  canCreateJobOrder: boolean;
  canReadChecklists: boolean;
  canReadCarWashes: boolean;
}

const MANUAL_STATUSES = ['OUT_OF_SERVICE', 'FOR_DISPOSAL', 'DISPOSED'] as const;
type ManualStatus = (typeof MANUAL_STATUSES)[number];
const TAB_LABELS: Record<string, string> = {
  overview: 'Overview',
  compliance: 'Compliance',
  jobOrders: 'Job orders',
  trips: 'Trips',
  carWashes: 'Car washes',
  fuel: 'Fuel',
  assignments: 'Assignments',
  parts: 'Parts',
  history: 'History',
};

function tabsFor(vehicle: Vehicle, permissions: ProfilePermissions): string[] {
  // BR-07a: Personal vehicles have only Overview (fuel only), Fuel, and History.
  return [
    permissions.canReadSummary ? 'overview' : '',
    vehicle.ownership === 'COMPANY' && permissions.canReadCompliance
      ? 'compliance'
      : '',
    vehicle.ownership === 'COMPANY' && permissions.canReadJobOrders
      ? 'jobOrders'
      : '',
    vehicle.ownership === 'COMPANY' && permissions.canReadChecklists
      ? 'trips'
      : '',
    vehicle.ownership === 'COMPANY' && permissions.canReadCarWashes
      ? 'carWashes'
      : '',
    permissions.canReadFuel ? 'fuel' : '',
    vehicle.ownership === 'COMPANY' && permissions.canReadAssignments
      ? 'assignments'
      : '',
    vehicle.ownership === 'COMPANY' && permissions.canReadParts ? 'parts' : '',
    permissions.canReadHistory ? 'history' : '',
  ].filter(Boolean);
}

const VEHICLE_PROFILE_TUTORIAL = [
  {
    target: 'vehicle-actions',
    title: 'Act on this vehicle',
    body: 'Use the actions your role allows here, such as starting a job order, recording fuel, or assigning a driver.',
  },
  {
    target: 'vehicle-sections',
    title: 'Open a section',
    body: 'See job orders, trips, car washes, fuel, compliance, parts, and history for this vehicle.',
  },
  {
    target: 'vehicle-range',
    title: 'Change the period',
    body: 'Pick From and To dates to change the period this section covers.',
  },
];

/** `/vehicles/{id}`: the header, actions, details (`children`), and the tabs whose data exists (UI flows). */
export function VehicleProfileView({
  vehicle,
  csrfToken,
  permissions,
  children,
}: {
  vehicle: Vehicle;
  csrfToken: string;
  permissions: ProfilePermissions;
  children?: ReactNode;
}) {
  useTutorial({
    id: 'page:vehicle-profile',
    label: 'This page',
    steps: VEHICLE_PROFILE_TUTORIAL,
  });
  const router = useRouter();
  const tabs = tabsFor(vehicle, permissions);
  const params = useSearchParams();
  const requested = params.get('tab') ?? '';
  const range = rangeQuery(params).toString();
  const tab = tabs.includes(requested) ? requested : tabs[0];
  const isDisposed = vehicle.status === 'DISPOSED';
  return (
    <>
      {isDisposed && (
        <Alert>
          <AlertTitle>This vehicle is Disposed</AlertTitle>
          <AlertDescription>
            Its records stay, but no new work can start on it.
          </AlertDescription>
        </Alert>
      )}
      <ProfileHeader
        vehicle={vehicle}
        csrfToken={csrfToken}
        canUpdate={permissions.canUpdateVehicle}
        canAssign={permissions.canAssign}
        canRecordFuel={permissions.canRecordFuel}
        canCreateJobOrder={permissions.canCreateJobOrder}
      />
      {children}
      {tab && (
        <Tabs
          value={tab}
          onValueChange={(value) => {
            const next = new URLSearchParams(range);
            next.set('tab', value);
            router.replace(`${vehiclesPath}/${vehicle.id}?${next.toString()}`, {
              scroll: false,
            });
          }}
        >
          <TabsList aria-label="Vehicle sections" data-tour="vehicle-sections">
            {tabs.map((value) => (
              <TabsTrigger key={value} value={value}>
                {TAB_LABELS[value]}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="overview" className="grid gap-4">
            <RangePicker vehicleId={vehicle.id} tab="overview" range={range} />
            <VehicleOverviewTab
              vehicleId={vehicle.id}
              range={range}
              canReadFuel={permissions.canReadFuel}
            />
          </TabsContent>
          <TabsContent value="jobOrders" className="grid gap-4">
            <RangePicker vehicleId={vehicle.id} tab="jobOrders" range={range} />
            <VehicleJobOrdersTab vehicleId={vehicle.id} range={range} />
          </TabsContent>
          <TabsContent value="trips">
            <VehicleTripsTab vehicleId={vehicle.id} />
          </TabsContent>
          <TabsContent value="carWashes">
            <VehicleCarWashesTab vehicleId={vehicle.id} />
          </TabsContent>
          <TabsContent value="fuel" className="grid gap-4">
            <RangePicker vehicleId={vehicle.id} tab="fuel" range={range} />
            <VehicleFuelTab
              vehicleId={vehicle.id}
              range={range}
              csrfToken={csrfToken}
              canUpdate={permissions.canUpdateFuel}
            />
          </TabsContent>
          <TabsContent value="compliance">
            <ComplianceTab
              vehicleId={vehicle.id}
              csrfToken={csrfToken}
              isDisposed={isDisposed}
              hasTopLoad={vehicle.hasTopLoad}
              permissions={permissions}
            />
          </TabsContent>
          <TabsContent value="assignments">
            <AssignmentHistory
              filter={{ vehicleId: vehicle.id }}
              csrfToken={csrfToken}
              canRelease={permissions.canAssign}
              canAssign={permissions.canAssign}
              canDeactivateDriver={permissions.canDeactivateDriver}
            />
          </TabsContent>
          <TabsContent value="parts" className="min-w-0">
            <StockLedger vehicleId={vehicle.id} />
          </TabsContent>
          <TabsContent value="history">
            <HistoryList
              url={vehicleUrl(vehicle.id)}
              queryKey={vehicleKeys.history(vehicle.id)}
            />
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}

function ProfileHeader({
  vehicle,
  csrfToken,
  canUpdate,
  canAssign,
  canRecordFuel,
  canCreateJobOrder,
}: {
  vehicle: Vehicle;
  csrfToken: string;
  canUpdate: boolean;
  canAssign: boolean;
  canRecordFuel: boolean;
  canCreateJobOrder: boolean;
}) {
  const canStartJobOrder =
    canCreateJobOrder &&
    vehicle.ownership === 'COMPANY' &&
    vehicle.status !== 'DISPOSED';
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-2">
        <PlateChip size="lg">{vehicle.plateNumber}</PlateChip>
        <h1 className="text-2xl font-semibold tracking-tight">
          {vehicle.brand} {vehicle.model}
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground">
          <span>
            {vehicle.ownership === 'COMPANY' ? 'Company' : 'Personal'}
          </span>
          {vehicle.status && <VehicleStatusBadge status={vehicle.status} />}
          {vehicle.currentDriver && (
            <span>
              Driver:{' '}
              <Link
                href={'/drivers/' + vehicle.currentDriver.id}
                className="text-foreground hover:underline"
              >
                {vehicle.currentDriver.name}
              </Link>
            </span>
          )}
          {vehicle.latestOdometer && (
            <span className="font-mono">
              {formatOdometer(vehicle.latestOdometer)}
            </span>
          )}
        </div>
        {vehicle.manualStatusReason && (
          <p className="text-[13px] text-muted-foreground">
            {vehicle.manualStatusReason}
          </p>
        )}
        {vehicle.compliance && (
          <dl className="flex flex-wrap gap-x-6 gap-y-2">
            <div className="flex items-center gap-2">
              <dt className="text-[13px] text-muted-foreground">
                Registration
              </dt>
              <dd>
                <ComplianceStateBadge state={vehicle.compliance.registration} />
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="text-[13px] text-muted-foreground">Insurance</dt>
              <dd>
                <ComplianceStateBadge state={vehicle.compliance.insurance} />
              </dd>
            </div>
            {vehicle.compliance.topLoad.status !== 'NOT_APPLICABLE' && (
              <div className="flex items-center gap-2">
                <dt className="text-[13px] text-muted-foreground">Top load</dt>
                <dd>
                  <ComplianceStateBadge state={vehicle.compliance.topLoad} />
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>
      {(canUpdate || canAssign || canRecordFuel || canStartJobOrder) && (
        <div
          className="flex flex-wrap items-center gap-2"
          data-tour="vehicle-actions"
        >
          {canStartJobOrder && (
            <Button asChild variant="outline">
              <Link href={`/job-orders/new?vehicleId=${vehicle.id}`}>
                <Wrench aria-hidden />
                New job order
              </Link>
            </Button>
          )}
          {canRecordFuel && vehicle.status !== 'DISPOSED' && (
            <RecordFuelButton vehicle={vehicle} csrfToken={csrfToken} />
          )}
          {canAssign &&
            vehicle.ownership === 'COMPANY' &&
            !vehicle.currentDriver &&
            vehicle.status !== 'DISPOSED' && (
              <AssignDialog
                csrfToken={csrfToken}
                vehicle={{ id: vehicle.id, label: vehicle.plateNumber }}
                trigger={
                  <Button variant="outline">
                    <UserPlus aria-hidden />
                    Assign driver
                  </Button>
                }
              />
            )}
          {canUpdate && (
            <EditVehicleButton vehicle={vehicle} csrfToken={csrfToken} />
          )}
          {canUpdate && vehicle.ownership === 'COMPANY' && (
            <ManualStatusMenu vehicle={vehicle} csrfToken={csrfToken} />
          )}
        </div>
      )}
    </header>
  );
}

function ManualStatusMenu({
  vehicle,
  csrfToken,
}: {
  vehicle: Vehicle;
  csrfToken: string;
}) {
  const queryClient = useQueryClient();
  const [isSetting, setIsSetting] = useState(false);
  const [status, setStatus] = useState<ManualStatus>('OUT_OF_SERVICE');
  const isManual = Boolean(vehicle.manualStatusReason);

  async function save(json?: { status: ManualStatus; reason: string }) {
    const saved = await getBrowserApi().request<Vehicle>(
      vehicleUrl(vehicle.id) + '/manual-status',
      { method: json ? 'PUT' : 'DELETE', csrfToken, json },
    );
    queryClient.setQueryData(vehicleKeys.detail(vehicle.id), saved);
    void queryClient.invalidateQueries({ queryKey: vehicleKeys.lists });
    toast.success(json ? 'Status set' : 'Manual status cleared');
  }

  function clear(): void {
    // save() shows the success toast; this one only waits and reports failure.
    toast.promise(save(), {
      loading: 'Clearing status…',
      error: 'Could not clear the status. Try again.',
    });
  }
  const guardedClear = useGuardedAction(
    {
      id: 'action:vehicle.clear-status',
      label: 'Clear manual status',
      steps: clearStatusSteps('vehicle-status-menu'),
      isEnabled: isManual,
    },
    clear,
  );
  const menuButton = useRef<HTMLButtonElement>(null);
  const isClearChosen = useRef(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            size="icon"
            aria-label="More actions"
            data-tour="vehicle-status-menu"
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            // Clear is gone once the menu closes, so the tip points at the menu button.
            if (!isClearChosen.current) return;
            isClearChosen.current = false;
            event.preventDefault();
            menuButton.current?.focus();
            guardedClear({ currentTarget: menuButton.current });
          }}
        >
          <DropdownMenuItem onSelect={() => setIsSetting(true)}>
            Set manual status
          </DropdownMenuItem>
          {isManual && (
            <DropdownMenuItem
              onSelect={() => {
                isClearChosen.current = true;
              }}
            >
              Clear manual status
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ReasonDialog
        title={'Set a manual status for ' + vehicle.plateNumber}
        description="A manual status overrides the derived one until you clear it."
        confirmLabel="Set status"
        tutorial={SET_STATUS_TUTORIAL}
        open={isSetting}
        onOpenChange={setIsSetting}
        onConfirm={(reason) => save({ status, reason })}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="manual-status">Status</Label>
          <Select
            value={status}
            onValueChange={(value) => setStatus(value as ManualStatus)}
          >
            <SelectTrigger
              id="manual-status"
              className="w-full"
              data-tour="vehicle-manual-status"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MANUAL_STATUSES.map((value) => (
                <SelectItem key={value} value={value}>
                  {vehicleStatusLabels[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </ReasonDialog>
    </>
  );
}

/** From and To for the Overview and Fuel tabs, kept in the URL; empty means this month. */
function RangePicker({
  vehicleId,
  tab,
  range,
}: {
  vehicleId: string;
  tab: string;
  range: string;
}) {
  const router = useRouter();
  const params = new URLSearchParams(range);

  function change(key: 'from' | 'to', value: string | null): void {
    const next = new URLSearchParams(range);
    if (value) next.set(key, value);
    else next.delete(key);
    next.set('tab', tab);
    router.replace(`${vehiclesPath}/${vehicleId}?${next.toString()}`, {
      scroll: false,
    });
  }

  return (
    <div
      role="group"
      aria-label="Date range"
      data-tour="vehicle-range"
      className="flex flex-wrap items-end gap-2"
    >
      <div className="w-40">
        <DatePicker
          label="From"
          value={params.get('from')}
          max={params.get('to') ?? undefined}
          onChange={(value) => change('from', value)}
        />
      </div>
      <div className="w-40">
        <DatePicker
          label="To"
          value={params.get('to')}
          min={params.get('from') ?? undefined}
          onChange={(value) => change('to', value)}
        />
      </div>
      {(params.has('from') || params.has('to')) && (
        <Button
          variant="outline"
          onClick={() =>
            router.replace(`${vehiclesPath}/${vehicleId}?tab=${tab}`, {
              scroll: false,
            })
          }
        >
          This month
        </Button>
      )}
    </div>
  );
}
