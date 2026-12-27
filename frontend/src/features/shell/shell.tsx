'use client';

import { AbilityProvider, useAbility } from '@casl/react';
import { useMutation } from '@tanstack/react-query';
import { ChevronsUpDown } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { AppLogoMark } from '@/components/app-logo';
import { PlateSearch } from './plate-search';
import { ReminderBell } from './reminder-bell';
import { clearCachedPages } from '@/features/pwa/service-worker';
import { clearOfflineCopies } from '@/features/outbox/offline-copy';
import {
  countUnsentEntries,
  UnsentEntriesDialog,
} from '@/features/outbox/unsent-entries-dialog';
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
import { TakeATourButton } from '@/features/tutorials/take-a-tour';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { TutorialProvider } from '@/features/tutorials/tutorial-provider';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import type { Session } from '@/features/auth/session';
import { ApiError, getBrowserApi, rememberTokenOwner } from '@/lib/api-client';
import { allowLeaving, askBeforeLeaving } from '@/lib/unsaved-changes';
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
    <nav aria-label="Office navigation" data-tour="navigation">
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

async function leaveToLogin(userId: string): Promise<void> {
  // The next person on this phone must not see this driver's cached pages or
  // saved trip context. Outbox entries stay for this user's next sign-in (AC-43.2).
  await Promise.all([
    clearCachedPages().catch(() => undefined),
    clearOfflineCopies(userId).catch(() => undefined),
  ]);
  allowLeaving();
  window.location.replace(new URL('/login', window.location.origin));
}

function signOutSteps(isDriver: boolean): TutorialStep[] {
  return [
    {
      target: 'account-menu',
      title: 'Sign out of Ignition',
      body: isDriver
        ? 'Sign in again with your username and password. If entries still wait in the Outbox, you’re asked first.'
        : 'Always sign out on a shared computer. Sign in again with your username and password.',
    },
  ];
}

function AccountMenu({ session }: { session: Session }) {
  const { user, csrfToken } = session;
  const fullName = user.firstName + ' ' + user.lastName;
  const [unsentCount, setUnsentCount] = useState<number | null>(null);
  const logout = useMutation({
    mutationFn: () =>
      getBrowserApi().request('/auth/logout', { method: 'POST', csrfToken }),
    onSuccess: () => leaveToLogin(user.id),
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 401) {
        await leaveToLogin(user.id);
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

  async function signOut(): Promise<void> {
    // This can still be canceled or fail, which keeps the form open.
    allowLeaving(false);
    const count =
      user.role === 'DRIVER' ? await countUnsentEntries(user.id) : 0;
    if (count) setUnsentCount(count);
    else logout.mutate();
  }
  const guardedSignOut = useGuardedAction(
    {
      id: 'action:account.sign-out',
      label: 'Sign out',
      steps: signOutSteps(user.role === 'DRIVER'),
      // It's in the header on every page; listing it would turn every page replay into a menu.
      isListed: false,
    },
    () => askBeforeLeaving(() => void signOut()),
  );
  const menuButton = useRef<HTMLButtonElement>(null);
  const isSignOutChosen = useRef(false);

  return (
    <>
      <UnsentEntriesDialog
        count={unsentCount}
        onConfirm={() => {
          setUnsentCount(null);
          logout.mutate();
        }}
        onCancel={() => setUnsentCount(null)}
      />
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
          onCloseAutoFocus={(event) => {
            // Sign out is gone once the menu closes, so the tip points at the menu button.
            if (!isSignOutChosen.current) return;
            isSignOutChosen.current = false;
            event.preventDefault();
            menuButton.current?.focus();
            guardedSignOut({ currentTarget: menuButton.current });
          }}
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
            disabled={logout.isPending}
            onSelect={() => {
              isSignOutChosen.current = true;
            }}
          >
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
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
                tooltip="Ignition dashboard"
                className="group-data-[collapsible=icon]:mx-auto"
              >
                <Link href="/dashboard">
                  <AppLogoMark />
                  <span className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:sr-only">
                    <span className="font-semibold">Ignition</span>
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
            // Same anchor as the sidebar nav: it wins only when the sidebar is a closed sheet.
            data-tour="navigation"
            className="size-11 md:size-8"
            aria-label="Toggle office navigation"
            aria-expanded={isMobile ? openMobile : open}
          />
          <Separator
            orientation="vertical"
            className="mr-1 hidden data-[orientation=vertical]:h-5 sm:block"
          />
          {ability.can('read', 'Vehicle') && (
            <PlateSearch userId={session.user.id} />
          )}
          <div className="ml-auto flex items-center gap-1">
            <TakeATourButton />
            {ability.can('read', 'Reminder') && (
              <ReminderBell count={session.counts.expiringItems} />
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
  // Forms keep the bottom of the screen for their sticky action bar (ui-flows §6).
  const isForm = /\/(new|edit|end)$/.test(pathname);
  return (
    <div className="min-h-svh text-base">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <Button variant="ghost" asChild className="h-11 px-2 text-base">
            <Link href="/m">
              <AppLogoMark className="size-7" /> Ignition
            </Link>
          </Button>
          <div className="flex items-center gap-1">
            <TakeATourButton />
            <AccountMenu session={session} />
          </div>
        </div>
      </header>
      <main
        id="main-content"
        className={cn('mx-auto max-w-lg px-4 pt-6', isForm ? 'pb-0' : 'pb-28')}
        tabIndex={-1}
      >
        {children}
      </main>
      <nav
        hidden={isForm}
        aria-label="Driver navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom)]"
      >
        {/* The 8px inset keeps the tutorial outline around the buttons on screen. */}
        <div className="mx-auto max-w-lg p-2">
          <div className="grid grid-cols-4 gap-1" data-tour="driver-navigation">
            {driverNavigation.map(({ label, href, icon: Icon }) => {
              const isCurrent =
                href === '/m' ? pathname === href : pathname.startsWith(href);
              return (
                <Button
                  key={href}
                  asChild
                  variant="ghost"
                  className={cn(
                    'h-14 flex-col gap-1 px-1 text-xs',
                    isCurrent && 'bg-accent font-semibold',
                  )}
                >
                  <Link
                    href={href}
                    aria-current={isCurrent ? 'page' : undefined}
                  >
                    <Icon aria-hidden className="size-5" />
                    {label}
                  </Link>
                </Button>
              );
            })}
          </div>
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
  // Lets an open form save after the same person signs in again in another tab.
  useEffect(
    () => rememberTokenOwner(session.csrfToken, session.user.id),
    [session.csrfToken, session.user.id],
  );
  return (
    <AbilityProvider value={ability}>
      <SkipLink />
      <TutorialProvider userId={session.user.id}>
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
      </TutorialProvider>
    </AbilityProvider>
  );
}
