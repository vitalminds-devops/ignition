'use client';

import { useQuery } from '@tanstack/react-query';
import { Pencil, ReceiptText } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { DetailCard, DetailRow, DetailSection } from '@/components/detail-list';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { StatusBadge } from '@/components/status-badge';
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
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import {
  formatLiters,
  formatManilaDate,
  formatMoney,
  formatOdometer,
} from '@/lib/formatters';
import { consumerLabel, fuelKeys, fuelPath, getFuelEntry } from './api';
import type { FuelEntry } from './api';
import { AddInvoiceDialog, EditFuelDialog } from './fuel-dialogs';

const mono = 'font-mono';
const FUEL_ENTRY_TUTORIAL = [
  {
    target: 'fuel-entry-actions',
    title: 'Correct this entry',
    body: 'Edit the purchase, or add the sales invoice once it arrives.',
  },
  {
    target: 'fuel-entry-details',
    title: 'Review the purchase',
    body: 'See what was bought, how it was paid, and which department it is charged to.',
  },
];

/** `/fuel/{id}`: one fuel purchase; Edit opens the §4.9 Dialog. */
export function FuelDetails({
  fuelEntryId,
  csrfToken,
  canUpdate,
}: {
  fuelEntryId: string;
  csrfToken: string;
  canUpdate: boolean;
}) {
  useTutorial({
    id: 'page:fuel-entry',
    label: 'This page',
    steps: FUEL_ENTRY_TUTORIAL,
  });
  const entry = useQuery({
    queryKey: fuelKeys.detail(fuelEntryId),
    queryFn: ({ signal }) => getFuelEntry(fuelEntryId, signal),
    retry: false,
  });
  const error = entry.error instanceof ApiError ? entry.error : undefined;
  if (error?.status === 403) return <ForbiddenState />;
  return (
    <section className="grid max-w-4xl grid-cols-1 gap-6">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={fuelPath}>Fuel</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          {entry.data && <BreadcrumbSeparator />}
          {entry.data && (
            <BreadcrumbItem>
              <BreadcrumbPage>
                {consumerLabel(entry.data)},{' '}
                {formatManilaDate(entry.data.purchaseDate)}
              </BreadcrumbPage>
            </BreadcrumbItem>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      {entry.isPending && (
        <Skeleton aria-label="Loading fuel entry" className="h-48" />
      )}
      {error?.status === 404 && <EmptyState title="Fuel entry not found" />}
      {entry.isError && error?.status !== 404 && (
        <ErrorState
          retry={() => void entry.refetch()}
          requestId={error?.requestId}
        />
      )}
      {entry.data && (
        <FuelView
          entry={entry.data}
          csrfToken={csrfToken}
          canUpdate={canUpdate}
        />
      )}
    </section>
  );
}

function FuelView({
  entry,
  csrfToken,
  canUpdate,
}: {
  entry: FuelEntry;
  csrfToken: string;
  canUpdate: boolean;
}) {
  const [dialog, setDialog] = useState<'edit' | 'invoice' | null>(null);
  const control = (name: 'edit' | 'invoice') => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => setDialog(open ? name : null),
  });
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {formatMoney(entry.actualAmount)} · {formatLiters(entry.liters)}
          </h1>
          <p className="text-muted-foreground">
            {consumerLabel(entry)}, {formatManilaDate(entry.purchaseDate)} ·{' '}
            {formatMoney(entry.pricePerLiter)} per liter
          </p>
        </div>
        {canUpdate && (
          <div className="flex flex-wrap gap-2" data-tour="fuel-entry-actions">
            {!entry.salesInvoice && (
              <AddInvoiceDialog
                entry={entry}
                csrfToken={csrfToken}
                {...control('invoice')}
                trigger={
                  <Button variant="outline">
                    <ReceiptText aria-hidden /> Add invoice
                  </Button>
                }
              />
            )}
            <EditFuelDialog
              entry={entry}
              csrfToken={csrfToken}
              {...control('edit')}
              trigger={
                <Button>
                  <Pencil aria-hidden /> Edit
                </Button>
              }
            />
          </div>
        )}
      </header>
      <DetailCard data-tour="fuel-entry-details">
        <DetailSection title="Purchase">
          <DetailRow label="Purchase date">
            {formatManilaDate(entry.purchaseDate)}
          </DetailRow>
          <DetailRow label="Charged to">
            {entry.vehicle ? (
              <Link
                href={'/vehicles/' + entry.vehicle.id}
                className="inline-block rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <PlateChip>{entry.vehicle.plateNumber}</PlateChip>
              </Link>
            ) : (
              entry.container?.name
            )}
          </DetailRow>
          {entry.odometer && (
            <DetailRow label="Odometer">
              <span className={mono}>{formatOdometer(entry.odometer)}</span>
            </DetailRow>
          )}
          <DetailRow label="Driver">{entry.driver?.name}</DetailRow>
        </DetailSection>
        <DetailSection title="Payment">
          <DetailRow label="PO number">
            <span className={mono}>{entry.poNumber}</span>
          </DetailRow>
          <DetailRow label="PO amount">
            <span className={mono}>{formatMoney(entry.poAmount)}</span>
          </DetailRow>
          <DetailRow label="Actual amount">
            <span className={mono}>{formatMoney(entry.actualAmount)}</span>
          </DetailRow>
          <DetailRow label="Liters">
            <span className={mono}>{formatLiters(entry.liters)}</span>
          </DetailRow>
          <DetailRow label="Price per liter">
            <span className={mono}>{formatMoney(entry.pricePerLiter)}</span>
          </DetailRow>
          <DetailRow label="Sales invoice">
            {entry.salesInvoice ? (
              <span className={mono}>{entry.salesInvoice}</span>
            ) : (
              <StatusBadge tone="warning">Missing</StatusBadge>
            )}
          </DetailRow>
          <DetailRow label="Fuel station">{entry.fuelStation.name}</DetailRow>
        </DetailSection>
        <DetailSection title="Charge to">
          <DetailRow label="Department">{entry.department.name}</DetailRow>
          <DetailRow label="Site area">{entry.siteArea.name}</DetailRow>
          <DetailRow label="Note">{entry.note}</DetailRow>
        </DetailSection>
      </DetailCard>
    </>
  );
}
