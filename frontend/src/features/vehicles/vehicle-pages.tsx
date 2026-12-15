'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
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
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
  const isCompany = vehicle.ownership === 'COMPANY';
  const ownerName = vehicle.owner
    ? [
        vehicle.owner.firstName,
        vehicle.owner.middleName,
        vehicle.owner.lastName,
      ]
        .filter(Boolean)
        .join(' ')
    : null;
  const details: {
    label: string;
    value: string | null | undefined;
    mono?: boolean;
  }[] = isCompany
    ? [
        { label: 'Company', value: vehicle.company?.name },
        { label: 'Category', value: vehicle.category?.name },
        { label: 'Partner', value: vehicle.partner?.name },
        { label: 'MV number', value: vehicle.mvNumber, mono: true },
        { label: 'OR number', value: vehicle.orNumber, mono: true },
      ]
    : [
        { label: 'Owner', value: ownerName },
        { label: 'Department', value: vehicle.owner?.department.name },
      ];
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b bg-muted/20 py-4">
        <CardTitle>
          {isCompany ? 'Company vehicle' : 'Personal vehicle'}
        </CardTitle>
        <CardDescription>
          {isCompany
            ? 'Fleet ownership and registration information.'
            : 'Owner and vehicle information.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-x-8 gap-y-6 py-5 sm:grid-cols-2 lg:grid-cols-3">
        {details.map(({ label, value, mono }) => (
          <dl key={label} className="min-w-0 space-y-1">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd
              className={'break-words font-medium' + (mono ? ' font-mono' : '')}
            >
              {value || <span className="text-muted-foreground">—</span>}
            </dd>
          </dl>
        ))}
        <dl className="space-y-1">
          <dt className="text-sm text-muted-foreground">Has top load</dt>
          <dd>
            <Badge variant={vehicle.hasTopLoad ? 'default' : 'outline'}>
              {vehicle.hasTopLoad ? 'Yes' : 'No'}
            </Badge>
          </dd>
        </dl>
      </CardContent>
    </Card>
  );
}
