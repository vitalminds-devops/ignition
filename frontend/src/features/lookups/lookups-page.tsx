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
import type { ColumnDef } from '@/components/data-table';
import { ArrowDownAZ, GripVertical, Pencil } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ComponentProps } from 'react';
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
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial, useTutorial } from '@/features/tutorials/tutorial-provider';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { askBeforeLeaving } from '@/lib/unsaved-changes';
import {
  listAllLookups,
  lookupKeys,
  lookupsPath,
  lookupTypes,
  toLookupType,
} from './api';
import type { LookupType, LookupValue } from './api';
import {
  AddLookupForm,
  RENAME_SCOPE,
  RenameLookupForm,
  useSaveLookup,
} from './lookup-forms';

const SCREEN_READER_INSTRUCTIONS = {
  draggable:
    'To move a value, press Space, then use the up and down arrow keys. Press Space again to drop it, or Escape to cancel.',
};
const REORDER_LIMIT = 1024 * 1024;
const REORDER_LIMIT_MESSAGE =
  'This list exceeds the 1 MB reorder limit. The current order has been reloaded.';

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

/** One switch per value, so a menu replay only explains (`isRepeated`). */
const STATUS_TUTORIAL: TutorialRegistration & { isRepeated: true } = {
  id: 'action:lookup.status',
  label: 'Switch a value on or off',
  isRepeated: true,
  steps: [
    {
      target: 'lookup-status',
      title: 'Switch the value on or off',
      body: 'An inactive value stays on past records but isn’t offered for new ones. It saves as soon as you switch it.',
    },
  ],
};

const SORT_TUTORIAL: TutorialRegistration = {
  id: 'action:lookup.sort',
  label: 'Sort A–Z',
  steps: [
    {
      target: 'lookups-sort-effect',
      title: 'Check what sorting does',
      body: 'Every value moves into A–Z order, replacing the order you dragged.',
    },
    {
      target: 'lookups-sort-confirm',
      title: 'Sort the list',
      body: 'Cancel keeps the current order.',
    },
  ],
};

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
          askBeforeLeaving(() =>
            router.replace(lookupsPath + '?type=' + value, { scroll: false }),
          )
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

/** Read by the switches, so a save doesn't change the columns. */
const SavingContext = createContext(false);

function StatusSwitch(props: ComponentProps<typeof Switch>) {
  return <Switch {...props} disabled={useContext(SavingContext)} />;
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

  const run = useCallback(
    async (work: () => Promise<unknown>, done: string): Promise<void> => {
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
    },
    [],
  );
  const pendingToggle = useRef<(() => void) | null>(null);
  const guardStatus = useGuardedAction(
    { ...STATUS_TUTORIAL, isEnabled: rows.length > 0 },
    () => pendingToggle.current?.(),
  );
  // Switches read it when clicked, so the columns needn't change with it.
  const guardStatusRef = useRef(guardStatus);
  useEffect(() => {
    guardStatusRef.current = guardStatus;
  }, [guardStatus]);
  // Inline cells remount whenever the columns change, which would clear a rename in progress.
  const columns = useMemo<ColumnDef<LookupValue>[]>(
    () => [
      {
        id: 'order',
        header: () => <span className="sr-only">Order</span>,
        meta: { className: 'w-12 px-2' },
        cell: ({ row: { original: value } }) => (
          <DragHandle name={value.name} />
        ),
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
              // A saved rename finishes later, when another may be open.
              onDone={() =>
                setEditingId((id) => (id === value.id ? undefined : id))
              }
            />
          ) : (
            <span
              className={
                value.isActive ? 'font-medium' : 'text-muted-foreground'
              }
            >
              {value.name}
            </span>
          ),
      },
      {
        id: 'active',
        header: 'Active',
        cell: ({ row: { original: value } }) => (
          <StatusSwitch
            data-tour="lookup-status"
            aria-label={value.name + ' active'}
            checked={value.isActive}
            onClick={(event) => {
              const isActive = !value.isActive;
              pendingToggle.current = () =>
                void run(
                  () => save(value.id, { isActive }),
                  value.name + (isActive ? ' activated' : ' deactivated'),
                );
              guardStatusRef.current(event);
            }}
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
            onClick={() =>
              askBeforeLeaving(() => setEditingId(value.id), RENAME_SCOPE)
            }
          >
            <Pencil aria-hidden />
          </Button>
        ),
      },
    ],
    [editingId, run, save],
  );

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
    await saveOrder(sorted, label + ' sorted A–Z', true);
  }

  async function saveOrder(
    next: LookupValue[],
    done: string,
    includeNames = false,
  ): Promise<void> {
    const json = {
      type,
      order: next.map(({ id, sortOrder, name }) =>
        includeNames ? [id, sortOrder, name] : [id, sortOrder],
      ),
    };
    await run(async () => {
      try {
        if (
          new TextEncoder().encode(JSON.stringify(json)).byteLength >
          REORDER_LIMIT
        ) {
          throw new ApiError(413, {
            code: 'PAYLOAD_TOO_LARGE',
            message: REORDER_LIMIT_MESSAGE,
          });
        }
        await getBrowserApi().request('/lookups/reorder', {
          method: 'POST',
          json,
          csrfToken,
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 413) {
          throw new ApiError(413, {
            code: error.code,
            message: REORDER_LIMIT_MESSAGE,
          });
        }
        throw error;
      } finally {
        await queryClient.invalidateQueries({ queryKey: lookupKeys.all });
      }
    }, done);
  }

  if (values.error instanceof ApiError && values.error.status === 403)
    return <ForbiddenState />;
  if (values.isLoadingError)
    return (
      <ErrorState
        isWholePage
        retry={() => void values.refetch()}
        requestId={
          values.error instanceof ApiError ? values.error.requestId : undefined
        }
      />
    );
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
            <SavingContext value={isSaving}>
              <DataTable
                caption={label}
                columns={columns}
                rows={rows}
                rowId={(value) => value.id}
                isLoading={values.isPending}
                rowAs={SortableRow}
              />
            </SavingContext>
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
        <Tutorial {...SORT_TUTORIAL} />
        <AlertDialogHeader>
          <AlertDialogTitle>Sort {label} A–Z?</AlertDialogTitle>
          <AlertDialogDescription data-tour="lookups-sort-effect">
            This replaces the current order. You can still drag values
            afterwards.
          </AlertDialogDescription>
          <TutorialReplayLink
            id={SORT_TUTORIAL.id}
            className="-ml-3 self-start"
          />
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onSort} data-tour="lookups-sort-confirm">
            Sort
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
