'use client';

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { Announcements, DragEndEvent, Modifier } from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDownAZ, GripVertical, Pencil } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createContext, useContext, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { DataTable } from '@/components/data-table';
import type { DataTableRowProps } from '@/components/data-table';
import { RecordListHeading } from '@/components/record-list-heading';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
} from '@/components/page-states';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  listAllLookups,
  lookupKeys,
  lookupsPath,
  lookupTypes,
  toLookupType,
} from './api';
import type { LookupType, LookupValue } from './api';
import { AddLookupForm, RenameLookupForm, useSaveLookup } from './lookup-forms';

const SCREEN_READER_INSTRUCTIONS = {
  draggable:
    'To move a value, press Space, then use the up and down arrow keys. Press Space again to drop it, or Escape to cancel.',
};

// Values only move up and down, so keep the dragged row in its column.
const LOOKUPS_TUTORIAL = [
  {
    target: 'lookups-tabs',
    title: 'Pick a list',
    body: 'Each tab is one list that forms offer. Drag a value’s handle to reorder it, rename it with the pencil, or switch it off.',
  },
  {
    target: 'lookups-sort',
    title: 'Sort the list A–Z',
    body: 'Replace the current order with alphabetical order. You can still drag values afterwards.',
  },
  {
    target: 'lookups-add',
    title: 'Add a value',
    body: 'Type a name and choose Add. It appears at the end of the open list.',
  },
];

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/** `/admin/lookups`: one tab per list, synced to `?type=`. */
export function LookupsPage({ csrfToken }: { csrfToken: string }) {
  useTutorial({
    id: 'page:lookups',
    label: 'This page',
    steps: LOOKUPS_TUTORIAL,
  });
  const router = useRouter();
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const type = toLookupType(useSearchParams().get('type'));
  const values = useQuery({
    queryKey: lookupKeys.list(type, false),
    queryFn: ({ signal }) => listAllLookups(type, { signal }),
    retry: false,
  });
  return (
    <section className="min-w-0 space-y-6">
      <RecordListHeading
        title="Lookups"
        total={values.data?.length}
        description="The choices forms offer. Deactivated values stay on past records."
      />
      <Tabs
        value={type}
        onValueChange={(value) =>
          router.replace(lookupsPath + '?type=' + value, { scroll: false })
        }
      >
        <div className="flex items-center gap-4 shadow-[inset_0_-1px_0_var(--color-border)]">
          <TabsList
            aria-label="Lists"
            data-tour="lookups-tabs"
            className="min-w-0 flex-1"
          >
            {lookupTypes.map(({ value, label }) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {/* The open list renders its own toolbar here. */}
          <div ref={setToolbar} className="flex shrink-0 gap-2" />
        </div>
        {lookupTypes.map(({ value, label }) => (
          <TabsContent key={value} value={value} className="space-y-4">
            {value === type && (
              <LookupList
                type={value}
                label={label}
                values={values}
                csrfToken={csrfToken}
                toolbar={toolbar}
              />
            )}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

function LookupList({
  type,
  label,
  values,
  csrfToken,
  toolbar,
}: {
  type: LookupType;
  label: string;
  values: UseQueryResult<LookupValue[]>;
  csrfToken: string;
  /** Slot at the end of the tab row; only the open tab's list is mounted. */
  toolbar: HTMLElement | null;
}) {
  const queryClient = useQueryClient();
  const save = useSaveLookup(csrfToken);
  const [editingId, setEditingId] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const dndId = useId();
  const rows = values.data ?? [];
  const ids = rows.map((value) => value.id);
  const nameOf = (id: string | number) =>
    rows.find((value) => value.id === id)?.name ?? '';
  const positionOf = (id: string | number) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} is over position ${positionOf(over.id)}.`
        : `${nameOf(active.id)} is no longer over a position.`,
    onDragEnd: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} moved to position ${positionOf(over.id)}.`
        : `${nameOf(active.id)} was dropped in place.`,
    onDragCancel: ({ active }) => `Moving ${nameOf(active.id)} was cancelled.`,
  };

  async function run(
    work: () => Promise<unknown>,
    done: string,
  ): Promise<void> {
    setIsSaving(true);
    try {
      await toast
        .promise(work(), {
          loading: 'Saving…',
          success: done,
          error: (error: unknown) =>
            error instanceof ApiError
              ? error.message
              : 'Unable to reach Ignition. Please try again.',
        })
        .unwrap();
    } catch {
      // The toast shows the error.
    } finally {
      setIsSaving(false);
    }
  }

  async function drop({ active, over }: DragEndEvent): Promise<void> {
    if (!over || active.id === over.id) return;
    const moved = arrayMove(
      rows,
      positionOf(active.id) - 1,
      positionOf(over.id) - 1,
    );
    await saveOrder(moved, nameOf(active.id) + ' moved');
  }

  async function sortAll(): Promise<void> {
    const sorted = sortByName(rows);
    if (sorted.every((value, index) => value.sortOrder === index)) {
      toast.info('Already sorted A–Z');
      return;
    }
    await saveOrder(sorted, label + ' sorted A–Z');
  }

  async function saveOrder(next: LookupValue[], done: string): Promise<void> {
    // Show the new order right away; the saves' refetch confirms it.
    queryClient.setQueryData(lookupKeys.list(type, false), next);
    await run(() => Promise.all(renumber(next, save)), done);
    // A failed save must not leave the optimistic order on screen.
    await queryClient.invalidateQueries({ queryKey: lookupKeys.all });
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
  const columns: ColumnDef<LookupValue>[] = [
    {
      id: 'order',
      header: () => <span className="sr-only">Order</span>,
      meta: { className: 'w-12 px-2' },
      cell: ({ row: { original: value } }) => <DragHandle name={value.name} />,
    },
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
      {toolbar &&
        rows.length > 0 &&
        createPortal(
          <SortDialog
            label={label}
            disabled={isSaving}
            onSort={() => void sortAll()}
          />,
          toolbar,
        )}
      {values.data && !rows.length ? (
        <EmptyState
          title={'No ' + label.toLowerCase() + ' yet'}
          description="Add the first value below."
        />
      ) : (
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[verticalOnly]}
          onDragEnd={(event) => void drop(event)}
          accessibility={{
            announcements,
            screenReaderInstructions: SCREEN_READER_INSTRUCTIONS,
          }}
        >
          <SortableContext
            items={ids}
            strategy={verticalListSortingStrategy}
            disabled={isSaving}
          >
            <DataTable
              caption={label}
              columns={columns}
              rows={rows}
              rowId={(value) => value.id}
              isLoading={values.isPending}
              rowAs={SortableRow}
            />
          </SortableContext>
        </DndContext>
      )}
      <AddLookupForm type={type} typeLabel={label} csrfToken={csrfToken} />
    </>
  );
}

type Handle = Pick<
  ReturnType<typeof useSortable>,
  'attributes' | 'listeners' | 'setActivatorNodeRef'
>;
const HandleContext = createContext<Handle | undefined>(undefined);

/** A table row that moves while dragged; its handle cell reads the context. */
function SortableRow({ id, className, children }: DataTableRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <TableRow
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(className, isDragging && 'relative z-20 shadow-overlay')}
    >
      <HandleContext.Provider
        value={{ attributes, listeners, setActivatorNodeRef }}
      >
        {children}
      </HandleContext.Provider>
    </TableRow>
  );
}

function DragHandle({ name }: { name: string }) {
  const handle = useContext(HandleContext);
  if (!handle) return null;
  const { attributes, listeners, setActivatorNodeRef } = handle;
  return (
    <Button
      ref={setActivatorNodeRef}
      variant="ghost"
      size="icon-sm"
      aria-label={'Reorder ' + name}
      disabled={attributes['aria-disabled']}
      className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
      {...attributes}
      {...listeners}
    >
      <GripVertical aria-hidden />
    </Button>
  );
}

// Case-insensitive, with numbers read as numbers: "Site 2" before "Site 10".
const NAME_ORDER = new Intl.Collator('en', {
  numeric: true,
  sensitivity: 'base',
});

/** The values in natural A–Z order by name. */
export function sortByName(rows: LookupValue[]): LookupValue[] {
  return [...rows].sort((a, b) => NAME_ORDER.compare(a.name, b.name));
}

/** "Sort A–Z" with a confirm, since it replaces the custom order. */
function SortDialog({
  label,
  disabled,
  onSort,
}: {
  label: string;
  disabled: boolean;
  onSort: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          data-tour="lookups-sort"
        >
          <ArrowDownAZ aria-hidden />
          Sort A–Z
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Sort {label} A–Z?</AlertDialogTitle>
          <AlertDialogDescription>
            This replaces the current order. You can still drag values
            afterwards.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onSort}>Sort</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Saves sortOrder = position for every value whose order changed. */
export function renumber(
  rows: LookupValue[],
  save: ReturnType<typeof useSaveLookup>,
): Promise<LookupValue>[] {
  return rows.flatMap((value, index) =>
    value.sortOrder === index ? [] : [save(value.id, { sortOrder: index })],
  );
}
