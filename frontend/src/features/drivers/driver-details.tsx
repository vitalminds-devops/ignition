'use client';

import { useQuery } from '@tanstack/react-query';
import { CarFront, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import { HistoryList } from '@/components/history-list';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UserAvatar } from '@/components/user-avatar';
import { AssignDialog } from '@/features/assignments/assign-dialog';
import { AssignmentHistory } from '@/features/assignments/assignment-history';
import { usersPath } from '@/features/users/api';
import { AddUserDialog } from '@/features/users/user-form-dialog';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import {
  driverKeys,
  driverName,
  driversPath,
  driverUrl,
  getDriver,
  licenseTypeLabels,
} from './api';
import type { Driver } from './api';
import { DriverActions } from './driver-actions';
import type { DriverPermissions } from './driver-actions';
import { LicenseHistory } from './license-history';
import { DriverStatusText, LicenseStatusBadge } from './license-status-badge';

export interface DriverPagePermissions extends DriverPermissions {
  canReadHistory: boolean;
  canReadAssignments: boolean;
  canAssign: boolean;
  canManageUsers: boolean;
}

interface DriverPageProps {
  actorId: string;
  csrfToken: string;
  permissions: DriverPagePermissions;
}

/** `/drivers/{id}`: the driver, their license, and the change history (US-25). */
export function DriverDetails({
  driverId,
  actorId,
  csrfToken,
  permissions,
}: DriverPageProps & { driverId: string }) {
  const driver = useQuery({
    queryKey: driverKeys.detail(driverId),
    queryFn: ({ signal }) => getDriver(driverId, signal),
    retry: false,
    staleTime: 30_000,
  });
  const error = driver.error instanceof ApiError ? driver.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  return (
    <section className="grid max-w-4xl grid-cols-1 gap-6">
      <DriverBreadcrumb name={driver.data && driverName(driver.data)} />
      {driver.isPending && (
        <Skeleton aria-label="Loading driver" className="h-48" />
      )}
      {error?.status === 404 && <EmptyState title="Driver not found" />}
      {driver.isError && error?.status !== 404 && (
        <ErrorState
          isWholePage
          retry={() => void driver.refetch()}
          requestId={error?.requestId}
        />
      )}
      {driver.data && (
        <DriverView
          driver={driver.data}
          actorId={actorId}
          csrfToken={csrfToken}
          permissions={permissions}
        />
      )}
    </section>
  );
}

