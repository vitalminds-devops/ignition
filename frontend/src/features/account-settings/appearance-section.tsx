'use client';

import type { JSX } from 'react';
import { useSidebar } from '@/components/ui/sidebar';
import { Switch } from '@/components/ui/switch';
import { themeOptions, useTheme } from '@/features/auth/account-theme';
import { cn } from '@/lib/utils';
import { settingId, SettingGroup, SettingRow } from './setting-row';

/** A small drawing of a page. Its colors are fixed: it shows the theme instead of following it. */
function ThemePreview({
  isDark,
  className,
}: {
  isDark: boolean;
  className?: string;
}): JSX.Element {
  const line = cn('h-1 rounded-full', isDark ? 'bg-zinc-600' : 'bg-zinc-300');
  return (
    <span
      aria-hidden
      className={cn(
        'absolute inset-0 flex gap-2 p-2',
        isDark ? 'bg-zinc-950' : 'bg-zinc-100',
        className,
      )}
    >
      <span className="w-1/5 space-y-2 pt-1.5">
        <span className={cn(line, 'block')} />
        <span className={cn(line, 'block w-3/4')} />
        <span className={cn(line, 'block w-5/6')} />
      </span>
      <span
        className={cn(
          'flex-1 space-y-2 rounded-md p-2.5',
          isDark ? 'bg-zinc-800' : 'bg-white',
        )}
      >
        <span
          className={cn(
            'block h-1.5 w-2/5 rounded-full',
            isDark ? 'bg-zinc-100' : 'bg-zinc-900',
          )}
        />
        <span className={cn(line, 'block w-5/6')} />
        <span className={cn(line, 'block w-2/3')} />
      </span>
    </span>
  );
}

export function ThemeSetting({ userId }: { userId: string }): JSX.Element {
  const { theme, setTheme } = useTheme(userId);
  return (
    <section>
      <h3 className="text-base font-semibold">Theme</h3>
      <p className="text-[13px] text-muted-foreground">
        Applies to your account in this browser.
      </p>
      <div
        id={settingId('theme')}
        tabIndex={-1}
        role="radiogroup"
        aria-label="Theme"
        className="mt-4 grid grid-cols-3 gap-2 rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:gap-4"
      >
        {themeOptions.map(({ value, label }) => (
          <label
            key={value}
            className="relative flex flex-col items-center gap-2 font-medium"
          >
            <input
              className="peer sr-only"
              type="radio"
              name="setting-theme"
              value={value}
              checked={theme === value}
              onChange={() => setTheme(value)}
            />
            <span className="relative block h-24 w-full overflow-hidden rounded-xl border border-input peer-checked:border-foreground peer-checked:ring-1 peer-checked:ring-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring sm:h-32">
              <ThemePreview isDark={value === 'dark'} />
              {value === 'system' && (
                <ThemePreview isDark className="[clip-path:inset(0_0_0_50%)]" />
              )}
            </span>
            {label}
          </label>
        ))}
      </div>
    </section>
  );
}

function SidebarSetting(): JSX.Element | null {
  const { isMobile, open, setOpen } = useSidebar();
  const switchId = settingId('sidebar') + '-switch';
  if (isMobile) return null;
  return (
    <SettingGroup title="Sidebar">
      <SettingRow
        id="sidebar"
        label="Collapse the sidebar"
        description="Show only icons, so tables get more room."
        htmlFor={switchId}
      >
        <Switch
          id={switchId}
          checked={!open}
          onCheckedChange={(isCollapsed) => setOpen(!isCollapsed)}
          aria-describedby={settingId('sidebar') + '-hint'}
        />
      </SettingRow>
    </SettingGroup>
  );
}

export function AppearanceSection({
  userId,
  isDriver,
}: {
  userId: string;
  isDriver: boolean;
}): JSX.Element {
  return (
    <>
      <ThemeSetting userId={userId} />
      {!isDriver && <SidebarSetting />}
    </>
  );
}
