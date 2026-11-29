'use client';

import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { PageMeta } from '@/lib/api-client';

/**
 * shadcn's data-table pagination for server-paged lists: rows per page, the
 * current page, and first, previous, next, and last page buttons.
 */
export function DataTablePagination({
  page,
  pageSizes,
  label,
  onPageChange,
  onPageSizeChange,
}: {
  page: PageMeta;
  pageSizes: readonly number[];
  /** Names the navigation landmark, e.g. "User pages". */
  label: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}) {
  const pageSizeId = useId();
  const totalPages = Math.max(1, page.totalPages);
  const isFirst = page.page <= 1;
  const isLast = page.page >= totalPages;
  const controls = [
    { label: 'First page', icon: ChevronsLeft, target: 1, disabled: isFirst },
    {
      label: 'Previous page',
      icon: ChevronLeft,
      target: Math.min(page.page - 1, totalPages),
      disabled: isFirst,
    },
    {
      label: 'Next page',
      icon: ChevronRight,
      target: page.page + 1,
      disabled: isLast,
    },
    {
      label: 'Last page',
      icon: ChevronsRight,
      target: totalPages,
      disabled: isLast,
    },
  ];
  return (
    <nav
      aria-label={label}
      className="flex flex-wrap items-center justify-end gap-x-6 gap-y-3"
    >
      <div className="flex items-center gap-2">
        <Label htmlFor={pageSizeId} className="whitespace-nowrap">
          Rows per page
        </Label>
        <Select
          value={String(page.pageSize)}
          onValueChange={(value) => onPageSizeChange(Number(value))}
        >
          <SelectTrigger id={pageSizeId} size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {pageSizes.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p
        aria-current="page"
        className="text-sm whitespace-nowrap text-muted-foreground"
      >
        Page {page.page} of {totalPages}
      </p>
      <ButtonGroup aria-label="Pages">
        {controls.map(({ label: name, icon: Icon, target, disabled }) => (
          <Button
            key={name}
            variant="outline"
            size="icon-sm"
            aria-label={name}
            title={name}
            disabled={disabled}
            onClick={() => onPageChange(target)}
          >
            <Icon aria-hidden />
          </Button>
        ))}
      </ButtonGroup>
    </nav>
  );
}
