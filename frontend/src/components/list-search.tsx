'use client';

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { JSX, Ref } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export const LIST_SEARCH_DELAY_MS = 300;

/**
 * A list page's search field. Searches as the user types, once typing stops,
 * and at once on Enter. `value` is the page's current `?q=`.
 */
export function ListSearch({
  value,
  onSearch,
  label,
  placeholder,
  maxLength,
  className,
  ref,
}: {
  value: string;
  onSearch: (q: string) => void;
  label: string;
  placeholder: string;
  maxLength?: number;
  className?: string;
  ref?: Ref<HTMLInputElement>;
}): JSX.Element {
  const [text, setText] = useState(value);
  const [sent, setSent] = useState(value);
  const [seen, setSeen] = useState(value);
  // A ?q= this field didn't send (Clear filters, Back) replaces what's typed.
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) {
      setText(value);
      setSent(value);
    }
  }

  useEffect(() => {
    const q = text.trim();
    if (q === sent) return;
    const timer = setTimeout(() => {
      setSent(q);
      onSearch(q);
    }, LIST_SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, sent, onSearch]);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const q = text.trim();
        if (q === sent) return;
        setSent(q);
        onSearch(q);
      }}
      className={cn('relative w-full sm:w-72', className)}
    >
      <Input
        ref={ref}
        name="q"
        aria-label={label}
        placeholder={placeholder}
        maxLength={maxLength}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="h-9 pr-10 sm:h-9"
      />
      <Button
        type="submit"
        variant="ghost"
        size="icon-sm"
        aria-label="Search"
        className="absolute top-1/2 right-1 size-7 -translate-y-1/2 active:-translate-y-1/2"
      >
        <Search aria-hidden />
      </Button>
    </form>
  );
}
