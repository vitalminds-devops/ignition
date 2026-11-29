'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTablePagination } from '@/components/data-table-pagination';
import { EmptyState, ErrorState } from '@/components/page-states';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import { vehicleKeys, vehicleUrl } from './api';

interface HistoryEntry {
  id: string;
  action: string;
  actor: { id: string; name: string } | null;
  description: string;
  changes: { field: string; from: unknown; to: unknown }[];
  createdAt: string;
}

const PAGE_SIZES = [20, 50, 100] as const;
const timeFormat = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit',
});

/** The plain-word change log of a vehicle (AC-40.3). */
export function HistoryTab({ vehicleId }: { vehicleId: string }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const history = useQuery({
    queryKey: [...vehicleKeys.history(vehicleId, page), pageSize],
    queryFn: ({ signal }) =>
      getBrowserApi().list<HistoryEntry>(
        `${vehicleUrl(vehicleId)}/history?page=${page}&pageSize=${pageSize}`,
        { signal },
      ),
    retry: false,
  });
  if (history.isPending)
    return <Skeleton aria-label="Loading history" className="h-48" />;
  if (history.isError)
    return (
      <ErrorState
        retry={() => void history.refetch()}
        requestId={
          history.error instanceof ApiError
            ? history.error.requestId
            : undefined
        }
      />
    );
  if (!history.data.data.length)
    return <EmptyState title="No changes recorded yet" />;
  return (
    <div className="grid gap-4">
      <ol className="divide-y rounded-lg border bg-card">
        {history.data.data.map((entry) => (
          <li key={entry.id} className="grid gap-1 px-4 py-3">
            <p className="font-medium">{entry.description}</p>
            <p className="text-[13px] text-muted-foreground">
              {entry.actor?.name ?? 'System'} ·{' '}
              {formatManilaDate(entry.createdAt)},{' '}
              {timeFormat.format(new Date(entry.createdAt))}
            </p>
          </li>
        ))}
      </ol>
      <DataTablePagination
        label="History pages"
        page={history.data.meta}
        pageSizes={PAGE_SIZES}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
}
