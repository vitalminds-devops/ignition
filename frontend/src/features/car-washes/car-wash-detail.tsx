'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { JSX } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { vehicleUrl } from '@/features/vehicles/api';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import { carWashKeys, carWashesPath, getCarWash } from './api';
import type { CarWash } from './api';
import { CarWashDialog } from './car-wash-dialog';
import { CarWashPhoto } from './car-wash-photo';

const CAR_WASH_TUTORIAL = [
  {
    target: 'car-wash-edit',
    title: 'Correct the record',
    body: 'Fix the wash details or replace its photo.',
  },
  {
    target: 'car-wash-details',
    title: 'Review the wash',
    body: 'See the vehicle, driver, location, notes, and photo.',
  },
];

export function CarWashDetail({
  initial,
  csrfToken,
  canUpdate,
}: {
  initial: CarWash;
  csrfToken: string;
  canUpdate: boolean;
}): JSX.Element {
  useTutorial({
    id: 'page:car-wash-detail',
    label: 'This page',
    steps: CAR_WASH_TUTORIAL,
  });
  const id = initial.id;
  const wash = useQuery({
    queryKey: carWashKeys.detail(id),
    queryFn: ({ signal }) => getCarWash(id, signal),
    initialData: initial,
    retry: false,
  });
  if (wash.error instanceof ApiError && wash.error.status === 403)
    return <ForbiddenState />;
  if (wash.error instanceof ApiError && wash.error.status === 404)
    return <EmptyState title="Car wash not found" />;
  if (wash.isError) return <ErrorState retry={() => void wash.refetch()} />;
  const record = wash.data;
  return (
    <section className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Link
            href={carWashesPath}
            className="text-sm text-muted-foreground hover:underline"
          >
            Car washes
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">
            Car wash · {formatManilaDate(record.washDate)}
          </h1>
        </div>
        {canUpdate && <CarWashDialog csrfToken={csrfToken} wash={record} />}
      </header>
      <DetailCard data-tour="car-wash-details">
        <DetailSection title="Wash details">
          <DetailRow label="Vehicle">
            <Link href={vehicleUrl(record.vehicle.id)}>
              <PlateChip>{record.vehicle.plateNumber}</PlateChip>
            </Link>
          </DetailRow>
          <DetailRow label="Driver">{record.driver.name}</DetailRow>
          <DetailRow label="Location">{record.location}</DetailRow>
          <DetailRow label="Notes">
            {record.notes && (
              <span className="whitespace-pre-wrap">{record.notes}</span>
            )}
          </DetailRow>
          <DetailRow label="Recorded by">{record.createdBy.name}</DetailRow>
          <DetailRow label="Photo">
            <CarWashPhoto
              photo={record.photo}
              className="size-24"
              hasTutorial
            />
          </DetailRow>
        </DetailSection>
      </DetailCard>
    </section>
  );
}
