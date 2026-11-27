'use client';

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import type { ColumnDef } from '@tanstack/react-table';
import { EmptyState } from './page-states';

export function DataTable<T>({
  caption,
  rows,
  columns,
  rowId,
}: {
  caption: string;
  rows: T[];
  columns: ColumnDef<T>[];
  rowId: (row: T) => string;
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
    <div
      className="overflow-x-auto rounded-lg border bg-card"
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table className="w-full text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b">
              {group.headers.map((header) => (
                <th
                  key={header.id}
                  colSpan={header.colSpan}
                  scope={header.colSpan > 1 ? 'colgroup' : 'col'}
                  className="h-10 whitespace-nowrap bg-card px-4 font-semibold first:sticky first:left-0"
                >
                  {!header.isPlaceholder &&
                    flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="border-b last:border-b-0">
              {row.getVisibleCells().map((cell) => (
                <td
                  key={cell.id}
                  className="h-10 whitespace-nowrap bg-card px-4 first:sticky first:left-0"
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
