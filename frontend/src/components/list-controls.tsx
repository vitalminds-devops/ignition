'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useId } from 'react';
import type { FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Pagination as PaginationRoot,
  PaginationContent,
  PaginationItem,
} from '@/components/ui/pagination';
import { Button } from '@/components/ui/button';
import type { PageMeta } from '@/lib/api-client';

interface Filter {
  name: string;
  label: string;
  options?: { value: string; label: string }[];
}

const allFilterOptions = 'all';
const optionPrefix = 'option:';

export function FilterBar({ filters }: { filters: Filter[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const filterId = useId();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(current);
    const values = new FormData(event.currentTarget);
    params.delete('page');
    for (const { name, options } of filters) {
      const raw = String(values.get(name) ?? '');
      const value = (
        options
          ? (options.find((option) => optionPrefix + option.value === raw)
              ?.value ?? '')
          : raw
      ).trim();
      if (value) params.set(name, value);
      else params.delete(name);
    }
    router.push(params.size ? pathname + '?' + params : pathname);
  }

  return (
    <form
      key={current.toString()}
      onSubmit={apply}
      className="flex flex-wrap items-end gap-3"
      aria-label="Filters"
    >
      {filters.map(({ name, label, options }) => (
        <div key={name} className="grid gap-1.5">
          <Label htmlFor={filterId + '-' + name}>{label}</Label>
          {options ? (
            <Select
              name={name}
              defaultValue={
                options.some(({ value }) => value === current.get(name))
                  ? optionPrefix + current.get(name)
                  : allFilterOptions
              }
            >
              <SelectTrigger
                id={filterId + '-' + name}
                className="h-10 bg-background"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value={allFilterOptions}>All</SelectItem>
                {options.map(({ value, label: optionLabel }) => (
                  <SelectItem key={value} value={optionPrefix + value}>
                    {optionLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id={filterId + '-' + name}
              className="h-10 bg-background"
              name={name}
              defaultValue={current.get(name) ?? ''}
            />
          )}
        </div>
      ))}
      <Button type="submit" className="h-10">
        Apply filters
      </Button>
    </form>
  );
}

export function Pagination({
  page,
  totalPages,
}: Pick<PageMeta, 'page' | 'totalPages'>) {
  const pathname = usePathname();
  const current = useSearchParams();

  function href(nextPage: number) {
    const params = new URLSearchParams(current);
    params.set('page', String(nextPage));
    return pathname + '?' + params;
  }

  if (totalPages < 2) return null;
  return (
    <PaginationRoot aria-label="Pagination" className="justify-start">
      <PaginationContent className="flex-wrap gap-2">
        {page > 1 && (
          <PaginationItem>
            <Button asChild variant="outline">
              <Link href={href(page - 1)}>Previous</Link>
            </Button>
          </PaginationItem>
        )}
        <PaginationItem
          aria-current="page"
          className="px-2 text-muted-foreground"
        >
          Page {page} of {totalPages}
        </PaginationItem>
        {page < totalPages && (
          <PaginationItem>
            <Button asChild variant="outline">
              <Link href={href(page + 1)}>Next</Link>
            </Button>
          </PaginationItem>
        )}
      </PaginationContent>
    </PaginationRoot>
  );
}
