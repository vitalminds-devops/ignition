'use client';

import { useAbility } from '@casl/react';
import {
  Keyboard,
  Palette,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import type { JSX } from 'react';
import { flushSync } from 'react-dom';
import { UnsavedChanges } from '@/components/forms/unsaved-changes';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useProfileForm } from '@/features/auth/account-forms';
import type { Session } from '@/features/auth/session';
import { useIsMobile } from '@/hooks/use-mobile';
import type { createAbility } from '@/features/shell/navigation';
import { AccessSection } from './access-section';
import { AccountSection } from './account-section';
import { AppearanceSection } from './appearance-section';
import { HelpSection } from './help-section';
import { settingId } from './setting-row';
import {
  driverSectionLabels,
  findSettings,
  listSettings,
  sectionLabels,
} from './settings-search';
import type { Setting, SettingsSection } from './settings-search';

const FORM_ID = 'setting-profile-form';
const SECTIONS = [
  { value: 'account', Icon: UserRound },
  { value: 'access', Icon: ShieldCheck },
  { value: 'appearance', Icon: Palette },
  { value: 'help', Icon: Keyboard },
] as const;
const panel =
  'h-full space-y-10 overflow-y-auto px-4 py-5 data-[state=inactive]:hidden sm:px-6';

interface SettingsWindowProps {
  session: Session;
  section: SettingsSection;
  onSectionChange: (section: SettingsSection) => void;
}

/** A person's own settings, over the page they are on (ui-flows, Account settings). */
export function AccountSettingsDialog({
  isOpen,
  onClose,
  onCloseAutoFocus,
  ...props
}: SettingsWindowProps & {
  isOpen: boolean;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}): JSX.Element {
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        size="xl"
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={(event) => {
          // The first Escape only clears the search.
          const { target } = event;
          if (
            target instanceof HTMLInputElement &&
            target.type === 'search' &&
            target.value
          )
            event.preventDefault();
        }}
        className="h-[min(47.5rem,calc(100svh-2rem))] max-sm:h-svh max-sm:max-h-none max-sm:max-w-none max-sm:rounded-none max-sm:border-0"
      >
        <DialogHeader className="border-b px-5 py-4.5">
          <DialogTitle>Account settings</DialogTitle>
        </DialogHeader>
        {/* Unmounts on close, so a discarded draft is gone. */}
        <SettingsWindow {...props} />
      </DialogContent>
    </Dialog>
  );
}

function SettingsWindow({
  session,
  section,
  onSectionChange,
}: SettingsWindowProps): JSX.Element {
  const ability = useAbility<ReturnType<typeof createAbility>>();
  // Not useSidebar: the Driver pages have no sidebar.
  const isMobile = useIsMobile();
  const isDriver = session.user.role === 'DRIVER';
  const labels = isDriver ? driverSectionLabels : sectionLabels;
  const [query, setQuery] = useState('');
  // Synchronous, because a field or row can only take focus once it shows.
  const showSection = (next: SettingsSection): void =>
    flushSync(() => {
      setQuery('');
      onSectionChange(next);
    });
  const { form, save } = useProfileForm(session, () => showSection('account'));
  const { errors, isDirty } = form.formState;
  const isSearching = !!query.trim();

  function openSetting(setting: Setting): void {
    showSection(setting.section);
    const row = document.getElementById(settingId(setting.id));
    row?.scrollIntoView({ block: 'center' });
    row?.focus({ preventScroll: true });
  }

  return (
    <>
      <Tabs
        value={section}
        onValueChange={(value) => {
          const next = SECTIONS.find((item) => item.value === value);
          if (next) showSection(next.value);
        }}
        orientation={isMobile ? 'horizontal' : 'vertical'}
        className="min-h-0 flex-1 gap-0 md:flex-row"
      >
        <div className="shrink-0 space-y-3 border-b bg-sidebar p-3 md:w-56 md:border-r md:border-b-0">
          <InputGroup>
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setQuery('');
              }}
              placeholder="Search"
              aria-label="Search settings"
              maxLength={50}
              autoComplete="off"
            />
          </InputGroup>
          <TabsList
            aria-label="Account settings sections"
            className="gap-1 shadow-none md:flex-col md:items-stretch"
          >
            {SECTIONS.map(({ value, Icon }) => (
              <TabsTrigger
                key={value}
                value={value}
                // Opens the section again from search results, too.
                onClick={() => setQuery('')}
                className="h-11 gap-2.5 rounded-lg border border-transparent px-2.5 hover:bg-fill-hover focus-visible:ring-inset data-[state=active]:border-border data-[state=active]:bg-card md:h-9 md:justify-start"
              >
                {/* Hidden on phones, so a Driver's four sections fit side by side. */}
                <Icon aria-hidden className="size-4 max-sm:hidden" />
                {labels[value]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {isSearching && (
            <SearchResults
              results={findSettings(
                query,
                listSettings(ability, isMobile, isDriver),
                labels,
              )}
              labels={labels}
              onSelect={openSetting}
            />
          )}
          <div hidden={isSearching} className="min-h-0 flex-1">
            {/* Always mounted: its fields take focus when a save from another section fails. */}
            <TabsContent value="account" forceMount className={panel}>
              <form
                id={FORM_ID}
                noValidate
                className="space-y-10"
                onSubmit={form.handleSubmit(
                  (values) => {
                    if (isDirty && !save.isPending) save.mutate(values);
                  },
                  () => showSection('account'),
                )}
              >
                <AccountSection
                  session={session}
                  form={form}
                  isSaving={save.isPending}
                />
              </form>
            </TabsContent>
            <TabsContent value="access" className={panel}>
              <AccessSection isDriver={isDriver} />
            </TabsContent>
            <TabsContent value="appearance" className={panel}>
              <AppearanceSection userId={session.user.id} isDriver={isDriver} />
            </TabsContent>
            <TabsContent value="help" className={panel}>
              <HelpSection userId={session.user.id} isDriver={isDriver} />
            </TabsContent>
          </div>
          {isDirty && (
            <div className="flex shrink-0 items-center gap-2 border-t bg-muted px-4 py-3 sm:px-6">
              {/* Here and not above the fields, where it can be scrolled out of view. */}
              {errors.root ? (
                <span role="alert" className="mr-auto text-destructive">
                  {errors.root.message}
                </span>
              ) : (
                <span role="status" className="mr-auto text-muted-foreground">
                  Unsaved changes
                </span>
              )}
              <Button
                variant="outline"
                disabled={save.isPending}
                onClick={() => form.reset()}
              >
                Discard
              </Button>
              <Button type="submit" form={FORM_ID} isPending={save.isPending}>
                {save.isPending ? 'Saving profile…' : 'Save profile'}
              </Button>
            </div>
          )}
        </div>
      </Tabs>
      <UnsavedChanges when={isDirty} />
    </>
  );
}

function SearchResults({
  results,
  labels,
  onSelect,
}: {
  results: Setting[];
  labels: typeof sectionLabels;
  onSelect: (setting: Setting) => void;
}): JSX.Element {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <p
        role="status"
        className={results.length ? 'sr-only' : 'p-2 text-muted-foreground'}
      >
        {results.length
          ? results.length + ' settings found'
          : 'No settings match your search.'}
      </p>
      <ul>
        {results.map((setting) => (
          <li key={setting.id}>
            <button
              type="button"
              onClick={() => onSelect(setting)}
              className="flex min-h-11 w-full items-center justify-between gap-4 rounded-lg px-2 text-left hover:bg-fill focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="font-medium">{setting.label}</span>
              <span className="text-right text-[13px] text-muted-foreground">
                {labels[setting.section]}, {setting.group}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
