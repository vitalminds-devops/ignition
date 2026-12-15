'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { DataTable } from '@/components/data-table';
import { DataTablePagination } from '@/components/data-table-pagination';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { complianceTypeLabels } from '@/features/compliance/api';
import { ComplianceStateBadge } from '@/features/compliance/compliance-badge';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import { cn } from '@/lib/utils';

const PATH = '/expiring';
const PAGE_SIZES = [10, 20, 50, 100] as const;
const FOCUS_RING =
  'rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const TABS = [
  { value: 'ALL', label: 'All' },
  { value: 'REGISTRATION', label: 'Registration' },
  { value: 'INSURANCE', label: 'Insurance' },
  { value: 'DRIVER_LICENSE', label: 'Licenses' },
] as const;
const KIND_LABELS: Record<Reminder['kind'], string> = {
  ...complianceTypeLabels,
  DRIVER_LICENSE: 'License',
};

export interface Reminder {
  kind: 'REGISTRATION' | 'INSURANCE' | 'DRIVER_LICENSE';
  status: 'EXPIRING_SOON' | 'EXPIRED';
  dueDate: string;
  daysLeft: number;
  vehicle: {
    id: string;
    plateNumber: string;
    brand: string;
    model: string;
  } | null;
  driver: { id: string; name: string } | null;
  recordId: string;
}

/** The URL's search params, kept to what `GET /reminders` accepts here. */
export function expiringQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  const kind = TABS.find(
    ({ value }) => value !== 'ALL' && value === input.get('kind'),
  );
  if (kind) query.set('kind', kind.value);
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = PAGE_SIZES.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  return query;
}

const columns: ColumnDef<Reminder>[] = [
  {
    id: 'record',
    header: 'Plate or driver',
    cell: ({ row: { original } }) =>
      original.vehicle ? (
        <Link
          href={`/vehicles/${original.vehicle.id}?tab=compliance`}
          className={FOCUS_RING}
        >
          <PlateChip>{original.vehicle.plateNumber}</PlateChip>
        </Link>
      ) : (
        <Link
          href={`/drivers/${original.recordId}`}
          className={cn(FOCUS_RING, 'font-medium hover:underline')}
        >
          {original.driver?.name}
        </Link>
      ),
  },
  {
    id: 'vehicle',
    header: 'Vehicle',
    cell: ({ row: { original } }) =>
      original.vehicle
        ? original.vehicle.brand + ' ' + original.vehicle.model
        : '—',
  },
  {
    id: 'kind',
    header: 'Type',
    cell: ({ row }) => KIND_LABELS[row.original.kind],
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row: { original } }) => (
      <ComplianceStateBadge
        state={{
          status: original.status,
          endDate: original.dueDate,
          daysLeft: original.daysLeft,
        }}
      />
    ),
  },
  {
    id: 'due',
    header: 'Due',
    cell: ({ row }) => formatManilaDate(row.original.dueDate),
  },
];

const EXPIRING_TUTORIAL = [
  {
    target: 'expiring-type',
    title: 'Choose what to check',
    body: 'Show registration, insurance, or driver licenses, or everything at once.',
  },
  {
    target: 'expiring-list',
    title: 'Open the most urgent item',
    body: 'The list puts expired items first. Open a vehicle or driver to renew its record.',
  },
];

/** `/expiring`: registration, insurance, and licenses that are expiring soon or expired (US-13). */
export function ExpiringPage() {
  useTutorial({
    id: 'page:expiring',
    label: 'This page',
    steps: EXPIRING_TUTORIAL,
  });
  const params = expiringQuery(useSearchParams());
  const router = useRouter();
  const query = params.toString();
  const reminders = useQuery({
    queryKey: ['reminders', 'list', query],
    queryFn: ({ signal }) =>
      getBrowserApi().list<Reminder>(
        query ? '/reminders?' + query : '/reminders',
        { signal },
      ),
    retry: false,
  });

  function change(key: string, value: string): void {
    if (key !== 'page') params.delete('page');
    if (value) params.set(key, value);
    else params.delete(key);
    const next = expiringQuery(params).toString();
    router.replace(next ? PATH + '?' + next : PATH, { scroll: false });
  }

  if (reminders.error instanceof ApiError && reminders.error.status === 403)
    return <ForbiddenState />;
  const tab = params.get('kind') ?? 'ALL';

  return (
    <section className="min-w-0 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Expiring</h1>
        <p className="text-muted-foreground">
          Registration, insurance, and driver licenses that are expiring soon or
          already expired, most urgent first.
        </p>
      </header>
      <Tabs
        value={tab}
        onValueChange={(value) => change('kind', value === 'ALL' ? '' : value)}
      >
        <TabsList aria-label="Reminder type" data-tour="expiring-type">
          {TABS.map(({ value, label }) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent
          value={tab}
          className="space-y-6"
          data-tour="expiring-list"
        >
          {reminders.isError ? (
            <ErrorState
              retry={() => void reminders.refetch()}
              requestId={
                reminders.error instanceof ApiError
                  ? reminders.error.requestId
                  : undefined
              }
            />
          ) : reminders.data && !reminders.data.data.length ? (
            <EmptyState title="Nothing is expiring soon." />
          ) : (
            <DataTable
              caption="Expiring and expired items"
              columns={columns}
              rows={reminders.data?.data ?? []}
              rowId={(row) => row.kind + row.recordId}
              isLoading={reminders.isPending}
            />
          )}
          {reminders.data && (
            <DataTablePagination
              label="Reminder pages"
              page={reminders.data.meta}
              pageSizes={PAGE_SIZES}
              onPageChange={(page) => change('page', String(page))}
              onPageSizeChange={(size) => change('pageSize', String(size))}
            />
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
