'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { DataTablePagination } from '@/components/data-table-pagination';
import { EmptyState, ErrorState } from '@/components/page-states';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  jobOrderKeys,
  jobOrderPageSizes,
  jobOrderUrl,
  listJobOrders,
  SERVICE_TYPES,
} from '@/features/job-orders/api';
import { JobOrderStatusBadge } from '@/features/job-orders/job-order-status-badge';
import { formatManilaDate, formatMoney } from '@/lib/formatters';
import { getVehicleSummary, vehicleKeys } from './api';

/**
 * A vehicle's job orders requested in the profile's range (UI flows, Job
 * orders tab). The range and its total come from the vehicle summary, so the
 * tab and the Overview count the same orders (non-cancelled, AC-06.3).
 */
export function VehicleJobOrdersTab({
  vehicleId,
  range,
}: {
  vehicleId: string;
  range: string;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const summary = useQuery({
    queryKey: vehicleKeys.summary(vehicleId, range),
    queryFn: ({ signal }) => getVehicleSummary(vehicleId, range, signal),
    retry: false,
  });
  const query = new URLSearchParams({
    vehicleId,
    page: String(page),
    pageSize: String(pageSize),
  });
  if (summary.data?.from) query.set('from', summary.data.from);
  if (summary.data?.to) query.set('to', summary.data.to);
  const key = query.toString();
  const orders = useQuery({
    queryKey: jobOrderKeys.list(key),
    queryFn: ({ signal }) => listJobOrders(key, signal),
    enabled: summary.isSuccess,
    retry: false,
  });
  if (summary.isError || orders.isError)
    return (
      <ErrorState
        retry={() =>
          void (summary.isError ? summary.refetch() : orders.refetch())
        }
      />
    );
  if (!orders.data || !summary.data)
    return <Skeleton className="h-40 w-full rounded-xl" />;
  if (!orders.data.data.length)
    return <EmptyState title="No job orders for this vehicle in this range" />;
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Total cost for the range (not cancelled):{' '}
        <span className="font-mono font-semibold text-foreground">
          {formatMoney(summary.data.maintenance.totalCost)}
        </span>
      </p>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-surface [scrollbar-width:none]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Requested</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.data.data.map((order) => (
              <TableRow key={order.id}>
                <TableCell>
                  <Link
                    href={jobOrderUrl(order.id)}
                    className="font-mono font-medium hover:underline"
                  >
                    {order.number}
                  </Link>
                </TableCell>
                <TableCell>{SERVICE_TYPES[order.serviceType]}</TableCell>
                <TableCell>
                  <JobOrderStatusBadge status={order.status} />
                </TableCell>
                <TableCell>{formatManilaDate(order.dateRequested)}</TableCell>
                <TableCell className="text-right font-mono">
                  {formatMoney(order.totalCost)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <DataTablePagination
        label="Job order pages"
        page={orders.data.meta}
        pageSizes={jobOrderPageSizes}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
}
