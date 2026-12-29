'use client';

import { AbilityProvider, useAbility } from '@casl/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useEffectEvent, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { AppLogoMark } from '@/components/app-logo';
import { AccountMenu, isSettingsShortcut } from './account-menu';
import { PlateSearch } from './plate-search';
import { ReminderBell } from './reminder-bell';
import { SidebarAccountMenu } from './sidebar-account-menu';
import { AccountSettingsDialog } from '@/features/account-settings/account-settings-dialog';
import type { SettingsSection } from '@/features/account-settings/settings-search';
import { useAccountSettings } from '@/features/account-settings/use-account-settings';
import { Button } from '@/components/ui/button';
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
import { UserAvatar } from '@/components/user-avatar';
import { DriverUserProvider } from '@/features/outbox/driver-user';
import { TakeATourButton } from '@/features/tutorials/take-a-tour';
import { TutorialProvider } from '@/features/tutorials/tutorial-provider';
import type { Session } from '@/features/auth/session';
import { rememberTokenOwner } from '@/lib/api-client';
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

const OPEN_LAYER =
  '[data-state="open"]:is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"])';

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
  const { isMobile, open, openMobile, setOpenMobile } = useSidebar();
  const trigger = useRef<HTMLButtonElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  /** What had focus when the shortcut opened settings. */
  const shortcutOrigin = useRef<Element | null>(null);
  const settings = useAccountSettings(pathname);

  function openSettings(section: SettingsSection): void {
    shortcutOrigin.current = null;
    setOpenMobile(false);
    settings.open(section);
  }

  const openOnShortcut = useEffectEvent((event: KeyboardEvent): void => {
    if (event.defaultPrevented || !isSettingsShortcut(event)) return;
    event.preventDefault();
    if (document.querySelector(OPEN_LAYER)) return;
    shortcutOrigin.current = document.activeElement;
    settings.open('account');
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => openOnShortcut(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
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
        <SidebarAccountMenu
          session={session}
          menuButton={accountButton}
          onOpenSettings={openSettings}
        />
        <SidebarRail />
      </Sidebar>
      {/* Outside the sidebar, which unmounts its phone Sheet when it closes. */}
      <AccountSettingsDialog
        session={session}
        isOpen={settings.isOpen}
        section={settings.section}
        onSectionChange={settings.setSection}
        onClose={settings.close}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const origin = shortcutOrigin.current;
          if (
            origin instanceof HTMLElement &&
            origin.isConnected &&
            origin !== document.body
          )
            origin.focus();
          else (isMobile ? trigger : accountButton).current?.focus();
        }}
      />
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
            <PlateSearch
              userId={session.user.id}
              isShortcutOff={settings.isOpen}
            />
          )}
          <div className="ml-auto flex items-center gap-1">
            <TakeATourButton />
            {ability.can('read', 'Reminder') && (
              <ReminderBell count={session.counts.expiringItems} />
            )}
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
  const accountButton = useRef<HTMLButtonElement>(null);
  const settings = useAccountSettings(pathname);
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
            <AccountMenu
              session={session}
              menuButton={accountButton}
              side="bottom"
              align="end"
              onOpenSettings={settings.open}
            >
              <Button
                ref={accountButton}
                variant="ghost"
                className="size-11 p-0"
                data-tour="account-menu"
              >
                <UserAvatar
                  firstName={session.user.firstName}
                  lastName={session.user.lastName}
                  size="sm"
                  className="size-7 text-xs"
                />
                <span className="sr-only">Account menu</span>
              </Button>
            </AccountMenu>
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
      <AccountSettingsDialog
        session={session}
        isOpen={settings.isOpen}
        section={settings.section}
        onSectionChange={settings.setSection}
        onClose={settings.close}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          accountButton.current?.focus();
        }}
      />
    </div>
  );
}

export function AuthenticatedShell({
  children,
  session,
  defaultSidebarOpen = true,
}: {
  children: ReactNode;
  session: Session;
  defaultSidebarOpen?: boolean;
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
          <DriverUserProvider userId={session.user.id}>
            <DriverShell session={session} pathname={pathname}>
              {children}
            </DriverShell>
          </DriverUserProvider>
        ) : (
          <SidebarProvider defaultOpen={defaultSidebarOpen}>
            <OfficeShell session={session} pathname={pathname}>
              {children}
            </OfficeShell>
          </SidebarProvider>
        )}
      </TutorialProvider>
    </AbilityProvider>
  );
}
