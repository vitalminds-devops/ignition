'use client';

import { ChevronsUpDown } from 'lucide-react';
import type { JSX, RefObject } from 'react';
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { UserAvatar } from '@/components/user-avatar';
import type { SettingsSection } from '@/features/account-settings/settings-search';
import { roleLabels } from '@/features/auth/session';
import type { Session } from '@/features/auth/session';
import { AccountMenu } from './account-menu';

/** The office account button, at the bottom of the sidebar. Drivers have theirs in the header. */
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
  const role = roleLabels[user.role];
  return (
    <SidebarFooter className="border-t">
      <SidebarMenu>
        <SidebarMenuItem>
          <AccountMenu
            session={session}
            menuButton={menuButton}
            side="top"
            align="start"
            onOpenSettings={onOpenSettings}
          >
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
          </AccountMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  );
}
