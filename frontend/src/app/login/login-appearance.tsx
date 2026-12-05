'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import styles from './login.module.css';

const storageKey = 'ignition.login.appearance';
const options = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
] as const;

// Set the route's appearance before its content paints on a full page load.
export function LoginAppearanceScript() {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `try {
          const value = localStorage.getItem(${JSON.stringify(storageKey)});
          if (value === 'light' || value === 'dark') {
            document.currentScript.parentElement.dataset.appearance = value;
          }
        } catch {}`,
      }}
    />
  );
}

export function LoginAppearance() {
  const selector = useRef<HTMLFieldSetElement>(null);

  useLayoutEffect(() => {
    const group = selector.current;
    const surface = group?.closest<HTMLElement>('[data-login-appearance]');
    if (!group || !surface) return;

    // Client navigation can mount the route without executing its inline script.
    try {
      const value = localStorage.getItem(storageKey);
      if (value === 'light' || value === 'dark') {
        surface.dataset.appearance = value;
        const radio = group.querySelector<HTMLInputElement>(
          `[value="${value}"]`,
        );
        if (radio) radio.checked = true;
      }
    } catch {
      // The system preference still works when storage is unavailable.
    }
  }, []);

  return (
    <fieldset
      ref={selector}
      className="flex w-fit items-center gap-0.5 rounded-xl bg-fill p-1 max-lg:rounded-full max-lg:border max-lg:border-border max-lg:bg-background"
    >
      <legend className="sr-only">Appearance</legend>
      {options.map(({ value, label, Icon }) => (
        <label key={value} className="relative cursor-pointer">
          <input
            className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            type="radio"
            name="appearance"
            value={value}
            defaultChecked={value === 'system'}
            onChange={(event) => {
              const surface = event.currentTarget.closest<HTMLElement>(
                '[data-login-appearance]',
              );
              if (surface) {
                if (value === 'system') delete surface.dataset.appearance;
                else surface.dataset.appearance = value;
              }
              try {
                localStorage.setItem(storageKey, value);
              } catch {
                // The choice still applies to this page.
              }
            }}
          />
          <span
            className={cn(
              'flex h-9 items-center justify-center gap-2 rounded-lg border border-transparent px-3 text-xs font-medium text-muted-foreground transition-colors peer-hover:text-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring motion-reduce:transition-none max-lg:h-10 max-lg:w-11 max-lg:rounded-full max-lg:px-0',
              styles.option,
            )}
          >
            <Icon className="size-4 max-lg:size-[1.125rem]" aria-hidden />
            <span className="max-lg:sr-only">{label}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
