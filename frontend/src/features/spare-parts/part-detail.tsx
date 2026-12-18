'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { HistoryList } from '@/components/history-list';
import { ErrorState, StatusPage } from '@/components/page-states';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatMoney } from '@/lib/formatters';
import {
  conditions,
  partPath,
  partsKey,
  partsPath,
  sources,
  units,
} from './api';
import type { SparePart } from './api';
import { RecordMovementButton } from './movement-dialog';
import { PartDialog } from './part-dialog';
import { StockLedger } from './stock-ledger';

const PART_TUTORIAL = [
  {
    target: 'part-edit',
    title: 'Correct the details',
    body: 'Change the name, unit, minimum stock, or default vendor.',
  },
  {
    target: 'part-record-movement',
    title: 'Record a stock movement',
    body: 'Receive, issue, return, or adjust stock. Current stock is the sum of these movements.',
  },
  {
    target: 'part-facts',
    title: 'Check the stock',
    body: 'See current and minimum stock, the default vendor, and the last unit price.',
  },
  {
    target: 'part-sections',
    title: 'Open the ledger or history',
    body: 'The stock ledger lists every movement; History lists changes to the details.',
  },
];

export function PartDetail({
  id,
  csrfToken,
  canEdit,
  canRecord,
}: {
  id: string;
  csrfToken: string;
  canEdit: boolean;
  canRecord: boolean;
}) {
  useTutorial({
    id: 'page:spare-part-detail',
    label: 'This page',
    steps: PART_TUTORIAL,
  });
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const query = useQuery({
    queryKey: [...partsKey, 'detail', id],
    queryFn: ({ signal }) =>
      getBrowserApi().request<SparePart>(partPath(id), { signal }),
    retry: false,
  });
  if (query.isPending) return <Skeleton className="h-56 w-full rounded-xl" />;
  if (
    query.error instanceof ApiError &&
    (query.error.status === 404 || query.error.status === 400)
  ) {
    return (
      <StatusPage title="Spare part not found">
        This spare part could not be found.
      </StatusPage>
    );
  }
  if (query.isError) return <ErrorState retry={() => void query.refetch()} />;
  const part = query.data;
  const facts = [
    ['Current stock', part.currentStock],
    ['Minimum stock', part.minimumStock],
    ['Unit', units[part.unit]],
    ['Condition', conditions[part.condition]],
    ['Source', sources[part.source]],
    ['Default vendor', part.defaultVendor?.name ?? '—'],
    [
      'Last unit price',
      part.lastUnitPrice ? formatMoney(part.lastUnitPrice) : '—',
    ],
  ];
  return (
    <section className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            <Link href={partsPath} className="hover:underline">
              Spare parts
            </Link>{' '}
            / <span className="font-mono">{part.code}</span>
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">{part.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {part.isActive ? (
              'Active'
            ) : (
              <StatusBadge tone="neutral" icon="off">
                Inactive
              </StatusBadge>
            )}
            {part.isLowStock && (
              <StatusBadge tone="danger">Low stock</StatusBadge>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button
              ref={opener}
              variant="outline"
              data-tour="part-edit"
              onClick={() => setEditing(true)}
            >
              Edit details
            </Button>
          )}
          {canRecord && part.isActive && (
            <RecordMovementButton part={part} csrfToken={csrfToken} />
          )}
        </div>
      </header>
      <Card data-tour="part-facts">
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-4">
            {facts.map(([label, value]) => (
              <div key={label} className="min-w-0 space-y-1">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          {part.remarks && (
            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
              {part.remarks}
            </p>
          )}
        </CardContent>
      </Card>
      <Tabs defaultValue="ledger">
        <TabsList aria-label="Spare part sections" data-tour="part-sections">
          <TabsTrigger value="ledger">Stock ledger</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="ledger">
          <StockLedger partId={id} canRecord={canRecord && part.isActive} />
        </TabsContent>
        <TabsContent value="history">
          <HistoryList
            url={partPath(id)}
            queryKey={[...partsKey, 'history', id]}
          />
        </TabsContent>
      </Tabs>
      {editing && (
        <PartDialog
          part={part}
          csrfToken={csrfToken}
          close={() => setEditing(false)}
          returnFocus={() => opener.current?.focus()}
        />
      )}
    </section>
  );
}
