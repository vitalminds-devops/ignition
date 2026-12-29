# Account menu and Account settings: design

> Approved by the dev on 2026-12-29 from the clickable prototype: https://claude.ai/artifact/D374vdX6Vh7ESaoc2wc2QQ.

## Intent
Everyone gets one place for everything about their own account, laid out like Claude's web app: an account button and a settings window over the page they are on. Office users open it from the bottom of the sidebar, Drivers from their phone header.

## Two steps, one issue each
1. **Account menu and settings window.** Frontend only. Plan: `plans/2026-12-29-429-account-settings.md`.
2. **Where you're signed in.** A column on `sessions` and three endpoints. Spec: `specs/2026-12-29-430-signed-in-devices-design.md`. Starts after step 1 merges.

## What the dev decided
- Everything in the prototype, including the device list.
- **Keep Ignition's colors**, with no design rule changes. The layout, sizes, grouping, and copy come from the prototype. Its gray palette, blue accent, and square buttons do not: use today's tokens, ink switches, pill buttons, and 10 px fields.

## Account button and menu (office)
- Sidebar footer: initials, "{first name} · {role}", chevron. Collapsed sidebar: initials only. It replaces the account menu in the office header.
- Menu, opening upward: username; a block with full name and "{role} · {department}"; Account settings (Ctrl+Shift+,); Your access; Theme (Light, Dark, System icons, applied without closing the menu); Shortcuts and tours; Change password; Sign out.
- Sign out keeps its tour tip, unsaved-changes question, and error toast.
- On phones the button is in the navigation Sheet. Opening settings closes the Sheet.

## Account settings window
- 1024 px wide, up to 760 px high, full screen on phones. Search and sections on the left (a row on top on phones), rows on the right.
- **Account:** Profile (initials, first, middle, last name, job title), Work (username with Copy, role, department, job order approval), Password (opens `/change-password`), and in step 2 Where you're signed in.
- **Your access:** each area the sidebar knows, with View only, View and edit, View and approve, View, edit, and approve, View and export, or No access, read from the session's CASL rules. The Admin group shows only to Admins.
- **Appearance:** theme, and Collapse the sidebar (hidden on phones). The choice survives a reload.
- **Shortcuts and tours:** Ctrl+K, Ctrl+B, Ctrl+Shift+,; Reset tours; Clear recent plate searches.
- A bar with Discard and Save profile shows in every section while the profile has unsaved changes.
- Search filters setting names; choosing one opens its section and moves focus to it. No match: "No settings match your search."

## Drivers (added by the dev on 2026-12-29)
Same menu and window as the office, with a Driver's own items. The menu and window are shared components; the role picks the contents.

- **Button:** stays at the top right of the header, showing initials. The four bottom tabs don't change. The menu opens downward.
- **Menu:** the same username, name block, Account settings, Your access, and Theme; then Outbox, with the number of entries on the phone when there are any; Help; Change password; Sign out, which still warns about unsent entries. No keyboard shortcut.
- **Account:** the same, without Job order approval.
- **Your access:** one group, "Your work": Your trips, Your car washes, and Assigned vehicle (View only, or No access while none is assigned).
- **Appearance:** theme only.
- **Help:** Reset tours, and Open Outbox. No keyboard shortcuts or recent plate searches. The section is named "Help" for Drivers.
- **`/profile`** opens the window on the Driver home, `/m?settings=account`. The old Profile page and its tour are removed.
- **Without signal:** the window, theme, and Outbox link work. Saving the profile shows an error and keeps the draft. Change password needs signal.

Placements not chosen: a fifth bottom tab (narrower tabs, and hidden on forms); a real sidebar (Trips and Wash behind an extra tap).

## Not included
- `/profile` has no page of its own. The address still works as a return path and opens the window for every role.
- Profile photos, two-step verification, language, plans.
- The name is "Account settings" because Admins already have a "Settings" page.

## Approaches
- **Dialog in the office shell (chosen).** Keeps the person's place, reuses the Dialog's unsaved-changes handling, needs no route.
- **Intercepted route `/settings/...`.** Linkable sections, but parallel routes for the whole office area and more ways to lose a draft.
- **Restyle `/profile` as a page.** Least code, but not the window that was asked for.

## Docs impact
- PRD US-02 add AC-02.4 (account settings window) · UI flows: navigation table, `/profile`, tutorials, tablet header note, §6 · DESIGN.md: Dialog size `xl` and the settings rows · Test plan: TC-UI-14.
