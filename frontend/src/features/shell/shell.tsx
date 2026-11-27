'use client';

import { AbilityProvider, useAbility } from '@casl/react';
import { useMutation } from '@tanstack/react-query';
import { Bell, Menu, PanelLeft, Search, UserRound, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Dialog, DropdownMenu } from 'radix-ui';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { roleLabels } from '@/features/auth/session';
import type { Session } from '@/features/auth/session';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  canOpen,
  createAbility,
  driverNavigation,
  officeNavigation,
} from './navigation';

const menuItem =
  'block w-full cursor-pointer rounded px-3 py-2 text-left outline-none data-[highlighted]:bg-accent';

export function OfficeNavigation({
  counts,
  pathname,
  onNavigate,
}: {
  counts: Session['counts'];
  pathname: string;
  onNavigate?: () => void;
}) {
  const ability = useAbility<ReturnType<typeof createAbility>>();
  return (
    <nav aria-label="Office navigation" className="space-y-5 px-3">
      {officeNavigation.map(({ label, items }) => {
        const visible = items.filter((item) => canOpen(ability, item));
        if (!visible.length) return null;
        return (
          <div key={label}>
            <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {label}
            </p>
            <ul>
              {visible.map(({ href, label: itemLabel, count }) => (
                <li key={href}>
                  <Link
                    href={href}
                    prefetch={false}
                    onClick={onNavigate}
                    aria-current={pathname === href ? 'page' : undefined}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-md px-3 py-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2',
                      pathname === href && 'bg-accent font-semibold',
                    )}
                  >
                    {itemLabel}
                    {count && (
                      <span className="text-muted-foreground">
                        {counts[count]}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function AccountMenu({ session }: { session: Session }) {
  const { user, csrfToken } = session;
  const logout = useMutation({
    mutationFn: () =>
      getBrowserApi().request('/auth/logout', { method: 'POST', csrfToken }),
    onSuccess: () =>
      window.location.replace(new URL('/login', window.location.origin)),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace(new URL('/login', window.location.origin));
        return;
      }
      toast.error('Unable to sign out.', {
        description:
          error instanceof ApiError && error.requestId
            ? 'Request ID ' + error.requestId
            : undefined,
      });
    },
  });
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" className="h-11">
          <UserRound aria-hidden />
          <span className="hidden max-w-40 truncate sm:inline">
            {user.firstName} {user.lastName}
          </span>
          <span className="sr-only">Account menu</span>
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-48 rounded-md border bg-card p-1 shadow-md"
        >
          <DropdownMenu.Label className="px-3 py-2 text-xs font-medium text-muted-foreground">
            {roleLabels[user.role]}
          </DropdownMenu.Label>
          <DropdownMenu.Item asChild>
            <Link className={menuItem} href="/profile">
              Profile
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild>
            <Link className={menuItem} href="/change-password">
              Change password
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={menuItem}
            disabled={logout.isPending}
            onSelect={() => logout.mutate()}
          >
            Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function AuthenticatedShell({
  children,
  session,
}: {
  children: ReactNode;
  session: Session;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const ability = useMemo(() => createAbility(session.rules), [session.rules]);
  const pathname = usePathname();
  const driver = session.user.role === 'DRIVER';
  return (
    <AbilityProvider value={ability}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-card focus:p-3"
      >
        Skip to content
      </a>
      <div className={cn('flex min-h-screen', driver && 'text-base')}>
        {!driver && !collapsed && (
          <aside
            id="office-sidebar"
            className="hidden w-60 shrink-0 border-r bg-sidebar lg:block"
          >
            <Link
              href="/dashboard"
              className="mx-6 my-5 inline-block text-xl font-semibold tracking-tight"
            >
              VMS
            </Link>
            <OfficeNavigation counts={session.counts} pathname={pathname} />
          </aside>
        )}
        <div className="min-w-0 flex-1">
          <header className="flex min-h-16 items-center gap-2 border-b bg-card px-4 sm:px-6">
            {driver ? (
              <Link
                href="/m"
                className="mr-auto text-xl font-semibold tracking-tight"
              >
                VMS
              </Link>
            ) : (
              <>
                <Dialog.Root open={drawer} onOpenChange={setDrawer}>
                  <Dialog.Trigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11 lg:hidden"
                      aria-label="Open navigation"
                    >
                      <Menu aria-hidden />
                    </Button>
                  </Dialog.Trigger>
                  <Dialog.Portal>
                    <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30" />
                    <Dialog.Content
                      className="fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto border-r bg-card pb-6"
                      aria-describedby={undefined}
                    >
                      <div className="flex items-center justify-between px-6 py-3">
                        <Dialog.Title className="text-xl font-semibold">
                          VMS
                        </Dialog.Title>
                        <Dialog.Close asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Close navigation"
                          >
                            <X aria-hidden />
                          </Button>
                        </Dialog.Close>
                      </div>
                      <OfficeNavigation
                        counts={session.counts}
                        pathname={pathname}
                        onNavigate={() => setDrawer(false)}
                      />
                    </Dialog.Content>
                  </Dialog.Portal>
                </Dialog.Root>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="hidden lg:inline-flex"
                  aria-expanded={!collapsed}
                  aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
                  onClick={() => setCollapsed(!collapsed)}
                >
                  <PanelLeft aria-hidden />
                </Button>
                <div
                  aria-label="Plate search unavailable"
                  className="mr-auto hidden items-center gap-2 rounded-md border px-3 py-2 text-muted-foreground sm:flex"
                >
                  <Search size={16} aria-hidden /> Search by plate
                </div>
                <div className="grow sm:hidden" />
                <Button asChild variant="ghost" className="h-11">
                  <Link
                    href="/expiring"
                    aria-label={`Reminders, ${session.counts.expiringItems} expiring items`}
                  >
                    <Bell aria-hidden />
                    <span>{session.counts.expiringItems}</span>
                  </Link>
                </Button>
              </>
            )}
            <AccountMenu session={session} />
          </header>
          <main
            id="main-content"
            className={cn(
              'mx-auto max-w-7xl p-4 sm:p-6 lg:p-8',
              driver && 'max-w-lg pb-28',
            )}
            tabIndex={-1}
          >
            {children}
          </main>
          {driver && (
            <nav
              aria-label="Driver navigation"
              className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-card pb-[env(safe-area-inset-bottom)]"
            >
              {driverNavigation.map(({ label, href }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={pathname === href ? 'page' : undefined}
                  className={cn(
                    'grid min-h-14 place-items-center px-1 text-center text-sm focus-visible:outline-2 focus-visible:-outline-offset-2',
                    pathname === href && 'bg-accent font-semibold',
                  )}
                >
                  {label}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </div>
    </AbilityProvider>
  );
}
