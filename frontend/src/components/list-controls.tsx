'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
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

export function FilterBar({ filters }: { filters: Filter[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(current);
    const values = new FormData(event.currentTarget);
    params.delete('page');
    for (const { name } of filters) {
      const value = String(values.get(name) ?? '').trim();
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
        <Label key={name} className="grid gap-1.5">
          {label}
          {options ? (
            <NativeSelect
              className="h-10 bg-background"
              name={name}
              defaultValue={current.get(name) ?? ''}
            >
              <NativeSelectOption value="">All</NativeSelectOption>
              {options.map(({ value, label: optionLabel }) => (
                <NativeSelectOption key={value} value={value}>
                  {optionLabel}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            <Input
              className="h-10 bg-background"
              name={name}
              defaultValue={current.get(name) ?? ''}
            />
          )}
        </Label>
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
