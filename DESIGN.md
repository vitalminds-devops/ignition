---
name: Ignition
description: Soft monochrome fleet tool where the plate leads and color marks only what needs action.
colors:
  canvas: "#F5F6F6"
  surface: "#FFFFFF"
  ink: "#14191B"
  ink-secondary: "#4A5357"
  ink-tertiary: "#626B6F"
  line: "#E3E6E7"
  line-strong: "#D3D8D9"
  fill: "#F1F3F3"
  fill-hover: "#E8EBEB"
  danger: "#B42318"
  danger-tint: "#FDEEEC"
  danger-line: "#F3C3BD"
  warning: "#8A4B00"
  warning-tint: "#FDF3E1"
  warning-line: "#EED3A1"
  info: "#1F4F8F"
  info-tint: "#EBF1F9"
  info-line: "#C3D4EC"
  success: "#0B6B35"
  success-tint: "#EAF5EE"
  success-line: "#BCDDC8"
  status-red: "#D92D20"
  status-amber: "#D97706"
  status-blue: "#2563EB"
  status-green: "#16A34A"
  status-gray: "#8A9296"
typography:
  page-title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  section-title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  heading:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  body-driver:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
  meta:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
  data:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  plate:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.06em"
rounded:
  plate: "4px"
  field: "10px"
  inner: "10px"
  card: "12px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "0 16px"
  button-secondary:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "0 16px"
  button-secondary-hover:
    backgroundColor: "{colors.fill-hover}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    height: "36px"
  input:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    height: "40px"
    padding: "0 16px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "24px"
  plate-chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.plate}"
    rounded: "{rounded.plate}"
    height: "24px"
    padding: "0 7px"
  badge-status:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "26px"
  badge-status-driver-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    height: "32px"
  badge-neutral:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.pill}"
    height: "24px"
---

# Design System: Ignition