function DriverBreadcrumb({ name }: { name?: string }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href={driversPath}>Drivers</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        {name && <BreadcrumbSeparator />}
        {name && (
          <BreadcrumbItem>
            <BreadcrumbPage>{name}</BreadcrumbPage>
          </BreadcrumbItem>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

const DRIVER_DETAIL_TUTORIAL = [
  {
    target: 'driver-assign',
    title: 'Assign or transfer a vehicle',
    body: 'Make this driver the current driver of a company vehicle, or transfer them to another one.',
  },
  {
    target: 'driver-login',
    title: 'Create a login',
    body: 'Give the driver a username so they can file trips and car washes from their phone.',
  },
  {
    target: 'driver-sections',
    title: 'Open a section',
    body: 'See the driver and license details, past assignments, and the change history.',
  },
  {
    target: 'driver-licenses',
    title: 'Keep the license current',
    body: 'Add a renewed license when the driver renews. Older and voided licenses stay listed with their images.',
  },
];

export function DriverView({
  driver,
  actorId,
  csrfToken,
  permissions,
}: DriverPageProps & { driver: Driver }) {
  useTutorial({
    id: 'page:driver-detail',
    label: 'This page',
    steps: DRIVER_DETAIL_TUTORIAL,
  });
  const fullName = [driver.firstName, driver.middleName, driver.lastName]
    .filter(Boolean)
    .join(' ');
  return (
    <>
      {driver.anonymizedAt && (
        <Alert>
          <AlertTitle>This driver was anonymized</AlertTitle>
          <AlertDescription>
            Their personal data was removed on{' '}
            {formatManilaDate(driver.anonymizedAt)}. Their trips, fuel, and
            assignments stay.
          </AlertDescription>
        </Alert>
      )}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <UserAvatar
            firstName={driver.firstName}
            lastName={driver.lastName}
            size="lg"
            className="size-12 text-base"
          />
          <div className="grid min-w-0 gap-1">
            <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
              {driverName(driver)}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-muted-foreground">
              <DriverStatusText isActive={driver.isActive} />
              <span aria-hidden>·</span>
              <LicenseStatusBadge driver={driver} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {permissions.canAssign && driver.isActive && !driver.anonymizedAt && (
            <AssignDialog
              csrfToken={csrfToken}
              driver={{ id: driver.id, label: driverName(driver) }}
              title={
                driver.currentVehicle ? 'Transfer driver' : 'Assign vehicle'
              }
              trigger={
                <Button variant="outline" data-tour="driver-assign">
                  <CarFront aria-hidden />
                  {driver.currentVehicle ? 'Transfer' : 'Assign vehicle'}
                </Button>
              }
            />
          )}
          {permissions.canManageUsers && (
            <CreateLoginAction
              driver={driver}
              actorId={actorId}
              csrfToken={csrfToken}
            />
          )}
          <DriverActions
            driver={driver}
            csrfToken={csrfToken}
            permissions={permissions}
          />
        </div>
      </header>
      <Tabs defaultValue="details">
        <TabsList aria-label="Driver sections" data-tour="driver-sections">
          <TabsTrigger value="details">Details</TabsTrigger>
          {permissions.canReadAssignments && (
            <TabsTrigger value="assignments">Assignments</TabsTrigger>
          )}
          {permissions.canReadHistory && (
            <TabsTrigger value="history">History</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="details" className="@container/driver-details">
          <DetailCard className="grid @2xl/driver-details:grid-cols-2 @2xl/driver-details:divide-y-0">
            <DetailSection title="Person" layout="grid">
              <DetailRow label="Full name">{fullName}</DetailRow>
              {'birthdate' in driver && (
                <DetailRow label="Birthdate">
                  {driver.birthdate && formatManilaDate(driver.birthdate)}
                </DetailRow>
              )}
              {'contactNumber' in driver && (
                <DetailRow label="Contact number">
                  {driver.contactNumber && (
                    <span className="font-mono text-[13px]">
                      {driver.contactNumber}
                    </span>
                  )}
                </DetailRow>
              )}
              <DetailRow label="Partner">{driver.partner?.name}</DetailRow>
              <DetailRow label="Current vehicle">
                {driver.currentVehicle && (
                  <Link
                    href={'/vehicles/' + driver.currentVehicle.id}
                    className="inline-block rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <PlateChip>{driver.currentVehicle.plateNumber}</PlateChip>
                  </Link>
                )}
              </DetailRow>
              {/* AC-25.6: Admins and Fleet Officers, the roles that manage drivers. */}
              {(permissions.canUpdate || permissions.canManageUsers) && (
                <DetailRow label="Login">
                  <LoginStatus
                    linkedUserId={driver.linkedUserId}
                    canOpenUser={permissions.canManageUsers}
                  />
                </DetailRow>
              )}
            </DetailSection>
            <DetailSection
              title="License"
              layout="grid"
              className="@2xl/driver-details:border-s"
            >
              <DetailRow label="License number">
                <span className="font-mono text-[13px]">
                  {driver.licenseNumber}
                </span>
              </DetailRow>
              <DetailRow label="Type">
                {licenseTypeLabels[driver.licenseType]}
              </DetailRow>
              <DetailRow label="Issued on">
                {driver.licenseIssuedOn
                  ? formatManilaDate(driver.licenseIssuedOn)
                  : '—'}
              </DetailRow>
              <DetailRow label="Expires on">
                {formatManilaDate(driver.licenseExpiresOn)}
              </DetailRow>
            </DetailSection>
            {/* Entries carry the images, so the same roles see them (AC-25.4). */}
            {('licenseFront' in driver || 'licenseBack' in driver) && (
              <div className="px-5 py-5 sm:p-6 @2xl/driver-details:col-span-full @2xl/driver-details:border-t">
                <LicenseHistory
                  driver={driver}
                  csrfToken={csrfToken}
                  canUpdate={permissions.canUpdate}
                />
              </div>
            )}
          </DetailCard>
        </TabsContent>
        {permissions.canReadAssignments && (
          <TabsContent value="assignments">
            <AssignmentHistory
              filter={{ driverId: driver.id }}
              csrfToken={csrfToken}
              canRelease={permissions.canAssign}
              canAssign={permissions.canAssign}
              canDeactivateDriver={permissions.canUpdate}
            />
          </TabsContent>
        )}
        {permissions.canReadHistory && (
          <TabsContent value="history">
            <HistoryList
              url={driverUrl(driver.id)}
              queryKey={driverKeys.history(driver.id)}
            />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

/** AC-25.6: everyone who reads the driver sees the status; only Admins can open the user. */
function LoginStatus({
  linkedUserId,
  canOpenUser,
}: {
  linkedUserId: string | null;
  canOpenUser: boolean;
}) {
  if (!linkedUserId) return <>No login</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3">
      Has login
      {canOpenUser && (
        <Link
          href={usersPath + '/' + linkedUserId}
          className="font-medium underline underline-offset-4"
        >
          Open user
        </Link>
      )}
    </span>
  );
}

/**
 * Admin-only Create login (AC-25.6). The Dialog stays mounted while open:
 * the save gives the driver a login, which would otherwise unmount it before
 * the one-time password shows.
 */
function CreateLoginAction({
  driver,
  actorId,
  csrfToken,
}: {
  driver: Driver;
  actorId: string;
  csrfToken: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const canCreate =
    !driver.linkedUserId && driver.isActive && !driver.anonymizedAt;
  if (!canCreate && !isOpen) return null;
  return (
    <AddUserDialog
      actorId={actorId}
      csrfToken={csrfToken}
      driver={driver}
      onOpenChange={setIsOpen}
      trigger={
        <Button variant="outline" data-tour="driver-login">
          <KeyRound aria-hidden /> Create login
        </Button>
      }
    />
  );
}
