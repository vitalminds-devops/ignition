'use client';

import {
  ChevronsUpDown,
  CircleQuestionMark,
  KeyRound,
  LogOut,
  Palette,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import type { JSX, RefObject } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { UserAvatar } from '@/components/user-avatar';
import type { SettingsSection } from '@/features/account-settings/settings-search';
import { themeOptions, useTheme } from '@/features/auth/account-theme';
import { roleLabels } from '@/features/auth/session';
import type { Session } from '@/features/auth/session';
import { useSignOut } from './use-sign-out';

const item = 'min-h-11 gap-3 md:min-h-9';

/** Ctrl/⌘+Shift+, by key position, because Shift changes the character. */
export function isSettingsShortcut(
  event: Pick<KeyboardEvent, 'code' | 'shiftKey' | 'ctrlKey' | 'metaKey'>,
): boolean {
  return (
    event.code === 'Comma' && event.shiftKey && (event.ctrlKey || event.metaKey)
  );
}

/** The office account menu, at the bottom of the sidebar. Drivers have `AccountMenu` in their header. */
export function SidebarAccountMenu({
  session,
  menuButton,
  onOpenSettings,
}: {
  session: Session;
  menuButton: RefObject<HTMLButtonElement | null>;
  onOpenSettings: (section: SettingsSection) => void;
}): JSX.Element {
  const { user } = session;
  const { theme, setTheme } = useTheme(user.id);
  const signOut = useSignOut(session, menuButton);
  const [isOpen, setIsOpen] = useState(false);
  const chosenSection = useRef<SettingsSection | null>(null);
  const role = roleLabels[user.role];

  function choose(section: SettingsSection): void {
    chosenSection.current = section;
  }

  return (
    <SidebarFooter className="border-t">
      {signOut.dialog}
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                ref={menuButton}
                tooltip="Account menu"
                className="h-11 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:p-0! md:h-10"
                data-tour="account-menu"
              >
                <UserAvatar
                  firstName={user.firstName}
                  lastName={user.lastName}
                  size="sm"
                  className="size-7 text-xs *:bg-card group-data-[collapsible=icon]:mx-auto"
                />
                <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">
                  <span className="font-medium">{user.firstName}</span>
                  <span className="text-muted-foreground"> · {role}</span>
                </span>
                <ChevronsUpDown
                  aria-hidden
                  className="text-muted-foreground group-data-[collapsible=icon]:hidden"
                />
                <span className="sr-only">Account menu</span>
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              align="start"
              className="w-72 max-w-[calc(100vw-1rem)] p-1.5"
              onKeyDown={(event) => {
                if (!isSettingsShortcut(event)) return;
                // Handled here, so the shell's own shortcut leaves it alone.
                event.preventDefault();
                choose('account');
                setIsOpen(false);
              }}
              onCloseAutoFocus={(event) => {
                signOut.onCloseAutoFocus(event);
                // The window opens once the menu is gone, so the two don't compete for focus.
                if (!chosenSection.current) return;
                event.preventDefault();
                onOpenSettings(chosenSection.current);
                chosenSection.current = null;
              }}
            >
              <DropdownMenuLabel className="truncate font-mono text-[13px] font-normal text-muted-foreground">
                {user.username}
              </DropdownMenuLabel>
              <div className="flex items-center gap-3 rounded-lg bg-fill p-2.5">
                <UserAvatar
                  firstName={user.firstName}
                  lastName={user.lastName}
                  className="*:bg-card"
                />
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {user.firstName + ' ' + user.lastName}
                  </p>
                  <p className="truncate text-[13px] text-muted-foreground">
                    {user.department
                      ? role + ' · ' + user.department.name
                      : role}
                  </p>
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className={item}
                onSelect={() => choose('account')}
              >
                <Settings aria-hidden />
                Account settings
                <DropdownMenuShortcut className="max-md:hidden">
                  Ctrl+Shift+,
                </DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem
                className={item}
                onSelect={() => choose('access')}
              >
                <ShieldCheck aria-hidden />
                Your access
              </DropdownMenuItem>
              <div className="flex min-h-11 items-center gap-3 pl-2 text-sm md:min-h-9">
                <Palette
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <span aria-hidden>Theme</span>
                <DropdownMenuRadioGroup
                  aria-label="Theme"
                  value={theme}
                  className="ml-auto flex gap-0.5 rounded-lg bg-fill p-0.5"
                >
                  {themeOptions.map(({ value, label, Icon }) => (
                    <DropdownMenuRadioItem
                      key={value}
                      value={value}
                      aria-label={label + ' theme'}
                      title={label}
                      onSelect={(event) => {
                        // Stays open, so the person sees the theme and can try another.
                        event.preventDefault();
                        setTheme(value);
                      }}
                      className="grid h-9 w-10 place-items-center rounded-md p-0 text-muted-foreground focus:bg-fill-hover data-[state=checked]:bg-card data-[state=checked]:text-foreground data-[state=checked]:shadow-surface md:h-7 md:w-8 [&>span:first-child]:hidden"
                    >
                      <Icon aria-hidden />
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </div>
              <DropdownMenuItem
                className={item}
                onSelect={() => choose('help')}
              >
                <CircleQuestionMark aria-hidden />
                Shortcuts and tours
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild className={item}>
                <Link href="/change-password">
                  <KeyRound aria-hidden />
                  Change password
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                className={item}
                disabled={signOut.isPending}
                onSelect={signOut.choose}
              >
                <LogOut aria-hidden />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  );
}
