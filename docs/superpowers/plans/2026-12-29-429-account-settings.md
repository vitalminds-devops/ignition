# Account Menu and Settings Window Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the office account menu to the sidebar footer and open a searchable Account settings window from it.

**Architecture:** `OfficeShell` owns one controlled Dialog and which section it shows; the sidebar menu, its shortcuts, and Ctrl+Shift+, only open it. Profile state lives inside the open window, so a draft survives switching sections. Drivers keep the current header menu, and both menus share one sign-out hook.

**Tech Stack:** Next.js App Router, shadcn/ui (Radix), React Hook Form, TanStack Query, CASL, Vitest, Playwright. No new packages, no backend change.

**Spec:** `docs/superpowers/specs/2026-12-29-429-account-settings-design.md`. Prototype for layout and copy: https://claude.ai/artifact/D374vdX6Vh7ESaoc2wc2QQ

## Global Constraints

- Existing tokens and components only: no new color, ink switches, pill buttons, 10 px fields. The prototype's grays, blue, and square buttons are not used.
- Copy is exact where quoted. "Sign out", never "Log out". The window is "Account settings".
- `/profile`, `/change-password`, and the Driver shell behave as today.
- Keep `data-tour="account-menu"` and the accessible name containing "Account menu" on the trigger; tests and the sign-out tip use both.
- Paths below are under `frontend/src/` unless they start with `frontend/` or `docs/`. Run commands in `frontend/`.
- Before each commit: `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm exec vitest run`.

## Review Focus

- On a phone the sign-out tip points at a button inside the open navigation Sheet: Continue must be reachable and sign out (Task 6, E2E).
- Saving from another section with an empty first name: open Account and focus the field, not fail silently (Task 4).
- Escape on "Discard your changes?" keeps the window and the draft (Task 4).
- Clearing recent plate searches while the search is mounted: the next opening shows none, not the old list (Task 3).
- Ctrl+Shift+, while another dialog is open does nothing, so windows never stack (Task 5).

---

### Task 1: Share the sign-out and theme logic

**Files:**
- Create: `features/shell/use-sign-out.tsx`, `features/shell/account-menu.tsx`
- Modify: `features/shell/shell.tsx`, `features/auth/account-theme.tsx`
- Test: existing `navigation.test.tsx`, `admin-action-tutorials.test.tsx`, `account-theme.test.tsx`

**Interfaces:**
- Produces:
  - `useSignOut(session: Session): { isPending: boolean; menuButton: RefObject<HTMLButtonElement | null>; choose(): void; onCloseAutoFocus(event: Event): void; dialog: JSX.Element }`
  - `AccountMenu({ session }: { session: Session })`, the current header menu, moved
  - `useTheme(userId: string): { theme: Theme; setTheme(value: Theme): void }`, with `Theme` and `themeOptions` exported

- [ ] **Step 0: Run `sync-docs` in plan mode** with the Docs impact at the end of this plan.
- [ ] **Step 1: Run the three test files; expect PASS.** They pin the behavior: `pnpm exec vitest run src/features/shell src/features/tutorials src/features/auth`
- [ ] **Step 2: Move `leaveToLogin`, `signOutSteps`, the logout mutation, the guarded action, and `UnsentEntriesDialog` into `useSignOut`; move `AccountMenu` to its file.** No behavior change.
- [ ] **Step 3: Extract `useTheme` from `AppearanceSettings`**, which then uses it.
- [ ] **Step 4: Rerun the same command; expect PASS with no test edited.**
- [ ] **Step 5: Commit** `refactor(frontend): share sign-out and theme logic`

### Task 2: Describe a person's access

**Files:**
- Create: `features/account-settings/access.ts`
- Test: `features/account-settings/access.test.ts`

