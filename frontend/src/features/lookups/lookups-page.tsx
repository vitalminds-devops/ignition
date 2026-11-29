'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, Pencil } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError } from '@/lib/api-client';
import {
  listAllLookups,
  lookupKeys,
  lookupsPath,
  lookupTypes,
  toLookupType,
} from './api';
import type { LookupType, LookupValue } from './api';
import { AddLookupForm, RenameLookupForm, useSaveLookup } from './lookup-forms';

/** `/admin/lookups`: one tab per list, synced to `?type=`. */
export function LookupsPage({ csrfToken }: { csrfToken: string }) {
  const router = useRouter();
  const type = toLookupType(useSearchParams().get('type'));
  return (
    <section className="min-w-0 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Lookups</h1>
        <p className="text-muted-foreground">
          The choices forms offer. Deactivated values stay on past records.
        </p>
      </header>
      <Tabs
        value={type}
        onValueChange={(value) =>
          router.replace(lookupsPath + '?type=' + value, { scroll: false })
        }
      >
        <TabsList aria-label="Lists">
          {lookupTypes.map(({ value, label }) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {lookupTypes.map(({ value, label }) => (
          <TabsContent key={value} value={value} className="space-y-4">
            <LookupList type={value} label={label} csrfToken={csrfToken} />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

function LookupList({
  type,
  label,
  csrfToken,
}: {
  type: LookupType;
  label: string;
  csrfToken: string;
}) {
  const values = useQuery({
    queryKey: lookupKeys.list(type, false),
    queryFn: ({ signal }) => listAllLookups(type, { signal }),
    retry: false,
  });
  const save = useSaveLookup(csrfToken);
  const [editingId, setEditingId] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);

  async function run(
    work: () => Promise<unknown>,
    done: string,
  ): Promise<void> {
    setIsSaving(true);
    try {
      await work();
      toast.success(done);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'Unable to reach VMS. Please try again.',
      );
    } finally {
      setIsSaving(false);
    }
  }

  function move(rows: LookupValue[], index: number, step: -1 | 1): void {
    const value = rows[index];
    const neighbor = rows[index + step];
    if (!value || !neighbor) return;
    void run(
      () => Promise.all(swapOrder(value, neighbor, step, save)),
      value.name + (step < 0 ? ' moved up' : ' moved down'),
    );
  }

  if (values.error instanceof ApiError && values.error.status === 403)
    return <ForbiddenState />;
  if (values.isError)
    return (
      <ErrorState
        retry={() => void values.refetch()}
        requestId={
          values.error instanceof ApiError ? values.error.requestId : undefined
        }
      />
    );
  const rows = values.data ?? [];
  const columns: ColumnDef<LookupValue>[] = [
    {
      id: 'name',
      header: 'Name',
      meta: { className: 'w-full whitespace-normal' },
      cell: ({ row: { original: value } }) =>
        editingId === value.id ? (
          <RenameLookupForm
            value={value}
            onSave={save}
            onDone={() => setEditingId(undefined)}
          />
        ) : (
          <span
            className={value.isActive ? 'font-medium' : 'text-muted-foreground'}
          >
            {value.name}
          </span>
        ),
    },
    {
      id: 'order',
      header: 'Order',
      cell: ({ row: { index, original: value } }) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={'Move ' + value.name + ' up'}
            disabled={isSaving || index === 0}
            onClick={() => move(rows, index, -1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={'Move ' + value.name + ' down'}
            disabled={isSaving || index === rows.length - 1}
            onClick={() => move(rows, index, 1)}
          >
            <ArrowDown aria-hidden />
          </Button>
        </div>
      ),
    },
    {
      id: 'active',
      header: 'Active',
      cell: ({ row: { original: value } }) => (
        <Switch
          aria-label={value.name + ' active'}
          checked={value.isActive}
          disabled={isSaving}
          onCheckedChange={(isActive) =>
            void run(
              () => save(value.id, { isActive }),
              value.name + (isActive ? ' activated' : ' deactivated'),
            )
          }
        />
      ),
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      meta: { className: 'w-14 px-2 text-right' },
      cell: ({ row: { original: value } }) => (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={'Rename ' + value.name}
          disabled={editingId === value.id}
          onClick={() => setEditingId(value.id)}
        >
          <Pencil aria-hidden />
        </Button>
      ),
    },
  ];

  return (
    <>
      {values.data && !rows.length ? (
        <EmptyState
          title={'No ' + label.toLowerCase() + ' yet'}
          description="Add the first value below."
        />
      ) : (
        <DataTable
          caption={label}
          columns={columns}
          rows={rows}
          rowId={(value) => value.id}
          isLoading={values.isPending}
        />
      )}
      <AddLookupForm type={type} typeLabel={label} csrfToken={csrfToken} />
    </>
  );
}

/** Swaps two neighbors' sortOrder; equal values move the later one after. */
export function swapOrder(
  value: LookupValue,
  neighbor: LookupValue,
  step: -1 | 1,
  save: ReturnType<typeof useSaveLookup>,
): Promise<LookupValue>[] {
  // shortcut: equal sortOrders (only from manual data) are split by one; renumber the list if ties become common.
  if (value.sortOrder === neighbor.sortOrder) {
    const later = step < 0 ? neighbor : value;
    return [save(later.id, { sortOrder: later.sortOrder + 1 })];
  }
  return [
    save(value.id, { sortOrder: neighbor.sortOrder }),
    save(neighbor.id, { sortOrder: value.sortOrder }),
  ];
}
