'use client';

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import type { ColumnDef } from '@tanstack/react-table';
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

export function DataTable<T>({
  caption,
  rows,
  columns,
  rowId,
  striped = false,
}: {
  caption: string;
  rows: T[];
  columns: ColumnDef<T>[];
  rowId: (row: T) => string;
  striped?: boolean;
}) {
  // TanStack Table v8 returns methods read directly during render.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns,
    getRowId: rowId,
    getCoreRowModel: getCoreRowModel(),
  });
  if (!rows.length) return <EmptyState title="No records found" />;

  return (
    <Table
      className="text-left"
      containerProps={{
        className: cn(
          'rounded-lg border bg-card focus-visible:outline-2 focus-visible:outline-offset-2',
          striped && 'rounded-xl',
        ),
        tabIndex: 0,
        role: 'region',
        'aria-label': caption,
      }}
    >
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id} className="border-b">
            {group.headers.map((header) => (
              <TableHead
                key={header.id}
                colSpan={header.colSpan}
                scope={header.colSpan > 1 ? 'colgroup' : 'col'}
                className={cn(
                  'h-10 whitespace-nowrap bg-card px-4 font-semibold first:sticky first:left-0 first:z-10',
                  striped && 'bg-muted',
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
        {table.getRowModel().rows.map((row) => (
          <TableRow
            key={row.id}
            className={cn(
              'border-b last:border-b-0',
              striped && 'bg-card even:bg-muted/35 hover:bg-muted/65',
            )}
          >
            {row.getVisibleCells().map((cell) => (
              <TableCell
                key={cell.id}
                className={cn(
                  'h-10 whitespace-nowrap bg-card px-4 first:sticky first:left-0 first:z-10',
                  striped && 'h-13 bg-inherit',
                )}
              >
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
