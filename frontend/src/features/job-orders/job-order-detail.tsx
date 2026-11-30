'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import { ErrorState, StatusPage } from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import {
  formatManilaDate,
  formatMoney,
  formatOdometer,
} from '@/lib/formatters';
import {
  getJobOrder,
  jobOrderKeys,
  jobOrdersPath,
  jobOrderUrl,
  SERVICE_TYPES,
} from './api';
import type { JobOrder } from './api';
import { JobOrderForm } from './job-order-form';
import { JobOrderStatusBadge } from './job-order-status-badge';

function useJobOrder(id: string) {
  return useQuery({
    queryKey: jobOrderKeys.detail(id),
    queryFn: ({ signal }) => getJobOrder(id, signal),
    retry: false,
  });
}

/** Loading, not found, and error states around a loaded job order. */
function WithJobOrder({
  id,
  children,
}: {
  id: string;
  children: (order: JobOrder) => ReactNode;
}) {
  const query = useJobOrder(id);
  if (query.isPending) return <Skeleton className="h-56 w-full rounded-xl" />;
  if (
    query.error instanceof ApiError &&
    (query.error.status === 404 || query.error.status === 400)
  )
    return (
      <StatusPage title="Job order not found">
        This job order could not be found.
      </StatusPage>
    );
  if (query.isError)
    return (
      <ErrorState
        retry={() => void query.refetch()}
        requestId={
          query.error instanceof ApiError ? query.error.requestId : undefined
        }
      />
    );
  return children(query.data);
}

function Breadcrumb({ order, current }: { order: JobOrder; current?: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      <Link href={jobOrdersPath} className="hover:underline">
        Job orders
      </Link>{' '}
      /{' '}
      {current ? (
        <>
          <Link
            href={jobOrderUrl(order.id)}
            className="font-mono hover:underline"
          >
            {order.number}
          </Link>{' '}
          / {current}
        </>
      ) : (
        <span className="font-mono">{order.number}</span>
      )}
    </p>
  );
}

/**
 * `/job-orders/{id}`: the record's details and materials. Lifecycle actions,
 * receipts, the timeline, and history join in #41.
 */
export function JobOrderDetail({ id }: { id: string }) {
  return (
    <WithJobOrder id={id}>
      {(order) => (
        <section className="min-w-0 space-y-6">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <Breadcrumb order={order} />
              <h1 className="font-mono text-2xl font-semibold tracking-tight">
                {order.number}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <JobOrderStatusBadge status={order.status} />
                <Link href={`/vehicles/${order.vehicle.id}`}>
                  <PlateChip>{order.vehicle.plateNumber}</PlateChip>
                </Link>
                <span>{SERVICE_TYPES[order.serviceType]}</span>
                <span className="font-mono">
                  {formatMoney(order.totalCost)}
                </span>
              </div>
            </div>
            {order.allowedActions.includes('update') && (
              <Button asChild variant="outline">
                <Link href={jobOrderUrl(order.id) + '/edit'}>Edit</Link>
              </Button>
            )}
          </header>
          <DetailCard>
            <DetailSection title="Request">
              <DetailRow label="Vehicle">
                {order.vehicle.plateNumber} · {order.vehicle.brand}{' '}
                {order.vehicle.model}
              </DetailRow>
              <DetailRow label="Driver">{order.driver?.name}</DetailRow>
              <DetailRow label="Mechanic">{order.mechanic?.name}</DetailRow>
              <DetailRow label="Date requested">
                {formatManilaDate(order.dateRequested)}
              </DetailRow>
              <DetailRow label="Odometer">
                {order.odometer && formatOdometer(order.odometer)}
              </DetailRow>
              <DetailRow label="Complaint">
                <span className="whitespace-pre-wrap">{order.complaint}</span>
              </DetailRow>
            </DetailSection>
            <DetailSection title="Work">
              <DetailRow label="Diagnosis">{order.diagnosis}</DetailRow>
              <DetailRow label="Work description">
                {order.workDescription}
              </DetailRow>
              <DetailRow label="Remarks">{order.remarks}</DetailRow>
            </DetailSection>
            <DetailSection title="Cost">
              <DetailRow label="Materials">
                {order.materials.length ? (
                  <ul className="space-y-1">
                    {order.materials.map((line) => (
                      <li key={line.id}>
                        {line.description} · {line.quantity} {line.unit} ·{' '}
                        <span className="font-mono">
                          {formatMoney(line.lineTotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </DetailRow>
              <DetailRow label="Materials cost">
                <span className="font-mono">
                  {formatMoney(order.materialsCost)}
                </span>
              </DetailRow>
              <DetailRow label="Other cost">
                <span className="font-mono">
                  {formatMoney(order.otherCost)}
                </span>
              </DetailRow>
              <DetailRow label="Total">
                <span className="font-mono">
                  {formatMoney(order.totalCost)}
                </span>
              </DetailRow>
            </DetailSection>
          </DetailCard>
        </section>
      )}
    </WithJobOrder>
  );
}

/** `/job-orders/{id}/edit`, open only while the record allows `update`. */
export function EditJobOrder({
  id,
  csrfToken,
}: {
  id: string;
  csrfToken: string;
}) {
  return (
    <WithJobOrder id={id}>
      {(order) =>
        order.allowedActions.includes('update') ? (
          <section className="min-w-0 space-y-6">
            <header className="space-y-2">
              <Breadcrumb order={order} current="Edit" />
              <h1 className="text-2xl font-semibold tracking-tight">
                Edit job order
              </h1>
            </header>
            <JobOrderForm order={order} csrfToken={csrfToken} />
          </section>
        ) : (
          <StatusPage title="This job order can’t be edited">
            Completed and cancelled job orders, and ones you can&apos;t change,
            are read only.
          </StatusPage>
        )
      }
    </WithJobOrder>
  );
}
