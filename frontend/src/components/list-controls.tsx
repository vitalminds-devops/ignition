'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import type { PageMeta } from '@/lib/api-client';

interface Filter {
  name: string;
  label: string;
  options?: { value: string; label: string }[];
}

const control =
  'h-10 rounded-md border border-input bg-card px-3 focus-visible:outline-2 focus-visible:outline-offset-2';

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
        <label key={name} className="grid gap-1 font-medium">
          {label}
          {options ? (
            <select
              className={control}
              name={name}
              defaultValue={current.get(name) ?? ''}
            >
              <option value="">All</option>
              {options.map(({ value, label: optionLabel }) => (
                <option key={value} value={value}>
                  {optionLabel}
                </option>
              ))}
            </select>
          ) : (
            <input
              className={control}
              name={name}
              defaultValue={current.get(name) ?? ''}
            />
          )}
        </label>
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
    <nav aria-label="Pagination" className="flex flex-wrap items-center gap-3">
      {page > 1 && (
        <Button asChild variant="outline">
          <Link href={href(page - 1)}>Previous</Link>
        </Button>
      )}
      <span>
        Page {page} of {totalPages}
      </span>
      {page < totalPages && (
        <Button asChild variant="outline">
          <Link href={href(page + 1)}>Next</Link>
        </Button>
      )}
    </nav>
  );
}
