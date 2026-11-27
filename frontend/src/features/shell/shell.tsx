'use client';

import { AbilityProvider, useAbility } from '@casl/react';
import { useMutation } from '@tanstack/react-query';
import { Bell, ChevronsUpDown, Search, Truck, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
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

export function OfficeNavigation({
  counts,
  pathname,
}: {
  counts: Session['counts'];
  pathname: string;
}) {
  const ability = useAbility<ReturnType<typeof createAbility>>();
  const { setOpenMobile } = useSidebar();
  return (
    <nav aria-label="Office navigation">
      {officeNavigation.map(({ label, items }) => {
        const visible = items.filter((item) => canOpen(ability, item));
        if (!visible.length) return null;
        return (
          <SidebarGroup key={label} className="py-1">
            <SidebarGroupLabel className="md:h-6">{label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="md:gap-0.5">
                {visible.map(
                  ({ href, label: itemLabel, count, icon: Icon }) => {
                    const active = pathname === href;
                    return (
                      <SidebarMenuItem key={href}>
                        <SidebarMenuButton
                          asChild
                          isActive={active}
                          tooltip={itemLabel}
                          className="h-11 group-data-[collapsible=icon]:mx-auto md:h-8"
                        >
                          <Link
                            href={href}
                            prefetch={false}
                            onClick={() => setOpenMobile(false)}
                            aria-current={active ? 'page' : undefined}
                            aria-label={
                              count
                                ? itemLabel + ', ' + counts[count]
                                : itemLabel
                            }
                          >
                            <Icon aria-hidden />
                            <span className="group-data-[collapsible=icon]:sr-only">
                              {itemLabel}
                            </span>
                          </Link>
                        </SidebarMenuButton>
                        {count && (
                          <SidebarMenuBadge aria-hidden className="top-2">
                            {counts[count]}
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuItem>
                    );
                  },
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        );
      })}
    </nav>
  );
}

function AccountMenu({ session }: { session: Session }) {
  const { user, csrfToken } = session;
  const fullName = user.firstName + ' ' + user.lastName;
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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-11 gap-2 px-2">
          <span
            aria-hidden
            className="grid size-7 place-items-center rounded-md bg-muted text-xs font-semibold"
          >
            <UserRound className="size-4" />
          </span>
          <span className="hidden max-w-40 truncate sm:inline">{fullName}</span>
          <span className="sr-only">Account menu</span>
          <ChevronsUpDown
            aria-hidden
            className="hidden size-3.5 text-muted-foreground sm:block"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          {roleLabels[user.role]}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile">Profile</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/change-password">Change password</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={logout.isPending}
          onSelect={() => logout.mutate()}
        >
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SkipLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:m-2 focus:rounded focus:bg-card focus:p-3"
    >
      Skip to content
    </a>
  );
}

function OfficeShell({
  session,
  pathname,
  children,
}: {
  session: Session;
  pathname: string;
  children: ReactNode;
}) {
  const ability = useAbility<ReturnType<typeof createAbility>>();
  const { isMobile, open, openMobile } = useSidebar();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Sidebar
        collapsible="icon"
        variant="inset"
        onMobileCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      >
        <SidebarHeader className="p-2 [[data-mobile=true]_&]:pr-12">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                asChild
                tooltip="VMS dashboard"
                className="group-data-[collapsible=icon]:mx-auto"
              >
                <Link href="/dashboard">
                  <span className="grid size-8 shrink-0 place-items-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
                    <Truck aria-hidden className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:sr-only">
                    <span className="font-semibold">VMS</span>
                    <span className="truncate text-xs text-muted-foreground">
                      Vehicle Management System
                    </span>
                  </span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent className="group-data-[collapsible=icon]:overflow-y-auto group-data-[collapsible=icon]:overflow-x-hidden">
          <OfficeNavigation counts={session.counts} pathname={pathname} />
        </SidebarContent>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="min-w-0 border-border md:peer-data-[variant=inset]:border md:peer-data-[variant=inset]:shadow-none">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 sm:px-5 md:rounded-t-xl">
          <SidebarTrigger
            ref={trigger}
            className="size-11 md:size-8"
            aria-label="Toggle office navigation"
            aria-expanded={isMobile ? openMobile : open}
          />
          <Separator
            orientation="vertical"
            className="mr-1 hidden data-[orientation=vertical]:h-5 sm:block"
          />
          <Button
            variant="outline"
            disabled
            className="hidden sm:inline-flex"
            aria-label="Search by plate (unavailable)"
          >
            <Search aria-hidden /> Search by plate
          </Button>
          <div className="ml-auto flex items-center gap-1">
            {ability.can('read', 'Reminder') && (
              <Button asChild variant="ghost" className="h-11">
                <Link
                  href="/expiring"
                  aria-label={
                    'Reminders, ' +
                    session.counts.expiringItems +
                    ' expiring items'
                  }
                >
                  <Bell aria-hidden />
                  <Badge variant="secondary" aria-hidden>
                    {session.counts.expiringItems}
                  </Badge>
                </Link>
              </Button>
            )}
            <AccountMenu session={session} />
          </div>
        </header>
        <div
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          {children}
        </div>
      </SidebarInset>
    </>
  );
}

function DriverShell({
  session,
  pathname,
  children,
}: {
  session: Session;
  pathname: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-svh text-base">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <Button variant="ghost" asChild className="h-11 px-2 text-base">
            <Link href="/m">
              <Truck aria-hidden /> VMS
            </Link>
          </Button>
          <AccountMenu session={session} />
        </div>
      </header>
      <main
        id="main-content"
        className="mx-auto max-w-lg px-4 pt-6 pb-28"
        tabIndex={-1}
      >
        {children}
      </main>
      <nav
        aria-label="Driver navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 gap-1 p-1.5">
          {driverNavigation.map(({ label, href, icon: Icon }) => (
            <Button
              key={href}
              asChild
              variant="ghost"
              className={cn(
                'h-14 flex-col gap-1 px-1 text-xs',
                pathname === href && 'bg-accent font-semibold',
              )}
            >
              <Link
                href={href}
                aria-current={pathname === href ? 'page' : undefined}
              >
                <Icon aria-hidden className="size-5" />
                {label}
              </Link>
            </Button>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function AuthenticatedShell({
  children,
  session,
}: {
  children: ReactNode;
  session: Session;
}) {
  const ability = useMemo(() => createAbility(session.rules), [session.rules]);
  const pathname = usePathname();
  return (
    <AbilityProvider value={ability}>
      <SkipLink />
      {session.user.role === 'DRIVER' ? (
        <DriverShell session={session} pathname={pathname}>
          {children}
        </DriverShell>
      ) : (
        <SidebarProvider>
          <OfficeShell session={session} pathname={pathname}>
            {children}
          </OfficeShell>
        </SidebarProvider>
      )}
    </AbilityProvider>
  );
}