> Status: direction approved 2026-11-29 and applied to the shared tokens and `frontend/src/components/ui` (#87): `frontend/src/app/globals.css` holds the tokens, `frontend/src/components/plate-chip.tsx` the plate chip, and the Users pages are the reference screens. Page rules live in `docs/ui-flows.md` §6; this file holds the system.

## Overview
Ignition is an operating tool for a fleet office, a motorpool, and drivers in the field. It takes Vercel-grade restraint and shadcn/ui's soft Maia shape (pill buttons and badges, filled fields, gently rounded cards) and grounds them in the fleet office's own paperwork: plates, LTO registrations, OR/CR documents, odometer readings, and job order numbers.

Two ideas carry the identity. **The plate chip** is how a vehicle appears everywhere. **Color only on exceptions** keeps a healthy fleet calm, so an expired registration is the first thing anyone sees. Everything else stays black, white, and gray, and gets out of the way of the task.

## Colors
Cool neutrals with no brand hue. All text pairs meet WCAG 2.1 AA.

### Neutral
- `canvas` `#F5F6F6`: app ground and sidebar.
- `surface` `#FFFFFF`: content, cards, tables.
- `ink` `#14191B` (17.7:1): text, primary buttons, focus outline, active filter.
- `ink-secondary` `#4A5357` (7.9:1): secondary text and healthy status facts. Darker than usual so it holds up outdoors.
- `ink-tertiary` `#626B6F` (5.4:1): meta text and placeholders.
- `line` `#E3E6E7`: dividers and card hairlines only.
- `line-strong` `#D3D8D9`: outline buttons and driver inspection toggles.
- `fill` `#F1F3F3` / `fill-hover` `#E8EBEB`: fields, secondary buttons, neutral badges, pill filters.

### Status tones
A status is an outline pill (`StatusBadge`): white, `line-strong` border, `ink` text, and the tone's color only in the icon. The words always carry the meaning, so it reads in grayscale. Filled icons are a colored disc with a white glyph; line icons take the color.

| Tone (`StatusBadge tone`) | Icon color | Default icon | Means | States (icon override) |
|---|---|---|---|---|
| `danger` | `#D92D20` | filled alert, **bold** text | Wrong today | Expired, Missing, Issues, Overdue, Low stock |
| `warning` | `#D97706` | filled clock | Wrong soon unless someone acts | Expiring soon, Returned, Missing invoice, On hold (`pause`) |
| `progress` | `#2563EB` | loader (line, static) | Moving through a workflow | In progress, Open trip, For approval (`waiting`) |
| `done` | `#16A34A` | filled check | Finished, approved, or active | Approved, Completed, Active (accounts) |
| `neutral` | `#8A9296` | dashed circle (line) | Lifecycle state, nothing to do | Draft, Cancelled (`off`), Inactive (`off`), Assigned, Under repair, Under maintenance, Out of service, For disposal, Disposed |

Healthy records get no badge: Available, "Valid to 14 Mar 2027" in `ink-secondary`. An account's status column always shows a badge (Active or Inactive). Alerts keep tinted backgrounds (`danger` `#B42318` on `#FDEEEC`, `warning` `#8A4B00` on `#FDF3E1`, `info` `#1F4F8F` on `#EBF1F9`, `success` `#0B6B35` on `#EAF5EE`).

### Named Rules
- **The Exception Rule.** Color marks what needs action, what is moving, and what is done, and it lives in a 15 px icon, never in a whole surface. A page of healthy records has almost no color on it.
- **The One Map Rule.** A new status takes a tone from the table above. Never add a hue or a new icon color.

## Typography
Geist for the interface, Geist Mono for identifiers and measurements: plates, JO numbers, odometer readings, liters, money in tables, request IDs. Tabular figures everywhere. Fixed scale, no fluid type: 24 (page title), 20 (section), 16 (heading, driver body), 14 (office body), 13 (labels, table data), 12 (meta).

### Named Rules
- **The Read-It-Aloud Rule.** Mono is for strings people read character by character or compare down a column, never for decoration or labels.

## Layout
- Office: designed for 1280 px and wider. Sidebar (224 px) on the canvas; content in one rounded surface. Page anatomy: header (title, one-line description, one primary action right), filter row, bordered table with 40 px rows and the first column pinned, pagination. Records: plate chip title, status badges, facts row, underlined tabs, then sections.
- Driver (`/m`): one column at 320 to 430 px, 16 px gutters, bottom tabs on browse screens, sticky action bar on forms, clear of the safe area and keyboard.
- Spacing: 4 / 8 / 16 / 24 / 32 px. More space above a heading than below it.

## Elevation & Depth
Flat by default. Cards and frames: a `line` hairline plus `0 1px 2px rgba(20,25,27,.04)`. Menus, popovers, dialogs, sheets, and toasts are the only layers with a real shadow: `0 2px 4px rgba(20,25,27,.08), 0 12px 28px rgba(20,25,27,.18)`.

## Shapes
- 10 px for single- and multi-line fields, selects, and field-like triggers (Combobox, DatePicker, header search); 12 px for cards, dialogs, and page frames; 10 px for tables, alerts, menus, popovers, and sidebar items; 16 px for toasts.
- Pills are only for small things you click or read as a label: buttons, badges, filter chips, and driver inspection toggles.
- The plate chip keeps 4 px corners (6 px at the large size) to look like a real plate. It is the only control-sized element that is not rounded.

## Components
All from shadcn/ui (Maia shape, with Geist and Lucide), changed only through tokens and variants. Before building anything custom, use the shadcn component: Field for forms, Card for any bordered white container (detail cards, stat tiles, chart panels, totals), Item in an ItemGroup for bordered row lists (history, compliance periods, the job order timeline), Badge (outline) for the job order status steps, Separator for rules inside a form, Empty (through EmptyState) for empty sections, Avatar for people, Breadcrumb for record trails, Spinner for progress, ButtonGroup for joined buttons, Checkbox, Sonner for toasts (`frontend/src/components/ui/sonner.tsx`, light only: bottom right, close button inline on the right, neutral icons except a red error icon, and `toast.promise` for inline actions with no other pending state). Only `PlateChip`, `AppLogoMark`, and the `DetailCard` rows are Ignition-specific.

### Buttons
Primary ink pill with white text, one per view. Secondary `fill` pill. Outline: white pill with `line-strong` border. **Every standalone text action must look clickable before it is hovered**: use outline (Clear filters, Remove file, Cancel) or secondary (Generate), never ghost. Ghost is only for icon buttons in rows and toolbars (⋯ menus, pagination arrows, the search icon in a field) and header chrome. Everything clickable shows the pointer cursor (set globally in `globals.css`, because Tailwind v4 removed it). Danger: solid `danger`. Height 36 px office, 44 to 52 px driver. Press scales to 98% in 100 ms. Saving shows a small spinner and "Saving" inside the button without changing its width. Labels name the action and its object ("Add registration period").

### Inputs / Fields
`fill` background, 10 px radius, 40 px (44 px on phones), no border, visible label above. Hover `fill-hover`. Focus: white background, `ink-tertiary` edge, 3 px ring at 12% ink. Error: `danger-tint` background, `danger` edge, message below with an icon, linked with `aria-describedby`.

### Forms
Build every form, on a page or in a Dialog, from `frontend/src/components/forms/form-field.tsx`, which wraps shadcn's `Field` primitives (`frontend/src/components/ui/field.tsx`):
- **`FormField`**: 13 px medium label above the control, then one line below: a hint in `ink-tertiary`, or the error (icon + `danger` text, `role="alert"`) in its place. Wire the control with `aria-describedby={describedBy(id, { hint, error })}`.
- **Optional, not required, is marked.** Optional fields add "(optional)" to the label; required fields say nothing.
- **`FormSection`**: a titled group (14 px semibold title, optional one-line description). Sections are separated by 32 px of space, never by rules. Group by what the person is deciding, e.g. Person, Sign-in, Access.
- **Grid**: related short fields share a row (first, middle, last name in three columns; pairs in two). One column below 640 px. A lone short field keeps half width rather than stretching.
- **`SwitchField`** for on/off settings: label and a one-line explanation on the left, Switch on the right, in a 10 px bordered row. The explanation changes to say why it's disabled.
- **Field actions**: a toggle that changes how the value shows (show/hide) sits inside the field at its end, in an `InputGroup`, with no container of its own: only the icon darkens on hover, and the whole field keeps one rounded shape. An action that fills the field (Generate) is a small ghost button at the right of the label row (`FormField action`). Never put text buttons inside the field, where they hide the value. Fields whose values must be read in full (passwords, codes) take a full row. A failed lookup shows in the hint line with an inline Retry link.
- Labels are nouns from the office vocabulary; hints say what's allowed ("At least 10 characters."), not what the field is.
- **Placeholders** show a sample value in the expected shape ("ABC 1234", "09171234567", "0.00"), in `ink-tertiary`. Free-text fields get a short realistic example ("Engine overheats after 20 minutes of driving"). Never repeat the label, never put a rule there (that's the hint), and leave password, date, and select fields without one. Sample names are "Juan Santos Dela Cruz"; sample emails use `example.com`.
- **File fields** are the shadcn Attachment (`frontend/src/components/ui/attachment.tsx`) in `FileUploadField`: a dashed drop zone ("Choose a file", "or drop it here") that takes a click, the keyboard, or a dropped file. It turns into an uploading row (spinner, percent, and a Progress bar), an error row (Retry and dismiss icons), or the attached file (Remove icon). The hint line names the allowed types and size. Job order receipts use the same zone for several files at once.

### Dialogs
Every office create and edit form opens in a Dialog over the list or detail page it belongs to (add, edit, reset), so the person never leaves their place. Its `/new` and `/{id}/edit` routes only redirect: `/new` to the list, `/edit` to the record. A form is a page only when it needs more than a Dialog can hold: line items, an approval lifecycle, or steps on other pages (the job order form). Driver phone forms under `/m` are pages (§Layout). Confirmations use AlertDialog. The reference screens are Add user and Edit user (`frontend/src/features/users/user-form-dialog.tsx`) and New vehicle and Edit vehicle (`frontend/src/features/vehicles/vehicle-form-dialog.tsx`).
- **Anatomy**: `DialogHeader` (title + one-line description) → `DialogBody` (scrolls) → `DialogFooter`. The header and footer never scroll away; the dialog stops 16 px short of the viewport edges. A form wraps the body and footer so the footer's submit button belongs to it. `DialogBody` hides its scrollbar but still scrolls with the wheel, touch, and keys; the cut-off field at the bottom shows there is more.
- **Tabs in a long form**: when the form has optional or separate parts that would make it scroll on a laptop (a new vehicle's first registration and insurance), split it into underlined tabs between the header and the body, with the main fields on the first tab. Tabs are part of the form, not separate saves: one footer submits everything. Keep every tab mounted (`forceMount`, inactive tabs `invisible`) and stacked in one grid cell, so the dialog keeps the tallest tab's height and doesn't jump when switching, and values, uploads, and errors survive. A failed submit opens the tab with the first error. Forms that are filled in often with every field needed (a fuel entry) stay on one tab, grouped by sections.
- **Sizes** (`DialogContent size`): `sm` 448 px for notices and one-field tasks, `md` 512 px (default) for up to ~5 fields, `lg` 672 px for sectioned forms, `xl` 1024 px for Account settings only.
- **Header**: title is the action and its object in sentence case ("Add user", "Edit Sample Officer", "Reset password for sample.admin"), 18 px semibold. The description is one plain sentence about the outcome, never a repeat of the title. The close button (32 px round, top right) appears unless closing would lose something that can't be shown again.
- **Setting rows** (`frontend/src/features/account-settings/setting-row.tsx`): in Account settings only, the label and a short description sit on the left and the control or value on the right, with a hairline between rows; stacked below 640 px. This window may show read-only facts beside the settings they belong to.
- **Footer**: hairline top border on the `canvas` color. Buttons right-aligned: Cancel (outline) then the primary action (ink, or `danger` for a destructive one). On phones they stack full width with the primary on top.
- **Behavior**: on open, focus goes to the dialog itself, so no field is highlighted or selected; the first Tab reaches the first field. Clicking outside never closes a form; Esc and Cancel do. Saving shows the button spinner and keeps the dialog open; a server error shows as an Alert at the top of the body plus field errors, with everything entered kept. On success, close and confirm with a toast, or move to a result step when there's something to show once (a temporary password), with the close button and Esc disabled until the person acknowledges it.
- **Focus returns** to the control that opened the dialog, including a row's ⋯ menu button.
- **Don't**: nest dialogs, add a second scroll area inside one, make each tab save on its own, use a dialog for read-only detail, or end with two primary buttons.

### Data tables
Every list follows shadcn's data-table, server-driven through the URL:
- **`DataTable`** (`frontend/src/components/data-table.tsx`): TanStack Table on the shadcn `Table`, bordered, 40 px rows, first column pinned, skeleton rows while loading. Sorting is server-side: pass `sorting` from the URL and `onSortingChange`.
- **`DataTableColumnHeader`**: sortable columns (`enableSorting: true`) get a header button with Ascending and Descending, and the header carries `aria-sort`. Only columns the API can sort by are sortable; there is no separate "Sort by" select.
- **Toolbar**: a 288 px search field (submit with Enter or the icon), then one **`DataTableFacetedFilter`** per filter: a dashed outline button with the filter's name that opens a searchable list and shows the chosen value as a pill. Single choice per filter unless the API accepts several. **Clear filters** (outline) appears only when something is applied.
- **`DataTablePagination`**: rows per page, "Page x of y", and first, previous, next, and last as a `ButtonGroup` of outline icon buttons.
- **Row actions** sit in a last, unlabeled column as a ⋯ `DropdownMenu`.

### Detail pages
A record's own page (`/admin/users/{id}`, later vehicles, drivers, job orders) reads first and edits on purpose.
- **Header**: breadcrumb (list › identifier in mono), then the record's mark (initials circle for people, the plate chip for vehicles), its name at 24 px, and one meta line (identifier in mono · type or role · status badge). Actions sit on the right: secondary actions (outline), the primary **Edit** that opens the Edit Dialog, and a ⋯ menu for destructive or rare actions (Deactivate, Void).
- **Body**: one `DetailCard` from `frontend/src/components/detail-list.tsx` holding `DetailSection`s of `DetailRow`s. Vehicle, job order, user, fuel, spare part, car wash, and trip checklist pages use the grid (`layout="grid" columns={3}`): label above value, three columns on wide cards, two on narrower ones, one on phones. Long text (complaint, diagnosis, notes, remarks) takes the full row with `isWide` and keeps its line breaks. Other pages keep rows: label on the left (13 rem column, `ink-secondary`), value on the right; stacked on phones. Empty values show "—"; a section with no values yet shows one sentence instead (`empty`). Don't repeat what the header already says. Statuses inside rows use `StatusBadge`; a rule that explains a value goes under it in 13 px secondary text.
- **No inline editing** on detail pages. Saving in the Edit Dialog updates the page in place from the saved record.
- **Loading** shows the same header and rows as skeletons; not found and errors use `EmptyState` and `ErrorState`.

### Badges and alerts
- **Status**: `StatusBadge` from `frontend/src/components/status-badge.tsx`, 26 px outline pill, 13 px text, 15 px icon, per the tone table. Pass `icon` only for the overrides listed there. Spinner-style icons never animate in lists.
- **Driver pages** (`size="lg"`): 32 px, 14 px text, 17 px icon, and `danger` turns solid (white on `#B42318`, 5.8:1) so it reads in direct sun.
- **Attributes that aren't statuses** ("Can approve") use the `neutral` Badge: `fill` pill, `ink-secondary` text, no icon.
- **Alerts** use the tinted tones at 10 px radius, sit at the top of the record they concern, and carry the action that clears them.

### Cards / Containers
White, 12 px radius, hairline, faint shadow, 24 px padding. Never nest cards.

### Navigation
Sidebar items 32 px, 10 px radius; the active item is a white surface with a hairline. Tabs are text with a 2 px ink underline that slides to the selected tab. The tab strip's bottom rule is an inset shadow, so the underline sits on it without overflowing: a tab strip never shows a scrollbar.

### Plate chip
The plate number in Geist Mono 600, tracked 0.06em, inside a 1.5 px ink outline (2 px at the large size) with 4 px corners. Sizes: 24 px (tables, headers), 40 px (record title, driver Home). Use it only for real vehicle plates, never for the logo, tags, or counts.

### Logo
`AppLogoMark` from `frontend/src/components/app-logo.tsx` displays the Ignition mark from `frontend/public/ignite-mark.svg`. Use the Ignition wordmark beside it where space allows. The collapsed sidebar shows the mark by itself.

### Driver inspection toggle
Three 48 px pills (Good, Bad, For repair) with a `line-strong` border and no default. Selected Good or Bad is ink; selected For repair is `warning`. Built on ToggleGroup so it announces "Brakes: Good, selected". The step shows "x of 11 answered" and a progress bar.

## Motion
Motion explains a change of state; nothing animates on page load or scroll.
- 100 ms press, 150 ms hover and focus, 200 ms state changes, 240 ms overlays entering, 140 ms anything leaving. One curve: `cubic-bezier(0.16, 1, 0.3, 1)`. No bounce.
- Signature moment: when a save clears an exception, its badge fades (200 ms) into the plain fact and related counts update.
- Skeleton rows at the real row height while loading; no spinner inside content.
- Reduced motion keeps color and opacity changes and drops movement, scale, blur, and pulsing.

## Do's and Don'ts

### Do:
- Use the office's terms: LTO registration, OR/CR, job order, assignment, site area.
- State status as a dated fact: "Expired 24 Nov 2026", "Expires in 12 days".
- Put the plate chip wherever a vehicle is named.
- Design empty, loading, error, and forbidden states with EmptyState, Skeleton, ErrorState, and ForbiddenState.
- Keep everything typed when a save fails, and return focus to the trigger when a Dialog or Sheet closes.
- Theme text selection, caret, checkboxes, and scrollbars from the tokens.

### Don't:
- No color on healthy records, and no brand hue anywhere.
- No greetings, slogans, exclamation marks, or emoji on working screens.
- No abbreviations a clerk wouldn't write ("12 d", "reg.").
- No heavy shadows, gradients, glass, colored icon tiles, or big-number hero tiles unless the number is the point.
- No uppercase tracked labels or eyebrows above headings.
- No default answers on inspection items or anything else a person must check.
- No square corners on controls except the plate chip.

## Change log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-11 | Document the shared design system and Users redesign, including controls, dialogs, list styles, and UI coverage (#87). |
| 0.1 | 2026-12-11 | Document sample placeholders, file drop zones, upload validation hints, and progress (#133). |
| 0.1 | 2026-12-11 | Document the shared shadcn containers, empty states, and form controls (#134). |
| 0.1 | 2026-12-11 | Document drag ordering and A–Z sorting for lookups and the toast styles. |
| 0.2 | 2026-12-28 | Describe the three-column grid, full-width text, and empty sections on detail pages (#352). |
| 0.2 | 2026-12-28 | List the fuel, spare part, car wash, and trip checklist pages that use the grid (#354). |
