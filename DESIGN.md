---
name: VMS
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
  badge-danger:
    backgroundColor: "{colors.danger-tint}"
    textColor: "{colors.danger}"
    rounded: "{rounded.pill}"
    height: "24px"
  badge-warning:
    backgroundColor: "{colors.warning-tint}"
    textColor: "{colors.warning}"
    rounded: "{rounded.pill}"
    height: "24px"
  badge-info:
    backgroundColor: "{colors.info-tint}"
    textColor: "{colors.info}"
    rounded: "{rounded.pill}"
    height: "24px"
  badge-success:
    backgroundColor: "{colors.success-tint}"
    textColor: "{colors.success}"
    rounded: "{rounded.pill}"
    height: "24px"
  badge-neutral:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.pill}"
    height: "24px"
---

# Design System: VMS

> Status: direction approved 2026-11-29 and applied to the shared tokens and `components/ui` (#87): `frontend/src/app/globals.css` holds the tokens, `components/plate-chip.tsx` the plate chip, and the Users pages are the reference screens. Page rules live in `docs/ui-flows.md` §6; this file holds the system.

## Overview
VMS is an operating tool for a fleet office, a motorpool, and drivers in the field. It takes Vercel-grade restraint and shadcn/ui's soft Maia shape (pill buttons and badges, filled fields, gently rounded cards) and grounds them in the fleet office's own paperwork: plates, LTO registrations, OR/CR documents, odometer readings, and job order numbers.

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
Text on tint, each at least 5.6:1, always with an icon and words.

| Tone | Text / tint | Means | States |
|---|---|---|---|
| Danger | `#B42318` / `#FDEEEC` | Wrong today | Expired, Missing, Issues, Overdue, Low stock |
| Warning | `#8A4B00` / `#FDF3E1` | Wrong soon unless someone acts | Expiring soon, On hold, Returned, Missing invoice |
| Info | `#1F4F8F` / `#EBF1F9` | Moving through a workflow | For approval, In progress, Open trip |
| Success | `#0B6B35` / `#EAF5EE` | Confirms a change just made | Approved, Completed, Saved (toasts and the just-saved record only) |
| Neutral | `#4A5357` / `#F1F3F3` | Lifecycle state, nothing to do | Draft, Cancelled, Assigned, Under repair, Under maintenance, Out of service, For disposal, Disposed, Inactive, and Approved or Completed in lists |

Healthy records get no badge: Available, Active, "Valid to 14 Mar 2027" in `ink-secondary`.

### Named Rules
- **The Exception Rule.** Color marks only what needs action or confirms what just happened. A page of healthy records has no color on it.
- **The One Map Rule.** A new status takes a tone from the table above. Never add a hue.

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
- Pills (`9999px`) for buttons, single-line fields, selects, badges, filters, and driver toggles.
- 10 px for single- and multi-line fields, selects, and field-like triggers (Combobox, DatePicker, header search); 12 px for cards, dialogs, and page frames; 10 px for tables, alerts, menus, popovers, toasts, and sidebar items.
- Pills are only for small things you click or read as a label: buttons, badges, filter chips, and driver inspection toggles.
- The plate chip keeps 4 px corners (6 px at the large size) to look like a real plate. It is the only control-sized element that is not rounded.

## Components
All from shadcn/ui (Maia style, with Geist and Lucide), changed only through tokens and variants.

### Buttons
Primary ink pill with white text, one per view. Secondary `fill` pill. Outline: white pill with `line-strong` border. Ghost for low-emphasis actions. Danger: solid `danger`. Height 36 px office, 44 to 52 px driver. Press scales to 98% in 100 ms. Saving shows a small spinner and "Saving" inside the button without changing its width. Labels name the action and its object ("Add registration period").

### Inputs / Fields
`fill` background, 10 px radius, 40 px (44 px on phones), no border, visible label above. Hover `fill-hover`. Focus: white background, `ink-tertiary` edge, 3 px ring at 12% ink. Error: `danger-tint` background, `danger` edge, message below with an icon, linked with `aria-describedby`.

### Forms
Build every form, on a page or in a Dialog, from `components/forms/form-field.tsx`:
- **`FormField`**: 13 px medium label above the control, then one line below: a hint in `ink-tertiary`, or the error (icon + `danger` text, `role="alert"`) in its place. Wire the control with `aria-describedby={describedBy(id, { hint, error })}`.
- **Optional, not required, is marked.** Optional fields add "(optional)" to the label; required fields say nothing.
- **`FormSection`**: a titled group (14 px semibold title, optional one-line description). Sections are separated by 32 px of space, never by rules. Group by what the person is deciding, e.g. Person, Sign-in, Access.
- **Grid**: related short fields share a row (first, middle, last name in three columns; pairs in two). One column below 640 px. A lone short field keeps half width rather than stretching.
- **`SwitchField`** for on/off settings: label and a one-line explanation on the left, Switch on the right, in a 10 px bordered row. The explanation changes to say why it's disabled.
- **Inline actions belong inside the field.** Show/hide and Generate sit in an `InputGroup` at the field's end, not as separate buttons beside it. A failed lookup shows in the hint line with an inline Retry link.
- Labels are nouns from the office vocabulary; hints say what's allowed ("At least 10 characters."), not what the field is.

### Dialogs
Use a Dialog for a short, self-contained task that keeps the person on the current page (add, edit, reset). Anything longer than ~12 fields, or needing tabs, uploads in bulk, or other pages, is a page. Confirmations use AlertDialog.
- **Anatomy**: `DialogHeader` (title + one-line description) → `DialogBody` (scrolls) → `DialogFooter`. The header and footer never scroll away; the dialog stops 16 px short of the viewport edges. A form wraps the body and footer so the footer's submit button belongs to it.
- **Sizes** (`DialogContent size`): `sm` 448 px for notices and one-field tasks, `md` 512 px (default) for up to ~5 fields, `lg` 672 px for sectioned forms.
- **Header**: title is the action and its object in sentence case ("Add user", "Edit Sample Officer", "Reset password for sample.admin"), 18 px semibold. The description is one plain sentence about the outcome, never a repeat of the title. The close button (32 px round, top right) appears unless closing would lose something that can't be shown again.
- **Footer**: hairline top border on the `canvas` color. Buttons right-aligned: Cancel (outline) then the primary action (ink, or `danger` for a destructive one). On phones they stack full width with the primary on top.
- **Behavior**: focus starts on the first field. Clicking outside never closes a form; Esc and Cancel do. Saving shows the button spinner and keeps the dialog open; a server error shows as an Alert at the top of the body plus field errors, with everything entered kept. On success, close and confirm with a toast, or move to a result step when there's something to show once (a temporary password), with the close button and Esc disabled until the person acknowledges it.
- **Focus returns** to the control that opened the dialog, including a row's ⋯ menu button.
- **Don't**: nest dialogs, put tabs or a second scroll area inside one, use a dialog for read-only detail, or end with two primary buttons.

### Badges and alerts
Tinted pill, 24 px, icon plus words, per the tone table. Driver pages: 28 px, 14 px semibold, and Danger is solid (white on `#B42318`, 5.8:1). Alerts use the same tones at 10 px radius, sit at the top of the record they concern, and carry the action that clears them.

### Cards / Containers
White, 12 px radius, hairline, faint shadow, 24 px padding. Never nest cards.

### Navigation
Sidebar items 32 px, 10 px radius; the active item is a white surface with a hairline. Tabs are text with a 2 px ink underline that slides to the selected tab.

### Plate chip
The plate number in Geist Mono 600, tracked 0.06em, inside a 1.5 px ink outline (2 px at the large size) with 4 px corners. Sizes: 24 px (tables, headers), 40 px (record title, driver Home). The wordmark "VMS" uses the same chip. Use it only for real plates and the wordmark.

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
