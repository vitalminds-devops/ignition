'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DataTablePagination } from '@/components/data-table-pagination';
import { EmptyState, ErrorState } from '@/components/page-states';
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/components/ui/item';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';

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

/** A record's plain-word change log (AC-40.3), from its `/history` endpoint. */
export function HistoryList({
  url,
  queryKey,
}: {
  url: string;
  queryKey: readonly unknown[];
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const history = useQuery({
    queryKey: [...queryKey, page, pageSize],
    queryFn: ({ signal }) =>
      getBrowserApi().list<HistoryEntry>(
        `${url}/history?page=${page}&pageSize=${pageSize}`,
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
      <ItemGroup className="divide-y rounded-lg border bg-card">
        {history.data.data.map((entry) => (
          <Item
            key={entry.id}
            role="listitem"
            size="sm"
            className="rounded-none"
          >
            <ItemContent>
              <ItemTitle>{entry.description}</ItemTitle>
              <ItemDescription className="text-[13px]">
                {entry.actor?.name ?? 'System'} ·{' '}
                {formatManilaDate(entry.createdAt)},{' '}
                {timeFormat.format(new Date(entry.createdAt))}
              </ItemDescription>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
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
