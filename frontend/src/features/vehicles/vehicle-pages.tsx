'use client';

import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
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
import { ApiError } from '@/lib/api-client';
import { getVehicle, vehicleKeys, vehiclesPath } from './api';
import type { Vehicle } from './api';
import { VehicleForm } from './vehicle-form';
import { VehicleStatusBadge } from './vehicle-status-badge';

function useVehicle(vehicleId: string) {
  return useQuery({
    queryKey: vehicleKeys.detail(vehicleId),
    queryFn: ({ signal }) => getVehicle(vehicleId, signal),
    retry: false,
    staleTime: 30_000,
  });
}

function VehicleBreadcrumb({ plate, page }: { plate?: string; page?: string }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href={vehiclesPath}>Vehicles</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        {plate && <BreadcrumbSeparator />}
        {plate && (
          <BreadcrumbItem>
            <BreadcrumbPage className="font-mono">{plate}</BreadcrumbPage>
          </BreadcrumbItem>
        )}
        {page && <BreadcrumbSeparator />}
        {page && (
          <BreadcrumbItem>
            <BreadcrumbPage>{page}</BreadcrumbPage>
          </BreadcrumbItem>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

/** Loading, not found, forbidden, and error states around one vehicle. */
function VehicleLoader({
  vehicleId,
  page,
  children,
}: {
  vehicleId: string;
  page?: string;
  children: (vehicle: Vehicle) => ReactNode;
}) {
  const vehicle = useVehicle(vehicleId);
  const error = vehicle.error instanceof ApiError ? vehicle.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  return (
    <section className="grid max-w-4xl gap-6">
      <VehicleBreadcrumb plate={vehicle.data?.plateNumber} page={page} />
      {vehicle.isPending && (
        <Skeleton aria-label="Loading vehicle" className="h-48" />
      )}
      {error?.status === 404 && <EmptyState title="Vehicle not found" />}
      {vehicle.isError && error?.status !== 404 && (
        <ErrorState
          retry={() => void vehicle.refetch()}
          requestId={error?.requestId}
        />
      )}
      {vehicle.data && children(vehicle.data)}
    </section>
  );
}

// shortcut: a header and details only; T-1.8 turns this into the full profile with tabs.
export function VehicleProfile({
  vehicleId,
  canUpdate,
}: {
  vehicleId: string;
  canUpdate: boolean;
}) {
  return (
    <VehicleLoader vehicleId={vehicleId}>
      {(vehicle) => (
        <>
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <PlateChip size="lg">{vehicle.plateNumber}</PlateChip>
              <h1 className="text-2xl font-semibold tracking-tight">
                {vehicle.brand} {vehicle.model}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                <span>
                  {vehicle.ownership === 'COMPANY' ? 'Company' : 'Personal'}
                </span>
                {vehicle.status && (
                  <VehicleStatusBadge status={vehicle.status} />
                )}
              </div>
              {vehicle.manualStatusReason && (
                <p className="text-[13px] text-muted-foreground">
                  {vehicle.manualStatusReason}
                </p>
              )}
            </div>
            {canUpdate && (
              <Button asChild>
                <Link href={vehiclesPath + '/' + vehicle.id + '/edit'}>
                  <Pencil aria-hidden />
                  Edit vehicle
                </Link>
              </Button>
            )}
          </header>
          <VehicleDetails vehicle={vehicle} />
        </>
      )}
    </VehicleLoader>
  );
}

function VehicleDetails({ vehicle }: { vehicle: Vehicle }) {
  return (
    <DetailCard>
      {vehicle.ownership === 'COMPANY' ? (
        <DetailSection title="Company vehicle">
          <DetailRow label="Company">{vehicle.company?.name}</DetailRow>
          <DetailRow label="Category">{vehicle.category?.name}</DetailRow>
          <DetailRow label="Partner">{vehicle.partner?.name}</DetailRow>
          <DetailRow label="MV number">{vehicle.mvNumber}</DetailRow>
          <DetailRow label="OR number">{vehicle.orNumber}</DetailRow>
          <DetailRow label="Has top load">
            {vehicle.hasTopLoad ? 'Yes' : 'No'}
          </DetailRow>
        </DetailSection>
      ) : (
        <DetailSection title="Owner">
          <DetailRow label="Name">
            {vehicle.owner &&
              [
                vehicle.owner.firstName,
                vehicle.owner.middleName,
                vehicle.owner.lastName,
              ]
                .filter(Boolean)
                .join(' ')}
          </DetailRow>
          <DetailRow label="Department">
            {vehicle.owner?.department.name}
          </DetailRow>
          <DetailRow label="Has top load">
            {vehicle.hasTopLoad ? 'Yes' : 'No'}
          </DetailRow>
        </DetailSection>
      )}
    </DetailCard>
  );
}

export function NewVehiclePage({ csrfToken }: { csrfToken: string }) {
  return (
    <section className="grid max-w-4xl gap-6">
      <VehicleBreadcrumb page="New vehicle" />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">New vehicle</h1>
        <p className="text-muted-foreground">
          Register a Company vehicle or a staff-owned Personal vehicle.
        </p>
      </header>
      <VehicleForm csrfToken={csrfToken} />
    </section>
  );
}

export function EditVehiclePage({
  vehicleId,
  csrfToken,
}: {
  vehicleId: string;
  csrfToken: string;
}) {
  return (
    <VehicleLoader vehicleId={vehicleId} page="Edit">
      {(vehicle) => (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">
            Edit {vehicle.plateNumber}
          </h1>
          <VehicleForm vehicle={vehicle} csrfToken={csrfToken} />
        </>
      )}
    </VehicleLoader>
  );
}
