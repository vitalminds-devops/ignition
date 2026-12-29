'use client';

import { ChevronsUpDown } from 'lucide-react';
import Link from 'next/link';
import { useRef } from 'react';
import type { JSX } from 'react';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { roleLabels } from '@/features/auth/session';
import type { Session } from '@/features/auth/session';
import { useSignOut } from './use-sign-out';

export function AccountMenu({ session }: { session: Session }): JSX.Element {
  const { user } = session;
  const fullName = user.firstName + ' ' + user.lastName;
  const menuButton = useRef<HTMLButtonElement>(null);
  const signOut = useSignOut(session, menuButton);

  return (
    <>
      {signOut.dialog}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            className="h-11 gap-2 px-2"
            data-tour="account-menu"
          >
            <UserAvatar
              firstName={user.firstName}
              lastName={user.lastName}
              size="sm"
              className="size-7 text-xs"
            />
            <span className="hidden max-w-40 truncate lg:inline">
              {fullName}
            </span>
            <span className="sr-only">Account menu</span>
            <ChevronsUpDown
              aria-hidden
              className="hidden size-3.5 text-muted-foreground sm:block"
            />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-48"
          onCloseAutoFocus={signOut.onCloseAutoFocus}
        >
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            {roleLabels[user.role]}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/profile">Profile settings</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/change-password">Change password</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={signOut.isPending}
            onSelect={signOut.choose}
          >
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