**Interfaces:**
- Consumes: `officeNavigation`, `createAbility` from `features/shell/navigation.ts`
- Produces: `accessGroups(ability: ReturnType<typeof createAbility>): { label: string; items: { label: string; icon: LucideIcon; access: AccessLabel }[] }[]` and `type AccessLabel = 'View only' | 'View and edit' | 'View and approve' | 'View, edit, and approve' | 'View and export' | 'No access'`

- [ ] **Step 1: Write the failing tests**, building abilities with `createMongoAbility`:

```ts
it.each([
  [[], 'No access'],
  [[{ action: 'read', subject: 'JobOrder' }], 'View only'],
  [[{ action: ['read', 'update'], subject: 'JobOrder' }], 'View and edit'],
  [[{ action: ['read', 'approve'], subject: 'JobOrder' }], 'View and approve'],
  [[{ action: ['read', 'create', 'approve'], subject: 'JobOrder' }], 'View, edit, and approve'],
  [[{ action: 'manage', subject: 'all' }], 'View, edit, and approve'],
])('describes job order rules %j as %s', (rules, access) => {
  expect(accessOf(rules, 'Job orders')).toBe(access);
});
it('shows Reports as View and export', ...);       // export Report
it('shows Vendors as View and edit for manage', ...); // manage Vendor
it('leaves out Overview, and Admin without manage User', ...);
it('shows the Audit log as View only to an Admin', ...); // manage User, read AuditLog
```

- [ ] **Step 2: Run** `pnpm exec vitest run src/features/account-settings`; expect FAIL, module not found.
- [ ] **Step 3: Implement `accessGroups`.** Groups are `officeNavigation` without Overview, and without Admin unless `can('manage', 'User')`. "Edit" is create or update. Only Job orders can show approve; only Reports shows export.
- [ ] **Step 4: Rerun; expect PASS.**
- [ ] **Step 5: Commit** `feat(frontend): describe a person's access from their rules`

### Task 3: Browser preferences

**Files:**
- Modify: `features/tutorials/tutorial-memory.ts`, `features/shell/plate-search.tsx`, `features/shell/shell.tsx`, `app/(authenticated)/layout.tsx`
- Test: `features/tutorials/tutorial-memory.test.ts`, `features/shell/plate-search.test.tsx` (extend both)

**Interfaces:**
- Produces: `resetTutorials(userId: string): void`; `clearRecentVehicles(userId: string): void`; `AuthenticatedShell` prop `defaultSidebarOpen?: boolean` (default `true`)

- [ ] **Step 1: Write the failing tests**
  - `it('forgets only this user’s tours in this browser')`: mark `page:demo` for users `a` and `b`, reset `a`; `hasSeenTutorial('a', 'page:demo')` is false, `('b', …)` is true.
  - `it('forgets tours when storage is blocked')`: with `localStorage.setItem` throwing, mark then reset; `hasSeenTutorial` is false.
  - `it('shows no recent vehicles after they are cleared')`: open the search with one saved vehicle, close it, call `clearRecentVehicles`, reopen with Ctrl+K; the plate is gone.
- [ ] **Step 2: Run them; expect FAIL.**
- [ ] **Step 3: Implement.** `resetTutorials` clears the matching keys in both `localStorage` and `seenThisVisit`. `PlateSearch` rereads the saved list every time it opens, by button or shortcut.
- [ ] **Step 4: Keep the sidebar choice.** `ProtectedLayout` reads the `sidebar_state` cookie with `await cookies()` and passes `defaultSidebarOpen={value !== 'false'}`; the shell gives it to `SidebarProvider defaultOpen`. The cookie is already written today but never read.
- [ ] **Step 5: Rerun; expect PASS. Commit** `feat(frontend): reset tours and recent searches, keep the sidebar state`

### Task 4: The Account settings window

