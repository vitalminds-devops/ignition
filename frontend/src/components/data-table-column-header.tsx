'use client';

import type { DataTableColumn } from './data-table';
import type { RowData } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

const SORT_ICONS = { asc: ArrowUp, desc: ArrowDown } as const;

/**
 * shadcn's data-table column header: a menu that sorts the column ascending or
 * descending. Columns that can't sort render their title as plain text.
 */
export function DataTableColumnHeader<TData extends RowData, TValue>({
  column,
  title,
  className,
}: {
  column: DataTableColumn<TData, TValue>;
  title: string;
  className?: string;
}) {
  if (!column.getCanSort()) return <span className={className}>{title}</span>;
  const sorted = column.getIsSorted();
  const SortIcon = sorted ? SORT_ICONS[sorted] : ChevronsUpDown;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            '-ml-3 h-8 font-medium text-muted-foreground data-[state=open]:bg-fill',
            className,
          )}
        >
          {title}
          <SortIcon aria-hidden className={cn(!sorted && 'opacity-60')} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => column.toggleSorting(false)}>
          <ArrowUp aria-hidden /> Ascending
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => column.toggleSorting(true)}>
          <ArrowDown aria-hidden /> Descending
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
