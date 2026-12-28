'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@/components/data-table';
import { Ellipsis } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { RecordListHeading } from '@/components/record-list-heading';
import { DataTable } from '@/components/data-table';
import { DataTablePagination } from '@/components/data-table-pagination';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { PlateChip } from '@/components/plate-chip';
import { ListSearch } from '@/components/list-search';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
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
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { ApiError } from '@/lib/api-client';
import {
  COMPLIANCE_TYPES,
  complianceKeys,
  complianceTypeLabels,
  listComplianceBoard,
  stateOf,
} from './api';
import type { ComplianceRow, ComplianceType } from './api';
import { ComplianceBadge, ComplianceStateBadge } from './compliance-badge';
import { RenewalPeriodForm } from './period-dialog';

const PATH = '/compliance';
const PAGE_SIZES = [10, 20, 50, 100] as const;
const ALL = 'ALL';
const TABS = [
  { value: ALL, label: 'All' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'EXPIRING_SOON', label: 'Expiring soon' },
  { value: 'MISSING', label: 'Missing' },
] as const;
const NOT_APPLICABLE_TAB = {
  value: 'NOT_APPLICABLE',
  label: 'Not applicable',
} as const;

function tabsFor(type: ComplianceType | undefined) {
  return type === 'TOP_LOAD' ? [...TABS, NOT_APPLICABLE_TAB] : TABS;
}

function typeOf(input: URLSearchParams): ComplianceType | undefined {
  return COMPLIANCE_TYPES.find((type) => type === input.get('type'));
}

/** With a type chosen the tabs filter that type's status, otherwise the overall status (AC-12.1). */
function tabKey(type: ComplianceType | undefined): 'status' | 'overall' {
  return type ? 'status' : 'overall';
}

/** The URL's search params, kept to what `GET /compliance` accepts here. */
export function boardQuery(input: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  const type = typeOf(input);
  if (type) query.set('type', type);
  const key = tabKey(type);
  const tab = tabsFor(type).find(
    ({ value }) => value !== ALL && value === input.get(key),
  );
  if (tab) query.set(key, tab.value);
  const q = input.get('q')?.trim().slice(0, 100);
  if (q) query.set('q', q);
  const page = Number(input.get('page'));
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page));
  const pageSize = PAGE_SIZES.find(
    (size) => String(size) === input.get('pageSize'),
  );
  if (pageSize && pageSize !== 20) query.set('pageSize', String(pageSize));
  return query;
}

function vehicleLink(row: ComplianceRow): string {
  return `/vehicles/${row.vehicle.id}?tab=compliance`;
}

function complianceTutorial(canCreate: boolean): TutorialStep[] {
  return [
    {
      target: 'compliance-status',
      title: 'Filter by status',
      body: 'Show vehicles whose coverage is expired, expiring soon, or missing. The most urgent come first.',
    },
    {
      target: 'compliance-type',
      title: 'Narrow to one type',
      body: 'Pick Registration, Insurance, or Top load, and the status tabs show that type only.',
    },
    {
      target: 'compliance-search',
      title: 'Find a vehicle',
      body: canCreate
        ? 'Search a plate, then open the vehicle. Use the ⋯ menu on a row to add a registration, insurance, or top load period.'
        : 'Search a plate, then open the vehicle to see its coverage periods.',
    },
  ];
}

