'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Ellipsis,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { RecordListHeading } from '@/components/record-list-heading';
import { DataTable } from '@/components/data-table';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import { DataTableFacetedFilter } from '@/components/data-table-faceted-filter';
import { DataTablePagination } from '@/components/data-table-pagination';
import { ErrorState } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { getBrowserApi } from '@/lib/api-client';
import { formatMoney } from '@/lib/formatters';
import {
  allOptions,
  conditions,
  partPath,
  partsKey,
  partsPath,
  units,
} from './api';
import type { SparePart } from './api';
import { PartDialog } from './part-dialog';
import { RecordMovementButton } from './movement-dialog';

const sizes = [10, 20, 50, 100] as const;
const statuses = [
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Inactive' },
];
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const baseColumns: ColumnDef<SparePart>[] = [
  {
    id: 'code',
    enableSorting: true,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Code" />
    ),
    cell: ({ row }) => (
      <Link
        href={partPath(row.original.id)}
        className="font-mono font-medium hover:underline"
      >
        {row.original.code}
      </Link>
    ),
  },
  {
    id: 'name',
    enableSorting: true,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Name" />
    ),
    cell: ({ row }) => row.original.name,
  },
  { id: 'unit', header: 'Unit', cell: ({ row }) => units[row.original.unit] },
  {
    id: 'condition',
    header: 'Condition',
    cell: ({ row }) => conditions[row.original.condition],
  },
  {
    id: 'currentStock',
    enableSorting: true,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Current stock" />
    ),
    cell: ({ row }) => (
      <span
        className={
          row.original.isLowStock
            ? 'font-semibold text-danger tabular-nums'
            : 'tabular-nums'
        }
      >
        {row.original.currentStock}
        {row.original.isLowStock && (
          <span className="sr-only"> (Low stock)</span>
        )}
      </span>
    ),
  },
  {
    id: 'price',
    header: 'Last unit price',
    cell: ({ row }) =>
      row.original.lastUnitPrice
        ? formatMoney(row.original.lastUnitPrice)
        : '—',
  },
];

function filters(input: URLSearchParams) {
  const params = new URLSearchParams();
  const search = input.get('q')?.trim();
  const status = input.get('isActive');
  const vendor = input.get('defaultVendorId');
  const sort = input.get('sort');
  const page = Number(input.get('page'));
  if (search) params.set('q', search);
  if (input.get('lowStock') === 'true') params.set('lowStock', 'true');
  if (status === 'true' || status === 'false') params.set('isActive', status);
  if (vendor && uuid.test(vendor)) params.set('defaultVendorId', vendor);
  if (sort && /^(name|code|currentStock):(asc|desc)$/.test(sort))
    params.set('sort', sort);
  if (Number.isSafeInteger(page) && page > 1) params.set('page', String(page));
  const size = sizes.find((value) => String(value) === input.get('pageSize'));
  if (size && size !== 20) params.set('pageSize', String(size));
  return params;
}

