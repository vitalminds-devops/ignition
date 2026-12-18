'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@/components/data-table';
import Link from 'next/link';
import { useState } from 'react';
import { DataTable } from '@/components/data-table';
import { DataTablePagination } from '@/components/data-table-pagination';
import { EmptyState, ErrorState } from '@/components/page-states';
import { formatManilaDate } from '@/lib/formatters';
import { ledgerKey, listMovements, partPath } from './api';
import type { StockMovement } from './api';

const labels = {
  RECEIVED: 'Received',
  ISSUED: 'Issued',
  RETURNED: 'Returned',
  ADJUSTED: 'Adjusted',
};
const columns: ColumnDef<StockMovement>[] = [
  {
    id: 'type',
    header: 'Movement',
    cell: ({ row }) => labels[row.original.type],
  },
  {
    id: 'quantity',
    header: 'Quantity change',
    cell: ({ row }) => {
      const { quantityChange } = row.original;
      return (
        <span className="tabular-nums">
          {quantityChange.startsWith('-') ? '' : '+'}
          {quantityChange}
        </span>
      );
    },
  },
  {
    id: 'stockAfter',
    header: 'Stock after',
    cell: ({ row }) => row.original.stockAfter,
  },
  {
    id: 'source',
    header: 'Vehicle or vendor',
    cell: ({ row }) =>
      row.original.vehicle?.plateNumber ?? row.original.vendor?.name ?? '—',
  },
  {
    id: 'jobOrder',
    header: 'Job order',
    cell: ({ row }) => row.original.jobOrder?.number ?? '—',
  },
  {
    id: 'user',
    header: 'Recorded by',
    cell: ({ row }) => row.original.createdBy.name,
  },
  {
    id: 'date',
    header: 'Date',
    cell: ({ row }) => formatManilaDate(row.original.movementDate),
  },
];
const partColumn: ColumnDef<StockMovement> = {
  id: 'part',
  header: 'Part',
  cell: ({ row }) => (
    <Link
      className="font-medium hover:underline"
      href={partPath(row.original.sparePart.id)}
    >
      {row.original.sparePart.name}
    </Link>
  ),
};
const pageSizes = [10, 20, 50, 100] as const;

export function StockLedger({
  partId,
  vehicleId,
  canRecord = false,
}: {
  partId?: string;
  vehicleId?: string;
  canRecord?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const query = useQuery({
    queryKey: [...ledgerKey, partId, vehicleId, page, pageSize],
    retry: false,
    queryFn: ({ signal }) => {
      return listMovements(
        new URLSearchParams({
          ...(vehicleId ? { vehicleId } : { sparePartId: partId ?? '' }),
          page: String(page),
          pageSize: String(pageSize),
        }),
        signal,
      );
    },
  });
  if (query.isError) return <ErrorState retry={() => void query.refetch()} />;
  if (query.data?.meta.totalItems === 0) {
    return (
      <EmptyState
        title="No stock movements yet."
        description={canRecord ? 'Record the first delivery.' : undefined}
      />
    );
  }
  return (
    <div className="min-w-0 space-y-4">
      <DataTable
        caption={vehicleId ? 'Issued and returned parts' : 'Stock ledger'}
        rows={query.data?.data ?? []}
        columns={vehicleId ? [partColumn, ...columns] : columns}
        rowId={(row) => row.id}
        isLoading={query.isPending}
      />
      {query.data && (
        <DataTablePagination
          label="Stock ledger pages"
          page={query.data.meta}
          pageSizes={pageSizes}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}
