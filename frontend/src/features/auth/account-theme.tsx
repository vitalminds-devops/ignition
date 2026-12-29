'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { FormSection } from '@/components/forms/form-field';

const systemTheme = '(prefers-color-scheme: dark)';
const themeEvent = 'ignition:appearance';
export const themeOptions = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
] as const;

export type Theme = (typeof themeOptions)[number]['value'];

function storageKey(userId: string) {
  return 'ignition.account.appearance.' + userId;
}

function parseTheme(value?: string | null): Theme {
  return value === 'dark' || value === 'system' ? value : 'light';
}

function getActiveTheme() {
  return parseTheme(document.documentElement.dataset.accountTheme);
}

function applyTheme(theme: Theme, deviceIsDark: boolean) {
  const root = document.documentElement;
  root.dataset.accountTheme = theme;
  root.classList.toggle(
    'dark',
    theme === 'dark' || (theme === 'system' && deviceIsDark),
  );
  window.dispatchEvent(new Event(themeEvent));
}

function subscribe(callback: () => void) {
  window.addEventListener(themeEvent, callback);
  return () => window.removeEventListener(themeEvent, callback);
}

const subscribeToNothing = () => () => {};

export function AccountThemeScript({ userId }: { userId: string }) {
  // The browser runs this script when parsing the document. AccountTheme
  // applies the preference when the route mounts during client navigation.
  const isInitialDocument = useSyncExternalStore(
    subscribeToNothing,
    () => false,
    () => true,
  );
  if (!isInitialDocument) return null;

  const key = JSON.stringify(storageKey(userId)).replaceAll('<', '\\u003c');
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `try {
          const theme = localStorage.getItem(${key});
          document.documentElement.dataset.accountTheme =
            theme === 'dark' || theme === 'system' ? theme : 'light';
          document.documentElement.classList.toggle('dark',
            theme === 'dark' || (theme === 'system' && matchMedia('${systemTheme}').matches));
        } catch {}`,
      }}
    />
  );
}

export function AccountTheme({ userId }: { userId: string }) {
  useLayoutEffect(() => {
    const key = storageKey(userId);
    const media = window.matchMedia(systemTheme);
    const syncSavedTheme = () => {
      let theme: Theme = 'light';
      try {
        theme = parseTheme(window.localStorage.getItem(key));
      } catch {
        // Storage can be disabled by browser settings.
      }
      applyTheme(theme, media.matches);
    };
    const onStorage = (event: StorageEvent) => {
      if (
        event.storageArea === window.localStorage &&
        (event.key === key || event.key === null)
      )
        syncSavedTheme();
    };
    const onDeviceChange = () => applyTheme(getActiveTheme(), media.matches);
    syncSavedTheme();
    window.addEventListener('storage', onStorage);
    media.addEventListener('change', onDeviceChange);
    return () => {
      media.removeEventListener('change', onDeviceChange);
      window.removeEventListener('storage', onStorage);
      delete document.documentElement.dataset.accountTheme;
      document.documentElement.classList.remove('dark');
      window.dispatchEvent(new Event(themeEvent));
    };
  }, [userId]);
  return null;
}

/** The account's theme in this browser, and how to change it. */
export function useTheme(userId: string): {
  theme: Theme;
  setTheme: (value: Theme) => void;
} {
  const theme = useSyncExternalStore(
    subscribe,
    getActiveTheme,
    (): Theme => 'light',
  );

  function setTheme(value: Theme): void {
    try {
      window.localStorage.setItem(storageKey(userId), value);
    } catch {
      // The selected theme still applies to the current session.
    }
    applyTheme(value, window.matchMedia(systemTheme).matches);
  }

  return { theme, setTheme };
}

export function AppearanceSettings({ userId }: { userId: string }) {
  const { theme, setTheme } = useTheme(userId);

  return (
    <FormSection
      title="Appearance"
      description="Choose a theme for your account in this browser."
    >
      <div className="grid grid-cols-3 gap-2">
        {themeOptions.map(({ value, label, Icon }) => (
          <label key={value} className="relative">
            <input
              className="peer sr-only"
              type="radio"
              name="account-theme"
              value={value}
              checked={theme === value}
              onChange={() => setTheme(value)}
            />
            <span className="flex min-h-11 flex-wrap items-center justify-center gap-1.5 rounded-[10px] border border-input px-2 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground peer-checked:border-foreground peer-checked:text-foreground peer-checked:ring-1 peer-checked:ring-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring motion-reduce:transition-none">
              <Icon aria-hidden className="size-4" />
              {label}
            </span>
          </label>
        ))}
      </div>
    </FormSection>
  );
}