export function PartsList({
  csrfToken,
  canCreate,
  canEdit,
  canRecord,
}: {
  csrfToken: string;
  canCreate: boolean;
  canEdit: boolean;
  canRecord: boolean;
}) {
  const search = useSearchParams();
  const router = useRouter();
  const params = filters(search);
  const serialized = params.toString();
  const [field, order] = (params.get('sort') ?? 'name:asc').split(':');
  const [editing, setEditing] = useState<SparePart | null | undefined>();
  const [moving, setMoving] = useState<SparePart | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const data = useQuery({
    queryKey: [...partsKey, 'list', serialized],
    retry: false,
    queryFn: ({ signal }) =>
      getBrowserApi().list<SparePart>(
        partsPath + (serialized ? '?' + serialized : ''),
        { signal },
      ),
  });
  const vendors = useQuery({
    queryKey: [...partsKey, 'vendor-filter'],
    queryFn: ({ signal }) =>
      allOptions<{ id: string; name: string }>('/vendors', {}, signal),
    retry: false,
  });
  function change(key: string, value: string) {
    const next = filters(search);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(partsPath + (next.size ? '?' + next.toString() : ''), {
      scroll: false,
    });
  }
  const columns = useMemo<ColumnDef<SparePart>[]>(
    () => [
      ...baseColumns,
      {
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        meta: { className: 'w-14 px-2 text-right' },
        cell: ({ row }) => (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={'Actions for ' + row.original.name}
                onPointerDown={(event) => {
                  opener.current = event.currentTarget;
                }}
                onKeyDown={(event) => {
                  opener.current = event.currentTarget;
                }}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit && (
                <DropdownMenuItem onSelect={() => setEditing(row.original)}>
                  <Pencil aria-hidden /> Edit
                </DropdownMenuItem>
              )}
              {canRecord && row.original.isActive && (
                <DropdownMenuItem onSelect={() => setMoving(row.original)}>
                  <ArrowLeftRight aria-hidden /> Record movement
                </DropdownMenuItem>
              )}
              {(canEdit || (canRecord && row.original.isActive)) && (
                <DropdownMenuSeparator />
              )}
              <DropdownMenuItem asChild>
                <Link href={partPath(row.original.id)}>
                  <ArrowUpRight aria-hidden /> View details
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    [canEdit, canRecord, setEditing, setMoving],
  );
  return (
    <section className="min-w-0 space-y-6">
      <RecordListHeading
        title="Spare parts"
        total={data.data?.meta.totalItems}
        description="View spare parts, stock levels, and supplier information."
      >
        {canCreate && (
          <Button
            onClick={(event) => {
              opener.current = event.currentTarget;
              setEditing(null);
            }}
          >
            <Plus aria-hidden /> New spare part
          </Button>
        )}
      </RecordListHeading>
      <div className="flex flex-wrap items-center gap-2">
        <form
          role="search"
          key={params.get('q') ?? ''}
          className="relative w-full sm:w-72"
          onSubmit={(event) => {
            event.preventDefault();
            change(
              'q',
              String(new FormData(event.currentTarget).get('q') ?? '').trim(),
            );
          }}
        >
          <Input
            name="q"
            aria-label="Search spare parts"
            placeholder="Search name or code"
            defaultValue={params.get('q') ?? ''}
            className="h-9 pr-10 sm:h-9"
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon-sm"
            aria-label="Search"
            className="absolute top-1/2 right-1 size-7 -translate-y-1/2 active:-translate-y-1/2"
          >
            <Search aria-hidden />
          </Button>
        </form>
        <DataTableFacetedFilter
          title="Status"
          options={statuses}
          value={params.get('isActive') ?? ''}
          onChange={(value) => change('isActive', value)}
        />
        <DataTableFacetedFilter
          title="Vendor"
          options={(vendors.data ?? []).map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
          value={params.get('defaultVendorId') ?? ''}
          onChange={(value) => change('defaultVendorId', value)}
        />
        <div className="flex items-center gap-2 px-2">
          <Switch
            id="low-stock"
            checked={params.get('lowStock') === 'true'}
            onCheckedChange={(checked) =>
              change('lowStock', checked ? 'true' : '')
            }
          />
          <Label htmlFor="low-stock">Low stock</Label>
        </div>
        {['q', 'isActive', 'defaultVendorId', 'lowStock'].some((key) =>
          params.has(key),
        ) && (
          <Button
            variant="outline"
            onClick={() => router.replace(partsPath, { scroll: false })}
          >
            Clear filters
          </Button>
        )}
      </div>
      {data.isError ? (
        <ErrorState retry={() => void data.refetch()} />
      ) : (
        <DataTable
          caption="Spare parts"
          rows={data.data?.data ?? []}
          columns={columns}
          rowId={(row) => row.id}
          isLoading={data.isPending}
          sorting={[{ id: field, desc: order === 'desc' }]}
          onSortingChange={([sort]) =>
            change('sort', sort ? sort.id + (sort.desc ? ':desc' : ':asc') : '')
          }
        />
      )}
      {data.data && (
        <DataTablePagination
          label="Spare parts pages"
          page={data.data.meta}
          pageSizes={sizes}
          onPageChange={(page) => change('page', String(page))}
          onPageSizeChange={(size) => change('pageSize', String(size))}
        />
      )}
      {editing !== undefined && (
        <PartDialog
          part={editing ?? undefined}
          csrfToken={csrfToken}
          close={() => setEditing(undefined)}
          returnFocus={() => opener.current?.focus()}
        />
      )}
      {moving && (
        <RecordMovementButton
          part={moving}
          csrfToken={csrfToken}
          open
          onOpenChange={(open) => !open && setMoving(null)}
          returnFocus={() => opener.current?.focus()}
        />
      )}
    </section>
  );
}