**Files:**
- Create in `features/account-settings/`: `account-settings-dialog.tsx`, `account-section.tsx`, `access-section.tsx`, `appearance-section.tsx`, `help-section.tsx`, `setting-row.tsx`, `settings-search.ts`
- Modify: `features/auth/account-forms.tsx`, `components/ui/dialog.tsx`
- Test: `features/account-settings/account-settings-dialog.test.tsx`, `settings-search.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 3
- Produces:
  - `type SettingsSection = 'account' | 'access' | 'appearance' | 'help'`
  - `AccountSettingsDialog({ session, section, onSectionChange, onClose, onCloseAutoFocus }: { session: Session; section: SettingsSection | null; onSectionChange(section: SettingsSection): void; onClose(): void; onCloseAutoFocus(event: Event): void })`; `null` means closed
  - `useProfileForm(session: Session)` returning `{ form, save }`, extracted from `ProfileForm`, which then uses it
  - `SettingRow({ id, label, description, htmlFor, children })`
  - `findSettings(query: string, settings: Setting[]): Setting[]` with `interface Setting { id: string; section: SettingsSection; group: string; label: string }`
  - `DialogContent size="xl"`: `sm:max-w-5xl`

- [ ] **Step 1: Write the failing search tests.** `findSettings('PASS', all)` returns Password; `'theme'` returns Theme; `'zzz'` and `'  '` return `[]`.
- [ ] **Step 2: Write the failing window tests** with a mocked `getBrowserApi`:
  - `it('saves only the changed name')`: change First name, Save profile; `/auth/profile` gets `{ firstName: 'Maria' }`, a "Profile saved." toast shows, and the save bar goes away.
  - `it('keeps a draft across sections')`: type, open Appearance, return; the value is kept and the save bar showed in both.
  - `it('opens Account and focuses the first name when a save from another section fails')`.
  - `it('asks before closing with changes, and Escape on the question keeps them')`.
  - `it('puts an API field error on its field')`: 400 with `details: [{ field: 'lastName', … }]`.
  - `it('jumps to a setting from search')`: type "tours", choose Show tours again; the help section shows and its row has focus.
  - `it('hides the sidebar switch on phones')`.
  - `it('shows the saved values when reopened after Discard')`.
  - `it('works over the Profile page')`: with `ProfileForm` and `AppearanceSettings` also mounted, every id in the document is unique, the window's First name label focuses the window's field, and choosing a theme in one updates the other.
- [ ] **Step 3: Run** `pnpm exec vitest run src/features/account-settings`; expect FAIL.
- [ ] **Step 4: Extract `useProfileForm`.** `useTutorial` stays in `ProfileForm`, so the window never registers `page:profile`. Rerun `account-forms.test.tsx`; expect PASS unedited.
- [ ] **Step 5: Build the window from the spec's section list.** Sections use Radix `Tabs` with `orientation="vertical"`. The Account panel is always mounted (`forceMount`, hidden when inactive) so its fields can take focus. `useProfileForm`, `UnsavedChanges`, and the save bar live in one child inside `DialogContent`, which unmounts on close, so a discarded draft is gone. Field ids and the theme radio name come from `useId`, because `/profile` can be open behind the window. Job order approval shows "Can approve" or "Can't approve" from `ability.can('approve', 'JobOrder')`; the `AuthUser` type doesn't change.  Save profile submits the Account form through its `form` attribute. Rows are label left and control right, stacked below 640 px. The panel is the only scroll area, and it returns to the top when the section changes.

  Copy: Work "An Admin manages these details." · Your access "What your role lets you do. Ask an Admin to change it." · Theme "Applies to your account in this browser." · Password "10 to 64 characters. Changing it signs you out on other devices." · Tours "Each page explains its controls the next time you open it." · Toasts "Username copied.", "Tours will show again.", "Recent plate searches cleared."
- [ ] **Step 6: Rerun; expect PASS. Commit** `feat(frontend): add the account settings window`

### Task 5: The sidebar account menu

**Files:**
- Create: `features/shell/sidebar-account-menu.tsx`
- Modify: `features/shell/shell.tsx`
- Test: `features/shell/sidebar-account-menu.test.tsx`

**Interfaces:**
- Consumes: `useSignOut`, `useTheme`, `AccountSettingsDialog`, `SettingsSection`
- Produces: `SidebarAccountMenu({ session, onOpenSettings }: { session: Session; onOpenSettings(section: SettingsSection): void })`

- [ ] **Step 1: Write the failing tests**, rendering `AuthenticatedShell`:
  - `it('has one account menu, in the sidebar')` for an office session; the Driver session still has its header menu with Profile settings.
  - `it('switches the theme without closing the menu')`: choose Dark; `<html>` has class `dark` and the menu is still open.
  - `it.each([['Account settings', 'Profile'], ['Your access', 'Your access'], ['Shortcuts and tours', 'Keyboard shortcuts']])('opens %s', …)`: the heading shows.
  - `it('returns focus to the account button when settings close')`.
  - `it('opens with Ctrl+Shift+, but not over another dialog')`.
- [ ] **Step 2: Run them; expect FAIL.**
- [ ] **Step 3: Implement.** The menu is a `DropdownMenu` (`side="top"`, `align="start"`) in `SidebarFooter`. Theme is a horizontal `DropdownMenuRadioGroup` whose items call `preventDefault` in `onSelect` and are named "Light theme", "Dark theme", "System theme".
- [ ] **Step 4: Wire `OfficeShell`.** It holds `section: SettingsSection | null` and renders the window outside `Sidebar`, so closing the phone Sheet doesn't unmount it. Opening settings calls `setOpenMobile(false)`. On close, focus goes to the account button, or to the sidebar toggle on phones. The shortcut checks `event.code === 'Comma'` with Shift and Ctrl or ⌘, and does nothing while a `[role="dialog"]` or `[role="alertdialog"]` is open. Remove `AccountMenu` from the office header.
- [ ] **Step 5: Run all unit tests; expect PASS**, including the untouched sign-out tests. **Commit** `feat(frontend): move the office account menu to the sidebar`

### Task 6: Browser tests and docs

**Files:**
- Create: `frontend/e2e/account-settings.spec.ts`
- Modify: `frontend/e2e/auth.spec.ts` (tablet header check), `frontend/e2e/unsaved-changes.spec.ts` only if its selector fails, `DESIGN.md`, `docs/ui-flows.md`, `docs/prd.md`, `docs/test-plan.md`, `docs/changes/429-account-settings.md`

- [ ] **Step 1: Write the E2E spec (TC-UI-14).** Desktop: open from the menu, change the job title, save, reload, value kept, then restore it; collapse the sidebar, reload, still collapsed; axe finds no violations in any section in light and dark. Phone at 390 × 780: open the Sheet, open settings, `scrollWidth <= clientWidth`; then Sign out from the Sheet with a fresh tour state, choose Continue, and the logout request is sent (fulfill it with 204 as `unsaved-changes.spec.ts` does, because the specs share a session).
- [ ] **Step 2: In `auth.spec.ts` J1**, at 768 and 820 px the account button is now in the sidebar; keep the in-viewport check and the no-sideways-scroll check.
- [ ] **Step 3: Run** `pnpm exec playwright test account-settings auth unsaved-changes office-tutorials tutorial-viewport login-appearance`; expect PASS.
- [ ] **Step 4: Full checks:** typecheck, lint, unit tests, `pnpm run build`. Take desktop and phone screenshots, light and dark, for the PR.
- [ ] **Step 5: Run `sync-docs` in check mode, then commit** `test(frontend): cover account settings in the browser`

## Addition: Drivers (Tasks 7 to 9)

The dev asked for the same menu and window for Drivers on 2026-12-29, after Tasks 1 to 6. Where these tasks differ from the constraints above (the Driver shell and `/profile` "behave as today"), these win. No backend change, package, or migration.

**Review focus for these tasks**
- Offline Home must not open settings because the phone cached `/m?settings=account` as `/m` (Task 9).
- A Driver filling in a trip opens settings, changes the theme or saves the profile, and closes: the trip form keeps what was typed (Task 9).
- Saving the profile without signal keeps the draft and says so (Task 8).
- Open Outbox with an unsaved profile asks first (Task 8).
- At 320 px the menu and the section row fit without scrolling the page sideways (Task 9).

### Task 7: Share the menu and the open state

**Files:** Create `features/shell/account-menu-content.tsx`, `features/account-settings/use-account-settings.ts` · Modify `features/shell/sidebar-account-menu.tsx`, `features/shell/shell.tsx`

- [ ] **Step 1:** Run `src/features/shell` and `src/features/account-settings` tests; expect PASS. They pin the office behavior.
- [ ] **Step 2:** Move everything inside the office `DropdownMenuContent` to a shared component that takes the session, `side`, and `align`. Move `OfficeShell`'s open state, section, `?settings=account`, and close-on-navigation to `useAccountSettings(pathname)`. The shortcut stays in `OfficeShell`.
- [ ] **Step 3:** Rerun; expect PASS with no test edited. Commit `refactor(frontend): share the account menu and settings state`

### Task 8: Contents by role

**Files:** Modify `features/account-settings/` (`access.ts`, `settings-search.ts`, all four sections, the dialog), `features/shell/account-menu-content.tsx` · Tests beside them

- [ ] **Step 1: Write failing tests** for a Driver session: access lists only Your trips, Your car washes, and Assigned vehicle, with No access when none is assigned; no Job order approval, sidebar, shortcut, or recent-search row, and search doesn't find them; Help has Reset tours and Open Outbox; the menu shows the Outbox count only above zero; a save that fails without signal keeps the draft; Open Outbox with a draft asks first. The office tests stay unedited.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3: Implement.** The dialog uses `useIsMobile` instead of `useSidebar`, which throws outside the office shell. The sidebar row becomes its own component, rendered for office roles only. Each entry in the settings list says which roles it is for, so rows and search can't disagree.
- [ ] **Step 4:** Rerun; expect PASS. Commit `feat(frontend): fit account settings to drivers`

### Task 9: Open it from the Driver header

**Files:** Modify `features/shell/account-menu.tsx`, `features/shell/shell.tsx`, `app/(authenticated)/profile/page.tsx`, `app/(authenticated)/m/layout.tsx`, `app/change-password/page.tsx`, `frontend/public/sw.js`, `features/auth/account-forms.tsx`, `features/auth/account-theme.tsx`, `frontend/e2e/account-settings.spec.ts`, docs

- [ ] **Step 1: Write failing tests:** the Driver menu opens each section and returns focus to its button; going to another page closes the window; `sw.test.ts` doesn't store `/m?settings=account` as `/m`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3: Implement.** `DriverUserProvider` moves from the `/m` layout to `DriverShell`, so the menu can count Outbox entries. `/profile` redirects to `homeFor(role) + '?settings=account'`. The password page says "Back to account settings" for everyone.
- [ ] **Step 4: Remove what nothing uses any more:** `ProfileForm`, `AppearanceSettings`, and the `page:profile` tour. Before removing a test of theirs, point to the window test that covers the same behavior, or move it there.
- [ ] **Step 5: Browser tests** as a Driver at 390 and 320 px: menu and every section, light and dark, axe, no sideways scroll, `/profile`, a trip form that keeps its text, and offline Home.
- [ ] **Step 6:** Typecheck, lint, unit tests, build, the browser specs, new phone screenshots. Run `sync-docs` in check mode. Commit `feat(frontend): open account settings from the driver header`

## Docs impact
PRD: add AC-02.4 · UI flows: navigation table, `/profile`, account menu tutorial, tablet header note · DESIGN.md: Dialog size `xl`, settings rows · Test plan: add TC-UI-14. Drivers: AC-02.4 covers every signed-in user; UI flows update the driver account menu row, `/profile`, Account settings roles, and remove the `page:profile` tour; TC-02.4 and TC-UI-14 add Drivers.
