'use client';

import {
  columnVisibilityFeature,
  flexRender,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import type {
  CellData,
  Column as TanStackColumn,
  ColumnDef as TanStackColumnDef,
  RowData,
  SortingState,
  TableFeatures,
} from '@tanstack/react-table';
import { useMemo } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from './page-states';
import { cn } from '@/lib/utils';

declare module '@tanstack/react-table' {
  /* eslint-disable @typescript-eslint/no-unused-vars -- Match TanStack's generic declaration for merging. */
  interface ColumnMeta<
    TFeatures extends TableFeatures,
    TData extends RowData,
    TValue extends CellData = CellData,
  > {
    /** Classes for the column's header and body cells, e.g. alignment or width. */
    className?: string;
  }
  /* eslint-enable @typescript-eslint/no-unused-vars */
}

const features = tableFeatures({ columnVisibilityFeature, rowSortingFeature });
export type ColumnDef<T extends RowData> = TanStackColumnDef<
  typeof features,
  T
>;
export type DataTableColumn<
  T extends RowData,
  TValue = unknown,
> = TanStackColumn<typeof features, T, TValue>;

const DEFAULT_LOADING_ROWS = 5;
const CELL_CLASS =
  'h-10 whitespace-nowrap bg-card px-4 first:sticky first:left-0 first:z-10';

export interface DataTableRowProps {
  id: string;
  className: string;
  children: ReactNode;
}

function PlainRow({ className, children }: DataTableRowProps) {
  return <TableRow className={className}>{children}</TableRow>;
}

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

function ariaSort<T extends RowData>(
  column: DataTableColumn<T>,
): 'ascending' | 'descending' | 'none' | undefined {
  if (!column.getCanSort()) return undefined;
  const sorted = column.getIsSorted();
  return sorted ? ARIA_SORT[sorted] : 'none';
}

/**
 * TanStack only sorts columns with an accessor. Sorting is server-side, so a
 * display column that opts in gets a placeholder one; its value is never used.
 */
function withSortAccessors<T extends RowData>(
  columns: ColumnDef<T>[],
): ColumnDef<T>[] {
  return columns.map((column) =>
    column.enableSorting &&
    !('accessorKey' in column) &&
    !('accessorFn' in column)
      ? { ...column, accessorFn: () => null }
      : column,
  );
}

/**
 * shadcn's data table: TanStack Table on the shadcn Table, bordered, with a
 * pinned first column. Sorting is server-side: pass `sorting` from the URL and
 * `onSortingChange`; columns opt in with `enableSorting: true` and render a
 * `DataTableColumnHeader`. While `isLoading`, it keeps its header and shows
 * skeleton rows at the real row height so nothing shifts.
 */
export function DataTable<T extends RowData>({
  caption,
  rows,
  columns,
  rowId,
  isLoading = false,
  loadingRows = DEFAULT_LOADING_ROWS,
  sorting = [],
  onSortingChange,
  rowAs: Row = PlainRow,
}: {
  caption: string;
  rows: T[];
  columns: ColumnDef<T>[];
  rowId: (row: T) => string;
  isLoading?: boolean;
  loadingRows?: number;
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  /** Body row component, e.g. a sortable row; gets the row's id. */
  rowAs?: ComponentType<DataTableRowProps>;
}) {
  const tableColumns = useMemo(() => withSortAccessors(columns), [columns]);
  const table = useTable({
    features,
    data: rows,
    columns: tableColumns,
    getRowId: rowId,
    defaultColumn: { enableSorting: false },
    manualSorting: true,
    enableSortingRemoval: false,
    state: { sorting },
    onSortingChange: (updater) =>
      onSortingChange?.(
        typeof updater === 'function' ? updater(sorting) : updater,
      ),
  });
  if (!isLoading && !rows.length)
    return <EmptyState title="No records found" />;
  const headers = table.getHeaderGroups();

  return (
    <Table
      className="text-left"
      aria-busy={isLoading || undefined}
      containerProps={{
        className:
          'rounded-lg border bg-card shadow-surface focus-visible:outline-2 focus-visible:outline-offset-2',
        tabIndex: 0,
        role: 'region',
        'aria-label': caption,
      }}
    >
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        {headers.map((group) => (
          <TableRow key={group.id} className="border-b hover:bg-transparent">
            {group.headers.map((header) => (
              <TableHead
                key={header.id}
                colSpan={header.colSpan}
                scope={header.colSpan > 1 ? 'colgroup' : 'col'}
                aria-sort={ariaSort(header.column)}
                className={cn(
                  CELL_CLASS,
                  'bg-muted font-medium text-muted-foreground',
                  header.column.columnDef.meta?.className,
                )}
              >
                {!header.isPlaceholder &&
                  flexRender(
                    header.column.columnDef.header,
                    header.getContext(),
                  )}
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {isLoading
          ? Array.from({ length: loadingRows }, (_, index) => (
              <TableRow key={index} className="border-b last:border-b-0">
                {table.getVisibleLeafColumns().map((column) => (
                  <TableCell key={column.id} className={CELL_CLASS}>
                    <Skeleton className="h-3 w-20" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          : table.getRowModel().rows.map((row) => (
              <Row
                key={row.id}
                id={row.id}
                className="group/row border-b last:border-b-0 hover:bg-transparent"
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={cn(
                      CELL_CLASS,
                      'transition-colors duration-150 group-hover/row:bg-muted',
                      cell.column.columnDef.meta?.className,
                    )}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </Row>
            ))}
      </TableBody>
    </Table>
  );
}
