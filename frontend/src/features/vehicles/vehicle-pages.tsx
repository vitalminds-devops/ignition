'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { getVehicle, vehicleKeys, vehiclesPath } from './api';
import type { Vehicle } from './api';
import { VehicleProfileView } from './vehicle-profile';
import type { ProfilePermissions } from './vehicle-profile';

function useVehicle(vehicleId: string) {
  return useQuery({
    queryKey: vehicleKeys.detail(vehicleId),
    queryFn: ({ signal }) => getVehicle(vehicleId, signal),
    retry: false,
    staleTime: 30_000,
  });
}

function VehicleBreadcrumb({ plate }: { plate?: string }) {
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
      </BreadcrumbList>
    </Breadcrumb>
  );
}

/** Loading, not found, forbidden, and error states around one vehicle. */
function VehicleLoader({
  vehicleId,
  children,
}: {
  vehicleId: string;
  children: (vehicle: Vehicle) => ReactNode;
}) {
  const vehicle = useVehicle(vehicleId);
  const error = vehicle.error instanceof ApiError ? vehicle.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  return (
    <section className="grid max-w-4xl grid-cols-1 gap-6">
      <VehicleBreadcrumb plate={vehicle.data?.plateNumber} />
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

export function VehicleProfile({
  vehicleId,
  csrfToken,
  permissions,
}: {
  vehicleId: string;
  csrfToken: string;
  permissions: ProfilePermissions;
}) {
  return (
    <VehicleLoader vehicleId={vehicleId}>
      {(vehicle) => (
        <>
          <VehicleProfileView
            vehicle={vehicle}
            csrfToken={csrfToken}
            permissions={permissions}
          />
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