/** `/compliance`: every active Company vehicle, most urgent first (US-12). */
export function ComplianceBoard({
  csrfToken,
  canCreate,
}: {
  csrfToken: string;
  canCreate: boolean;
}) {
  useTutorial({
    id: 'page:compliance',
    label: 'This page',
    steps: complianceTutorial(canCreate),
  });
  const params = boardQuery(useSearchParams());
  const router = useRouter();
  const query = params.toString();
  const type = typeOf(params);
  const tab = params.get(tabKey(type)) ?? ALL;
  const [adding, setAdding] = useState<{
    vehicleId: string;
    type: ComplianceType;
  }>();
  const board = useQuery({
    queryKey: complianceKeys.board(query),
    queryFn: ({ signal }) => listComplianceBoard(query, signal),
    retry: false,
  });

  function change(key: string, value: string): void {
    if (key !== 'page') params.delete('page');
    if (value) params.set(key, value);
    else params.delete(key);
    const next = boardQuery(params).toString();
    router.replace(next ? PATH + '?' + next : PATH, { scroll: false });
  }

  function changeType(value: string): void {
    // The chosen tab carries over to the new type; boardQuery drops it where it doesn't apply.
    params.delete(tabKey(type));
    if (tab !== ALL) params.set(value === ALL ? 'overall' : 'status', tab);
    change('type', value === ALL ? '' : value);
  }

  if (board.error instanceof ApiError && board.error.status === 403)
    return <ForbiddenState />;
  const columns: ColumnDef<ComplianceRow>[] = [
    {
      id: 'plate',
      header: 'Plate',
      cell: ({ row: { original } }) => (
        <Link
          href={vehicleLink(original)}
          className="rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <PlateChip>{original.vehicle.plateNumber}</PlateChip>
        </Link>
      ),
    },
    {
      id: 'vehicle',
      header: 'Vehicle',
      cell: ({ row: { original } }) =>
        original.vehicle.brand + ' ' + original.vehicle.model,
    },
    {
      id: 'registration',
      header: 'Registration',
      cell: ({ row }) => (
        <ComplianceStateBadge state={row.original.registration} />
      ),
    },
    {
      id: 'insurance',
      header: 'Insurance',
      cell: ({ row }) => (
        <ComplianceStateBadge state={row.original.insurance} />
      ),
    },
    {
      id: 'topLoad',
      header: 'Top load',
      cell: ({ row }) => <ComplianceStateBadge state={row.original.topLoad} />,
    },
    {
      id: 'overall',
      header: 'Overall',
      cell: ({ row }) => <ComplianceBadge overall={row.original.overall} />,
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      meta: { className: 'w-14 px-2 text-right' },
      cell: ({ row: { original } }) =>
        canCreate && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={'Actions for ' + original.vehicle.plateNumber}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {COMPLIANCE_TYPES.filter(
                (type) => stateOf(original, type).status !== 'NOT_APPLICABLE',
              ).map((type) => (
                <DropdownMenuItem
                  key={type}
                  onSelect={() =>
                    setAdding({ vehicleId: original.vehicle.id, type })
                  }
                >
                  Add {complianceTypeLabels[type].toLowerCase()} period
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ),
    },
  ];

  return (
    <section className="min-w-0 space-y-6">
      <RecordListHeading
        title="Compliance"
        total={board.data?.meta.totalItems}
        description="Registration, insurance, and top load of every active Company vehicle, most urgent first."
      />
      <Tabs
        value={tab}
        onValueChange={(value) =>
          change(tabKey(type), value === ALL ? '' : value)
        }
      >
        <TabsList aria-label="Compliance status" data-tour="compliance-status">
          {tabsFor(type).map(({ value, label }) => (
            <TabsTrigger key={label} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={tab} className="space-y-6">
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-full sm:w-72" data-tour="compliance-search">
              <ListSearch
                value={params.get('q') ?? ''}
                onSearch={(value) => change('q', value)}
                label="Search vehicles"
                placeholder="Search plate, brand, or model"
                maxLength={100}
              />
            </div>
            <div className="grid gap-2" data-tour="compliance-type">
              <Label htmlFor="compliance-type">Type</Label>
              <Select value={type ?? ALL} onValueChange={changeType}>
                <SelectTrigger id="compliance-type" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value={ALL}>All types</SelectItem>
                  {COMPLIANCE_TYPES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {complianceTypeLabels[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {board.isLoadingError ? (
            <ErrorState
              retry={() => void board.refetch()}
              requestId={
                board.error instanceof ApiError
                  ? board.error.requestId
                  : undefined
              }
            />
          ) : board.data && !board.data.data.length ? (
            <EmptyState
              title={query ? 'No vehicles match' : 'No company vehicles yet.'}
            />
          ) : (
            <DataTable
              caption="Compliance"
              columns={columns}
              rows={board.data?.data ?? []}
              rowId={(row) => row.vehicle.id}
              isLoading={board.isPending}
            />
          )}
          {board.data && (
            <DataTablePagination
              label="Compliance pages"
              page={board.data.meta}
              pageSizes={PAGE_SIZES}
              onPageChange={(page) => change('page', String(page))}
              onPageSizeChange={(size) => change('pageSize', String(size))}
            />
          )}
        </TabsContent>
      </Tabs>
      <Dialog
        open={Boolean(adding)}
        onOpenChange={(open) => !open && setAdding(undefined)}
      >
        <DialogContent>
          {adding && (
            <RenewalPeriodForm
              vehicleId={adding.vehicleId}
              type={adding.type}
              csrfToken={csrfToken}
              onDone={() => setAdding(undefined)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
