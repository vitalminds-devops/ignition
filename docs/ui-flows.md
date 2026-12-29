# UI pages and flows: Ignition (Vehicle Management System)

> Status: Approved · Version 0.9 · Updated 2026-12-28 · Based on PRD v1.1, API spec v0.2 (contract 1.0.0)

Endpoints below are relative to `/api/v1`. Components are shadcn/ui (Next.js pack) unless marked *app* (shared app components in `src/components/`).

Use [shadcn/ui components](https://ui.shadcn.com/docs/components) in the Maia style (§6) for all interactive controls in feature code. Shared app controls compose those components. Use Radix Select for fixed choices, Combobox for searchable choices, and Switch for on/off settings.

## 1. Navigation
Office roles get a **grouped left sidebar** based on shadcn `sidebar-07`. It collapses to an icon rail with tooltips on desktop and opens as a Sheet on phones. The header holds global plate search and the reminder bell. The account menu is at the bottom of the sidebar. The collapsed or expanded state survives a reload. The approval count appears beside its navigation link. Drivers get a **phone layout with a bottom tab bar** and no sidebar. Items a role can't use are hidden, using the CASL rules from `GET /auth/me`.

| Group | Item | Admin | Fleet Officer | Maintenance Officer | Viewer | Driver |
|---|---|:-:|:-:|:-:|:-:|:-:|
| Overview | Dashboard | ✓ | ✓ | ✓ | ✓ | |
| Overview | Expiring (count) | ✓ | ✓ | ✓ | ✓ | |
| Overview | Awaiting my approval (count) | approvers | approvers | approvers | approvers | |
| Fleet | Vehicles | ✓ | ✓ | ✓ | ✓ | |
| Fleet | Compliance | ✓ | ✓ | ✓ | ✓ | |
| Fleet | Drivers | ✓ | ✓ | ✓ | ✓ | |
| Fleet | Assignments | ✓ | ✓ | ✓ | ✓ | |
| Fleet | Fuel | ✓ | ✓ | | ✓ | |
| Maintenance | Job orders | ✓ | approvers only | ✓ | ✓ | |
| Maintenance | Spare parts | ✓ | | ✓ | ✓ | |
| Maintenance | Vendors · Mechanics | ✓ | | ✓ | ✓ | |
| Records | Checklists | ✓ | ✓ | ✓ | ✓ | |
| Records | Car washes | ✓ | ✓ | ✓ | ✓ | |
| Records | Reports | ✓ | ✓ | ✓ (4 types) | ✓ | |
| Admin | Users · Lookups · Settings · Audit log | ✓ | | | | |
| Account menu (sidebar) | Account settings · Your access · Theme · Shortcuts and tours · Change password · Sign out | ✓ | ✓ | ✓ | ✓ | |
| Account menu (driver header) | Account settings · Your access · Theme · Outbox, with the number of entries on the phone · Help · Change password · Sign out | | | | | ✓ |
| Driver tabs | Home · Trips · Wash · My vehicle | | | | | ✓ |

A Driver who signs out with entries in the Outbox first sees an AlertDialog: "{n} entries on this phone haven't been sent. They stay on this phone and are sent after you sign in again." Sign out keeps them (AC-43.2).

Without signal, Sign out shows "Unable to sign out." and the person stays signed in. It isn't retried when signal returns.

Fleet Officers have no job order access (tech design §5). Only those with the approval permission see Job orders, through "Awaiting my approval" and the job orders it links to.

## 2. Sitemap
```text
app/
├── (public)/
│   └── login/                          /login
└── (app)/                              signed in (session cookie); layout loads /auth/me
    ├── change-password/                /change-password          forced when mustChangePassword
    ├── profile/                        /profile
    ├── (office)/                       Admin, Fleet Officer, Maintenance Officer, Viewer; sidebar layout
    │   ├── dashboard/                  /dashboard
    │   ├── expiring/                   /expiring
    │   ├── vehicles/                   /vehicles
    │   │   ├── new/                    /vehicles/new             redirects to /vehicles
    │   │   └── [vehicleId]/            /vehicles/{id}            profile with tabs (?tab=)
    │   │       └── edit/               /vehicles/{id}/edit       redirects to the profile
    │   ├── compliance/                 /compliance
    │   ├── drivers/                    /drivers
    │   │   ├── new/                    /drivers/new              redirects to /drivers
    │   │   └── [driverId]/             /drivers/{id}
    │   │       └── edit/               /drivers/{id}/edit        redirects to the driver
    │   ├── assignments/                /assignments
    │   ├── fuel/                       /fuel
    │   │   ├── new/                    /fuel/new                 redirects to /fuel
    │   │   └── [fuelEntryId]/          /fuel/{id}                details; edit in a Dialog
    │   │       └── edit/               /fuel/{id}/edit           redirects to the entry
    │   ├── job-orders/                 /job-orders               (?awaitingMyApproval=true)
    │   │   ├── new/                    /job-orders/new           (?fromChecklist={id})
    │   │   └── [jobOrderId]/           /job-orders/{id}
    │   │       └── edit/               /job-orders/{id}/edit
    │   ├── checklists/                 /checklists
    │   │   └── [checklistId]/          /checklists/{id}
    │   ├── car-washes/                 /car-washes
    │   │   ├── new/                    /car-washes/new           redirects to /car-washes
    │   │   └── [carWashId]/            /car-washes/{id}
    │   ├── spare-parts/                /spare-parts
    │   │   ├── new/                    /spare-parts/new          redirects to /spare-parts
    │   │   └── [sparePartId]/          /spare-parts/{id}         details and ledger
    │   ├── vendors/                    /vendors                  list with create/edit dialogs
    │   ├── mechanics/                  /mechanics                list with create/edit dialogs
    │   ├── reports/                    /reports
    │   └── admin/
    │       ├── users/                  /admin/users
    │       │   ├── new/                /admin/users/new
    │       │   └── [userId]/           /admin/users/{id}
    │       ├── lookups/                /admin/lookups            tabs per type (?type=)
    │       ├── settings/               /admin/settings
    │       └── audit-log/              /admin/audit-log
    └── (driver)/                       Driver only; phone layout with bottom tabs
        └── m/                          /m                        Home
            ├── trips/                  /m/trips
            │   ├── new/                /m/trips/new
            │   ├── end/                /m/trips/end?id={id}      end trip (odometer out); ?start={localId} for a trip started offline
            │   └── [checklistId]/      /m/trips/{id}             view
            │       ├── end/            /m/trips/{id}/end         redirects to /m/trips/end?id={id}
            │       └── edit/           /m/trips/{id}/edit        edit an open trip
            ├── wash/                   /m/wash
            │   └── new/                /m/wash/new
            ├── outbox/                 /m/outbox                 entries saved on the phone (US-43)
            └── vehicle/                /m/vehicle
```

**Route protection** (pack: middleware plus server layout checks):
- No session → `/login?next={path}`. `next` must be a relative in-app path (no open redirect).
- If the user signs in again in another tab while a form is open, the form still saves (NFR-11). If someone else signed in, nothing is saved, the typed values stay, and the message says to sign them out, sign in with the form owner's account, and save again. The same check covers a form opened by a link in the old tab.
- `mustChangePassword` → `/change-password` for every route except sign-out.
- Driver opening an office route → `/m`. Office role opening `/m/*` → `/dashboard`.
- A route the role can't use → the forbidden state, inside the layout.
- After sign-in: Drivers go to `/m`, everyone else to `/dashboard` (AC-01.1).

## 3. Pages
**Standard states**, used by every page unless noted:
- **Loading:** skeletons shaped like the content (Skeleton). Tables show 8 skeleton rows.
- **Empty:** *app* EmptyState with a one-line message and the page's main action, if the user may do it.
- **Error:** *app* ErrorState with the API `message`, the request id in small text, and a Retry button.
- **Forbidden:** *app* ForbiddenState: "You don't have access to this page" and a link home (PRD F1 edge case).
- **Not found:** a 404 from the API (missing or hidden record) → `not-found.tsx`: "This record doesn't exist or you can't see it."
- **Lists:** filters, sort, and page live in URL query parameters, so links can be shared and Back works. Tables follow shadcn's data-table: *app* DataTable (TanStack Table on the shadcn Table, server-side sorting through DataTableColumnHeader), a toolbar of a search field, DataTableFacetedFilter buttons, and Clear filters, and DataTablePagination.

### `/login`: Sign in
- Roles: public
- Data: none · Action: `POST /auth/login`, then `GET /auth/me`
- States: submitting (button spinner, fields disabled) · INVALID_CREDENTIALS and ACCOUNT_INACTIVE shown as an Alert above the form · RATE_LIMITED shows "Too many attempts. Try again in a few minutes."
- Layout: a white card on the canvas holding the logo, title, and form. Below it, one line of facts: today's Asia/Manila date, a Dev or Staging tag taken from the host (none on production), and "Forgot your password? Your administrator can reset it." `/change-password` uses the same card and line without the password note.
- Components: Card, Form, Input, Button, Alert
- Stories: US-01

### `/change-password` and `/profile`
- Roles: `/change-password` for any signed-in user; `/profile` has no page of its own: it goes to `/dashboard?settings=account`, or `/m?settings=account` for Drivers, which opens Account settings.
- Data: `GET /auth/me` · Actions: `POST /auth/password`
- States: change-password, when forced, shows "Set a new password to continue" and has no navigation. WRONG_CURRENT_PASSWORD shows on its field and moves focus there.
- Components: Card, Form, Input (password with show/hide), Button
- Stories: US-02, AC-02.3

### Account settings (window over any page)
- Roles: any signed-in user. The role picks the contents.
- Opened from the account menu (Account settings, Your access, or Shortcuts and tours, which is Help for Drivers). Office roles can also press Ctrl/⌘+Shift+, when no other dialog or menu is open. `?settings=account` also opens it, and closing it removes that from the address. Going to another page closes it.
- Data: the session (`GET /auth/me`) · Actions: `PATCH /auth/profile`; Change password opens `/change-password`
- Layout: Dialog size `xl`, full screen on phones. Search and the sections on the left (a row above the rows below 768 px), setting rows on the right.
  - Account: Profile (initials, first, middle, and last name, job title), Work (username with Copy, role, department, and job order approval for office roles), Password. Saving sends only the changed fields, so it never undoes someone else's change to another field.
  - Your access: every sidebar area with View only, View and edit, View and approve, View, edit, and approve, View and export, or No access. The Admin group shows only to Admins. Drivers see Your trips, Your car washes, and Assigned vehicle.
  - Appearance: Light, Dark, System, and Collapse the sidebar (office roles, not on phones).
  - Shortcuts and tours: the keyboard shortcuts, Reset tours, and Clear recent plate searches (both for this browser). For Drivers this is Help: Reset tours and Open Outbox.
- Offline (Drivers): the window, the theme, and Open Outbox work. Saving the profile shows an error and keeps the draft. The service worker never stores Home with settings open.
- States: while the profile has unsaved changes, a bar with Discard and Save profile shows in every section. A failed save opens Account and focuses the field; an error without a field shows in that bar. Search with no match shows "No settings match your search." Escape in the search clears it first. Focus returns to the account menu, to the navigation button on office phones, or to the field the shortcut was pressed in.
- Stories: US-02, AC-02.4

### `/dashboard`: Fleet readiness
- Roles: office roles
- Data: `GET /dashboard?from&to`. Hide unavailable sections and show inline retry for authorized sections listed in `sectionErrors`.
- Layout, top to bottom:
  - "Awaiting my approval" banner (approvers, AC-38.6).
  - Fleet status counts as stat cards, each linking to `/vehicles?status=` (AC-38.1).
  - Compliance counts plus a list of the next 10 renewals (registration, insurance, top load) and license expiries (AC-38.2).
  - Job orders: for approval, in progress, on hold. Checklists: flagged, overdue (AC-38.3).
  - Fuel for the range: liters and spend for vehicles vs containers, average price per liter, fleet km/L, and a bar chart of the top 10 vehicles by spend (AC-38.4).
  - Low-stock parts and the 10 latest activity entries (AC-38.5).
- Actions: date range picker (default: current month); every count is a link to its filtered list.
- States: per-card skeletons. A failed section shows an inline error with retry, without breaking the whole page.
- Components: Card, Chart (bar), Badge, Table, Popover + Calendar (range), Alert
- Stories: US-38

### `/expiring`: Expiring and expired
- Roles: office roles
- Data: `GET /reminders` (kind, status; most urgent first)
- Actions: open the vehicle's compliance tab, or the driver page
- Empty: "Nothing is expiring soon." (the window is in Admin settings, which other office roles can't read)
- Components: DataTable, *app* ComplianceBadge, Tabs (All · Registration · Insurance · Top load · Licenses)
- Stories: US-13, AC-13.1

### `/vehicles`: Vehicles
- Roles: office roles
- Data: `GET /vehicles` (q, ownership tabs Company/Personal, status, category, company, partner, compliance; plate ascending)
- Actions: New vehicle opens the New vehicle Dialog (create Vehicle, §4.3) and opens the profile after a save; row → profile; each row's ⋯ menu has Edit (Edit vehicle Dialog, update Vehicle) and View profile
- Columns: plate, brand and model, category, status (*app* VehicleStatusBadge), current driver, compliance (*app* ComplianceBadge, from T-1.8; "—" until then), latest odometer (header "Odometer"), and the ⋯ actions menu. The Personal tab shows plate, brand and model, owner, and department.
- Filters: status, category, company, and partner (faceted, single choice), plus compliance from T-1.8.
- Empty: "No vehicles yet. Register the first one." Filtered empty: "No vehicles match these filters" plus Clear filters.
- Components: Tabs, DataTable, DataTableFacetedFilter, Badge, Input (search), DropdownMenu (row actions)
- Stories: US-08

### New vehicle and Edit vehicle Dialogs: Vehicle form
- Roles: Admin, Fleet Officer
- Opened from **New vehicle** on `/vehicles` and **Edit vehicle** on `/vehicles/{id}`, like the Add user and Edit Dialogs. Outside clicks don't close them, so typed values are kept. `/vehicles/new` redirects to `/vehicles` and `/vehicles/{id}/edit` to the profile.
- Data: `GET /lookups` (VEHICLE_COMPANY, VEHICLE_CATEGORY, PARTNER, DEPARTMENT); edit uses the loaded vehicle
- Actions: `POST /vehicles` / `PATCH /vehicles/{id}`. Form: §4.3. Edit closes the Dialog and the profile shows the saved values.
- Stories: US-04, US-05

### `/vehicles/{id}`: Vehicle profile (the hub)
- Roles: office roles
- **Header:** `GET /vehicles/{id}`: plate, brand and model, status badge, manual-status reason, current driver (link), compliance badges with days left, latest odometer.
- **Header actions:**
  - Edit vehicle: Dialog, §4.3 (update Vehicle).
  - Set or clear manual status: Dialog → `PUT` / `DELETE /vehicles/{id}/manual-status`.
  - Assign or transfer a driver: Dialog, §4.8.
  - New job order: `/job-orders/new?vehicleId=`.
  - Record fuel: the New fuel entry Dialog (§4.9) with the vehicle prefilled.
- **Vehicle details card**, between the header and the tabs: company, category, partner, MV number, OR number, and Has top load; owner, department, and Has top load for a Personal vehicle.
- **Tabs** (`?tab=`); each loads its own data:

  | Tab | Data | Notes |
  |---|---|---|
  | Overview | `GET /vehicles/{id}/summary?from&to` | Fuel liters, spend, distance, km/L; maintenance cost (AC-06.2, AC-06.3). A bar chart shows liters per month in the range, for roles that read fuel |
  | Compliance | `GET /vehicles/{id}/compliance-periods` | Registration, Insurance, and Top load timelines list Upcoming, Active, Expiring, Expired, and Voided periods. Each period offers **View document** and **Download**. Add, edit, and void actions follow §4.6. Without **Has top load**, the Top load section says "Not applicable" and has no Add; its existing periods stay listed and can still be edited or voided (AC-46.2, AC-46.3). |
  | Job orders | `GET /job-orders?vehicleId=` | Number, type, status, total for orders requested in the range; the range total (non-cancelled) comes from `GET /vehicles/{id}/summary` |
  | Fuel | `GET /fuel-entries?vehicleId=` | With totals from `meta.totals` |
  | Trips | `GET /checklists?vehicleId=` | Flagged and overdue badges |
  | Car washes | `GET /car-washes?vehicleId=` | Photo thumbnails |
  | Parts | `GET /stock-movements?vehicleId=` | Issued and returned parts (AC-35.3) |
  | Assignments | `GET /assignments?vehicleId=` | Driver history |
  | History | `GET /vehicles/{id}/history` | Plain-word change log (AC-40.3) |

- Personal vehicles show only Overview (fuel only), Fuel, and History, with no status or compliance (BR-07a).
- Each tab appears once its data exists: M1 ships Compliance and History (History only for Personal vehicles); the others join with their tasks.
- The header shows Registration, Insurance, and (where it applies, BR-40) Top load status (AC-06.1).
- ComplianceBadge: Not applicable is plain secondary text; Active or Compliant is plain secondary text ("Valid to 14 Mar 2027"); Expiring soon is `warning` ("Expires in 12 days"); Expired ("Expired 24 Nov 2026") and Missing are `danger`; Upcoming is `neutral` ("Starts 11 Dec 2026").
- States: tab-level loading, empty ("No fuel entries for this vehicle in this range"), and error. A Disposed vehicle gets a banner, and the create actions are hidden (AC-07.5).
- Components: Card, Tabs, Badge, DataTable, Dialog, AlertDialog, Chart (fuel by month), DropdownMenu (actions), *app* HistoryList, *app* FileLink
- Stories: US-06, US-07, US-09 to US-11, AC-35.3, AC-40.3

### `/compliance`: Compliance board
- Roles: office roles
- Data: `GET /compliance` (overall, type, status, q; most urgent first)
- Columns: Plate, Vehicle, Registration, Insurance, Top load (Not applicable where BR-40 excludes it), Overall
- Filters: a Type select (All types · Registration · Insurance · Top load). With All types the status tabs filter `overall`; with a type they filter that type's `status`, and Top load adds a Not applicable tab (AC-12.1)
- Actions: row → vehicle Compliance tab; the row's ⋯ menu offers "Add registration period", "Add insurance period", and, where top load applies, "Add top load period" (create CompliancePeriod)
- Empty: "No company vehicles yet."
- Components: DataTable, ComplianceBadge, Select, Tabs (All · Expired · Expiring soon · Missing, plus Not applicable for Top load)
- Stories: US-12

### `/drivers` and `/drivers/{id}`
- Roles: office roles read; Admin and Fleet Officer create and edit
- New driver on `/drivers` and Edit on `/drivers/{id}` open Dialogs (§4.7); each row's ⋯ menu has Edit and View details. `/drivers/new` redirects to `/drivers` and `/drivers/{id}/edit` to the driver.
- Data: `GET /drivers` (q, active, partner, license status, has vehicle) · `GET /drivers/{id}` · `GET /drivers/{id}/licenses` · `GET /assignments?driverId=` · `GET /drivers/{id}/history`
- Detail shows names, partner, license number (masked for roles without the field), license type and dates with a status badge, current vehicle, and assignment history. Admin and Fleet Officer also see birthdate, contact number, and the **License history** (US-47, #299). It lists every license entry, latest expiry first: "Valid until {date}" and a status like a compliance period (#321): plain **Current** on the current license (BR-41), an **Expiring soon** warning badge on it inside the reminder window, and plain "Expired {date}" on any entry past its expiry, like "Ended" (the driver header keeps the Expired badge), front and back (**View front** and **View back** open an in-app dialog for the PDF, JPG, or PNG; **Download front** and **Download back** save each original), and "Added by {name} on {date}", or "Added before license history" for entries the migration created (#321). Voided entries are struck through with their reason. **Load older licenses** shows when there are more. The License section's expiry and status badge describe the current license.
- The History tab shows masked audit entries for the driver (AC-40.3).
- For Admins and Fleet Officers, the Person section has a **Login** row: "Has login" or "No login" (AC-25.6). Admins also get **Open user** (to `/admin/users/{id}`) when there is one.
- Actions:
  - Create login (Admin; active, non-anonymized driver without a login): the Add user Dialog (§4.2) with the Driver role and this driver picked. After a save, the Login row updates.
  - Edit: Dialog, §4.7.
  - Deactivate: AlertDialog warns "This also ends the current assignment" → `POST /drivers/{id}/deactivate`.
  - Activate.
  - Anonymize (Admin, inactive only): AlertDialog asking to type the driver's last name → `POST /drivers/{id}/anonymize`.
  - Assign vehicle: Dialog, §4.8.
  - Add renewed license (Admin and Fleet Officer; active, non-anonymized driver): Dialog, §4.7a → `POST /drivers/{id}/licenses`.
  - Edit on a license entry that isn't voided: Dialog, §4.7a → `PATCH /driver-licenses/{id}`.
  - Void on a license entry that isn't voided: reason Dialog ("Void this license?", "It stays in the license history as Voided and stops counting.") → `POST /driver-licenses/{id}/void`. LAST_LICENSE and LICENSE_BEFORE_ISSUE show in the Dialog.
- Empty: "No drivers yet."
- Components: DataTable, Card, Badge, Dialog, AlertDialog, *app* FileLink, *app* HistoryList
- Stories: US-25, US-26, AC-25.5, NFR-08

### `/assignments`: Assignment history
- Roles: office roles
- Data: `GET /assignments` (driver, vehicle, current only, date range)
- Actions: New assignment (Dialog, §4.8); "Release" on current rows (AlertDialog with an optional note → `POST /assignments/{id}/end`)
- Components: DataTable, Combobox filters, Dialog, AlertDialog
- Stories: US-26

### `/fuel` and `/fuel/{id}`
- Roles: Admin and Fleet Officer (create and edit), Viewer (read)
- List data: `GET /fuel-entries`: date range (default current month), consumer type, vehicle, container, department, site area, station, driver, "Missing invoice" toggle, and search on PO or invoice. A totals strip shows liters, PO amount, and actual amount from `meta.totals` (AC-16.1).
- Columns: date, consumer, odometer, liters, actual amount, price/L, PO no., invoice (a "Missing" warning badge when empty), department
- Actions: New entry opens the New fuel entry Dialog (§4.9); row → `/fuel/{id}`, a detail page whose Edit opens the same Dialog. Each row's ⋯ menu has Edit and View details, plus "Add invoice" on rows that lack one (a small Dialog with the invoice field). `/fuel/new` redirects to `/fuel`.
- Detail: the header shows the actual amount, liters, consumer, purchase date, and price per liter. The card doesn't repeat them: Purchase (charged to, odometer, driver), Payment (PO number and amount, sales invoice or a "Missing" badge, station), and Charge to (department, site area, note).
- Empty: "No fuel entries this month."
- Components: DataTable, DataTableFacetedFilter, Switch, Badge, Dialog, DropdownMenu (row actions), *app* MoneyText
- Stories: US-14 to US-16

### `/job-orders`: Job orders
- Roles: Admin and Maintenance Officer (manage), Viewer (read), approvers (read and approve)
- Data: `GET /job-orders`: status chips (one status at a time, matching the API's `status` filter), service type, vehicle, mechanic, date range, search. "Awaiting my approval" is a tab that uses `awaitingMyApproval=true`.
- Columns: number, vehicle, type, status (*app* JobOrderStatusBadge), mechanic, date requested, total
- Actions: New job order (create JobOrder)
- Empty: "No job orders yet." Awaiting tab empty: "Nothing is waiting for your approval."
- Components: Tabs, DataTable, pill Buttons with `aria-pressed` (status chips), Badge
- Stories: US-24, AC-19.2

### `/job-orders/new` and `/job-orders/{id}/edit`: Job order form
- Roles: Admin, Maintenance Officer
- Header: Breadcrumb (Job orders › New job order, or Job orders › {number} › Edit), then the title.
- Data: `GET /vehicles?ownership=COMPANY`, `GET /drivers?isActive=true`, `GET /mechanics?isActive=true`, `GET /spare-parts?isActive=true` (part picker). With `?fromChecklist=`, also `GET /checklists/{id}` to prefill (AC-29.2): vehicle, driver, odometer (out if the trip ended, otherwise in), and a complaint such as "From trip checklist 24 Nov 2026: Brakes: Bad; Tires: For repair". The form shows "Linked to trip checklist" and sends `sourceChecklistId`.
- Action: `POST /job-orders` / `PATCH /job-orders/{id}` (§4.10)
- Stories: US-17, US-18, AC-21.5, AC-29.2, AC-17.4

### `/job-orders/{id}`: Job order detail
- Roles: anyone who can read job orders
- Data: `GET /job-orders/{id}`, `GET /job-orders/{id}/events`, `GET /job-orders/{id}/receipts`, `GET /job-orders/{id}/history`
- Layout:
  - Header: number, status badge, vehicle link with brand and model, service type, totals.
  - Lifecycle stepper: Draft → For approval → Approved → In progress → Completed.
  - A return-note Alert when present.
  - Details card: Request (complaint first, then the short facts and Approved by once approved) and Work ("No work recorded yet." until it has a value), with "From trip checklist" linking to `/checklists/{id}` when the job order came from one. People (created, submitted, and completed by) shows only when the timeline has no Created event, as on imported job orders, or can't load.
  - Materials table with subtotal, other cost, and total.
  - Receipts grid. **View receipt** opens a PDF or image dialog. **Download** saves the original file.
  - Timeline from events, beside the details on wide screens and below them on small ones.
  - History tab.
- Actions come only from `allowedActions` (never decided in the browser):

  | Action | UI | Endpoint |
  |---|---|---|
  | Edit | → edit page | – |
  | Submit | Button | `POST …/submit` |
  | Approve | Button, approvers; sends the `updatedAt` first shown as `expectedUpdatedAt`, even when the page refreshed in the background (AC-20.6) | `POST …/approve` |
  | Return | Dialog, required note | `POST …/return` |
  | Start | Dialog, start date (default today) | `POST …/start` |
  | Hold | Dialog, required reason | `POST …/hold` |
  | Resume | Button | `POST …/resume` |
  | Complete | Dialog, completion date; lists the stock parts, and says that quantities already issued aren't issued again | `POST …/complete` |
  | Cancel | Dialog with a required reason and a destructive button, like voiding a compliance period | `POST …/cancel` |
  | Change JO number | Dialog, the `JO-{YYYY}-` prefix from the date requested and a required 4-digit sequence prefilled with the current one; offered on every status, Completed and Cancelled included (AC-17.5) | `POST …/number` |
  | Print | Opens the PDF in a new tab | `GET …/pdf` |
  | Attach receipts | *app* FileUploadField (multi, 1–10) → `POST /files` each, then `POST …/receipts` | |
  | Remove receipt | AlertDialog | `DELETE …/receipts/{receiptId}` |

- Errors:
  - 409 JOB_ORDER_STATE_CHANGED → toast "This job order was already {status}" and the page refetches (AC-20.3). When the job order was edited since the approver opened it, the toast asks them to review the latest version (AC-20.6).
  - 422 INSUFFICIENT_STOCK → the Complete dialog lists the short parts with available quantities.
  - 403 on self-approval → toast with the API message.
  - 409 CONFLICT on Change JO number → "This JO number is already in use." under the field; the Dialog stays open.
  - 422 CONFIRMATION_REQUIRED (JO_NUMBER_JUMP) on Change JO number or the job order form → the shared confirmation dialog; Confirm resends with the warning.
- Components: Card, Badge, *app* Stepper, Table, Dialog, AlertDialog, Alert, Tabs, *app* FileUploadField, *app* Timeline
- Stories: US-19 to US-23, BR-23

### `/checklists` and `/checklists/{id}`
- Roles: office roles (Admin and Maintenance Officer edit)
- List data: `GET /checklists` (vehicle, driver, status, "Has issues", "Overdue", date range). Sort by Started, with the newest first by default. Flagged rows show an "Issues" urgency badge. Overdue rows show an "Overdue" warning badge.
- Detail: trip details and trip notes (tools, remarks, comments) as detail cards, inspection grid (11 items, colored by result), odometer in and out with photo thumbnails (Dialog to enlarge).
- Detail actions:
  - Edit (Admin and Maintenance Officer): an `lg` Dialog with the §4.11 fields on one scrolling page; a changed reading keeps its photo unless a new one is taken, and a Completed checklist's odometer out can be corrected too, with the trip distance updating as either reading is typed. A correction that makes the trip over 1,000 km asks for confirmation first (AC-28.3); over 10,000 km it's refused on the odometer out (AC-28.4). A reading raised above a later trip's odometer in is refused (AC-30.4).
  - Complete for the driver: a Dialog with the End trip fields.
  - "Create job order" on flagged checklists → `/job-orders/new?fromChecklist={id}` (AC-29.2).
- Components: DataTable, Badge, Card, Dialog, *app* InspectionGrid
- Stories: US-29, US-30

### `/car-washes` and `/car-washes/{id}`
- Roles: office roles (Admin and Maintenance Officer create and edit)
- Data: `GET /car-washes` (vehicle, driver, dates) · `GET /car-washes/{id}` · `GET /car-washes/vehicle-options` for the form
- Actions: New and Edit open the Car wash Dialog (§4.12, with a driver picker for office roles). `/car-washes/new` redirects to `/car-washes`. Drivers file car washes on the phone page `/m/wash/new`.
- Detail: the wash date is in the header; the card shows vehicle, driver, location, recorded by, notes, and the photo.
- Components: DataTable (with thumbnail column), Card, Dialog
- Stories: US-32

### `/spare-parts` and `/spare-parts/{id}`
- Roles: Admin and Maintenance Officer (manage), Viewer (read)
- List data: `GET /spare-parts` (search, "Low stock" toggle, active, vendor). Columns: code, name, unit, condition, current stock (red when at or below minimum), last unit price.
- Detail: `GET /spare-parts/{id}` and `GET /stock-movements?sparePartId=`. A Part details card (stock, unit, condition, source, default vendor, last unit price, remarks) plus the ledger table: type, quantity change (+/−), stock after, vehicle or vendor, job order, by, date.
- The History tab reads `GET /spare-parts/{id}/history` and shows masked audit entries for the part (AC-40.3).
- Actions: New spare part on the list and Edit details on the part open Dialogs (§4.13); `/spare-parts/new` redirects to `/spare-parts`. Record movement: a Dialog with type tabs Receive · Issue · Return · Adjust (§4.14).
- `/spare-parts/{id}/edit` redirects to the part.
- Empty ledger: "No stock movements yet. Record the first delivery."
- Components: DataTable, Card, Dialog, Tabs, Badge, Switch
- Stories: US-33 to US-35

### `/vendors` and `/mechanics`
- Roles: Admin and Maintenance Officer (manage), Viewer (read)
- Data: `GET /vendors`, `GET /mechanics` (search, active)
- Actions: create and edit in a Dialog (§4.15); deactivate and reactivate with a Switch in the edit dialog. An edit sends only the changed fields, so it never undoes someone else's change to another field.
- Legacy `/new` and `/{id}/edit` URLs redirect to their corresponding list.
- Components: DataTable, Dialog, Form, Switch
- Stories: US-36

### `/reports`: Reports
- Roles: Admin, Fleet Officer, Viewer (all types); Maintenance Officer (job orders, job orders with materials, spare parts, stock ledger, checklists, car washes)
- Data: report types filtered by the CASL rules. Dates use the Asia/Manila calendar. Users can pick This month or Last month, enter dates manually, or clear the range.
- Actions: choose a report and optional filters. A vehicle is required for the vehicle summary. **Preview report** calls `GET /reports/{type}/preview` and shows the applied filters, sample size, and worksheet tabs for workbooks with several sheets. `Download .xlsx` uses the same filters to export the full workbook.
- States: preview shows loading, empty, or error feedback. Changing filters prompts the user to refresh the preview. A failed request keeps the selected filters. REPORT_TOO_LARGE prompts the user to narrow the range.
- Components: Combobox, DatePicker, Button, Tabs, Table
- Stories: US-39

### `/admin/users`, `/admin/users/new`, `/admin/users/{id}`
- Roles: Admin
- Data: `GET /users` (search, role, active, approver) · `GET /users/{id}` · `GET /drivers?isActive=true` (driver link picker)
- The directory shows the user count under the page title and **Add user** beside it. Its toolbar holds a search field (accessible name **Search users**, placeholder **Search name or username**) and **Role**, **Status**, and **Approval** faceted filter buttons (single choice each; the chosen value shows in the button). The row wraps on smaller screens.
- **Clear filters** appears at the end of the filter row when a search or filter is applied. **No matching users** also offers the action. Clearing returns to page one and keeps the sort and rows per page. Sorting uses the Name and Username column headers (Ascending or Descending) and is kept in the URL; the default is last name A to Z.
- Columns: Name (links to `/admin/users/{id}`; sortable by last name), Username (mono; sortable), Role, Department, Job order approval ("Can approve" pill or blank), Status (Active with the done check, Inactive with the neutral minus), and **Actions**. Loading shows skeleton rows at the real row height.
- **Add user** opens a Dialog with the user form (§4.2). A save also refreshes the driver picker and the linked driver's record, so the driver shows "Has login" at once. After a successful create, the Dialog shows the temporary password once with a copy button, then offers **Done** and **Open user**; the new row appears in the list. A failed save keeps the entered values. `/admin/users/new` redirects to `/admin/users`.
- Each row's **Actions** menu (DropdownMenu, labeled "Actions for {username}") offers Edit (the user form in a Dialog, sending only changed fields), Reset password, Deactivate or Activate, and View details. When a Dialog opened from the menu closes, focus returns to the menu button.
- Actions: create and edit (§4.2); deactivate and activate (AlertDialog); reset password (Dialog showing a generated temporary password once, with a copy button). `/admin/users/{id}` is a read-only summary: a header with initials, the full name, the username (mono), role, and status, with Reset password, **Edit user** (the Edit Dialog), and a ⋯ menu holding Deactivate or Activate; then Person (full name, job title, department) and Access sections with each label above its value ("—" when empty). Access shows whether the password is still temporary (warning tone) and job order approval with its rule. Loading shows skeleton fields in the same layout.
- Errors: LAST_ADMIN, DRIVER_ALREADY_LINKED → Alert in the form
- Components: DataTable, Form, Select, Switch, Combobox, Dialog, AlertDialog, DropdownMenu
- Stories: US-03

### `/admin/lookups`
- Roles: Admin
- Data: `GET /lookups?type=` with tabs for the 7 types (`?type=`)
- Actions: add (inline row), rename (row icon button turns the name into an input with Save and Cancel), reorder (drag a row by its handle, mouse, touch, or keyboard, per ADR-0007; values whose position changed get sortOrder = position), Sort A–Z (button at the right end of the tab row; after a confirm, puts every value, active and inactive, in natural case-insensitive name order, "Site 2" before "Site 10", and saves only the values that moved), deactivate (Switch) → `POST` / `PATCH /lookups`
- Each tab lists every value of its type, active and inactive, in sortOrder; forms elsewhere offer only active values and keep a record's current one.
- Errors: CONFLICT on a duplicate name, shown on the field
- Components: Tabs, Table, Input, Switch, Button
- Stories: US-37

### `/admin/settings`
- Roles: Admin
- Data: `GET /settings`, which includes the last reminder run with status, attempts, and error. A "Last reminder email" section shows it; a failed run shows an Alert that in-app reminders still work and it retries every 30 minutes until 18:00.
- Action: `PATCH /settings` (reminder window 1–180 days, send time up to 18:00)
- Components: Card, Form, Input (number), Select (time), Alert (last run failed)
- Stories: BR-09, AC-13.4

### `/admin/audit-log`
- Roles: Admin
- Data: `GET /audit-logs` (actor, record type, action, date range)
- Date filters: From and To use the shared calendar with month and year dropdowns. Each filter can be cleared independently, and the selected dates are inclusive in Asia/Manila.
- Actions: expand a row to see before/after values (masked)
- Components: DataTable, Collapsible, Combobox, Popover + Calendar
- Stories: US-40

### Driver: `/m`: Home
- Data: `GET /auth/me` (assigned vehicle), `GET /checklists/new-context`, `GET /checklists?pageSize=5`; for the offline forms it also loads and keeps `GET /lookups?type=SITE_AREA&isActive=true`, `GET /car-washes/vehicle-options`, and the open trip's `GET /checklists/{id}`
- Layout: greeting; assigned vehicle card with plate, model, and registration and insurance badges; one big primary button:
  - no open trip → **Start trip** (`/m/trips/new`);
  - an open trip → **End trip** (`/m/trips/end?id={id}`), with "Overdue" if it's more than 24 h old.
  The button counts the Outbox too: a start trip waiting on the phone shows **End trip** (`/m/trips/end?start={localId}`), and an end trip waiting on the phone shows **Start trip**.
  Below that, the 5 recent trips.
- Outbox (US-43, AC-43.4): when the signed-in driver has entries on the phone, a card above the trip button shows "{n} waiting to send" and "{n} need attention"; each opens `/m/outbox`. Hidden when both are zero.
- Offline (AC-42.6): the assigned vehicle and open trip come from the copy saved on the last online visit.
- The registration and insurance rows show skeletons while the vehicle loads and "—" when it can't, so the trip button never moves.
- Empty: no assigned vehicle → "No vehicle assigned. You can still start a trip with an available vehicle."
- Install (iOS Safari, not added to the home screen): a dismissible card above the vehicle card, "Install Ignition: tap Share, then Add to Home Screen." Hidden in the installed app and on other browsers; Chrome on Android offers its own install prompt.
- Components: Card, Button (lg, full width), Badge
- Stories: US-27, US-28, AC-06.4, US-41

### Offline page (`/offline.html`, service worker fallback)
- Shown by the driver phone's service worker when a page isn't cached and there's no signal: sign-in and office pages, or a driver page that isn't cached. The driver home (`/m`), once opened online, loads from the cache (AC-41.4).
- Content: "You're offline. Signing in and office pages need signal." with a link back to the driver home.
- Stories: US-41

### Driver: `/m/outbox`: Outbox
- Data: the outbox on the phone (IndexedDB), only the signed-in driver's entries (BR-38). No API reads; Send now runs the outbox send.
- Layout: two groups, **Waiting to send** and **Needs attention**, oldest first. Each entry shows its kind (Start trip, End trip, Car wash), plate, and capture time; a Needs attention entry also shows the reason (the server's message and field details).
- Actions:
  - **Send now** (top): sends waiting entries. If the session has expired, shows "Sign in to send. Your entries stay on this phone." with a link to `/login` (AC-43.3). If some entries couldn't be sent yet, shows "Some entries couldn't be sent yet. They stay on this phone."
  - **Retry** (Needs attention, after a capture time ahead of the server or repeated server errors): sends the same entry again, without editing it (AC-42.7).
  - **Edit** (Needs attention): opens the same form prefilled (`/m/trips/new?entry={localId}`, `/m/trips/end?entry={localId}`, or `/m/wash/new?entry={localId}`). Saving puts the entry back in Waiting to send, in its original place, with a new Idempotency-Key, and uploads its photos again.
  - **Discard** (any entry): AlertDialog "Discard this entry? It will not be sent." Discarding a start trip that has a waiting end trip says so and discards both.
- Empty: "Nothing waiting. Everything you filed has been sent."
- Works offline (BR-36).
- Components: Card, Button, Badge, AlertDialog, Alert
- Stories: US-42, US-43

### Driver: offline forms (US-42, BR-36)
- Only new trip, end trip, and new car wash work without signal. They load their context on the client and keep the last copy on the phone: new-context (assigned vehicle or available vehicles, open trip, last odometer out), active site areas, car wash vehicle options, and the open trip's odometer in (AC-42.6). With no saved copy, that data loads by itself when signal returns. New trip shows "Origin and Destination couldn't load. Check your signal and try again." with a Try again button, and both fields stay disabled until the site areas load.
- Without signal, or when the driver already has entries waiting, saving runs the same form checks (required fields, photo type and size, odometer in not below the last odometer out, odometer out not below odometer in, and the confirmation over 1,000 km) and keeps the entry and its photos in the Outbox, with the toast "Saved on this phone · Waiting to send" (AC-42.1). A photo that can't upload shows "Saved on this phone".
- New trip is blocked while a trip is open on the server, or while a start trip without its end is in the Outbox (Waiting to send or Needs attention).
- The driver home saves the context copies while online, so the forms open offline even if the driver never opened them with signal. Signing in clears cached driver pages, so a previous driver's pages never open for the next one.
- Online saves behave as before.

### Driver: `/m/trips`, `/m/trips/new`, `/m/trips/{id}`
- Data: `GET /checklists` (own only) · `GET /checklists/new-context` · `GET /lookups?type=SITE_AREA&isActive=true` · `GET /checklists/{id}`
- New trip: a step-by-step form (§4.11): vehicle → odometer and photo → inspection → tools → remarks → review.
- Trips list: cards (date, plate, Open, Overdue, or Completed, distance), newest first, with "Load more".
- Trip detail: read-only summary. An open trip offers "Edit" (`/m/trips/{id}/edit`) and **End trip** (`/m/trips/end?id={id}`, odometer out with photo; the old `/m/trips/{id}/end` redirects there). Form pages (`new`, `edit`, `end`) hide the bottom tabs so the sticky action bar owns the bottom of the screen; toasts on phones sit above the tab bar. Edit reuses the step form prefilled and saves only the changed fields; a changed odometer in keeps its photo unless a new one is taken.
- Errors: CHECKLIST_OPEN_EXISTS (the vehicle or the driver has an open trip) → message with a link to the open trip. When the open trip is another driver's, the API sends no id, so the message asks the driver to have the motorpool complete it, with no link. In the Outbox, a refused start shows the same reason, with **Open that trip** for the driver's own open trip. ODOMETER_BELOW_PREVIOUS shows on the odometer field with the last reading.
- Components: Card, Form, ToggleGroup (Good / Bad / For repair, large tap targets), *app* CameraField, Progress (steps), Button
- Stories: US-27, US-28, AC-30.3

### Driver: `/m/wash`, `/m/wash/new`
- Data: `GET /car-washes` (own) · `GET /car-washes/vehicle-options` · `GET /checklists/new-context` (the assigned vehicle, loaded on the client so the form opens offline) · `POST /car-washes`
- Form: §4.12, with the vehicle defaulting to the assigned one
- Components: Card, Form, *app* CameraField
- Stories: US-31

### Driver: `/m/vehicle`
- Data: `GET /auth/me` · `GET /vehicles/{assignedVehicleId}` · `GET /checklists?vehicleId={assignedVehicleId}&pageSize=5`
- Shows plate, brand and model, compliance badges with dates (Top load only where it applies), the latest odometer, and the driver's recent trips on the assigned vehicle (AC-06.4). Empty when nothing is assigned.
- Stories: AC-06.4

## 4. Forms

Validation messages appear next to their fields, and the form keeps the draft. Driver and Vehicle dialogs open the relevant tab and focus its control for server field errors. Assign, Transfer, and Release show the 500-character note limit. Fuel and job order pickers include eligible results across API pages and display the assigned driver's name when a vehicle fills that field.

Lookup drag reorder and Sort A–Z save the entire type in one request. A stale or oversized request reloads the current order and shows a message. Compliance history offers **Load older periods**. Renewal waits for the latest active period of the selected type, then keeps the dates in the open draft through later refreshes. If the default coverage dates exceed the supported years, the dialog accepts typed ISO dates.

On the Outbox, **Retry** resends a future capture with its original timestamp, submission key, and uploads. **Discard** is available while photos are uploading and disabled while the record is being submitted. An entry that changed in another tab leaves its open editor visible with Save disabled. If the capture expired, preceded the trip start, has an ambiguous upload, or was already saved with different details, the screen offers guidance to contact the office.
Rules for every form:
- React Hook Form with a Zod schema in `src/features/{feature}/schemas.ts` that mirrors the API schema.
- Errors show under the field on blur and on submit.
- Submit is disabled while pending.
- API `error.details` map onto fields. Other errors appear in a toast with the request id.
- Leaving a dirty form asks for confirmation.
- Field values stay after a failed save.
- On success: a toast plus a redirect to the record (create) or back to the view (edit).

**Shared behaviors:**
- **Confirm warnings:** a 422 `CONFIRMATION_REQUIRED` opens *app* ConfirmWarningsDialog, listing each warning's message. "Confirm and save" resends the same body with `confirmWarnings` set to the listed codes, and "Go back" returns to the form.
- **Uploads (*app* FileUploadField / CameraField):**
  - Picking a file or taking a photo uploads it at once with `POST /files` and the right `category`, with a progress bar. The field stores the returned id, and the form sends the id.
  - Images are resized in the browser first to JPEG with a longest side of at most 1600 px. Odometer and car-wash photos also have a 400,000-byte upload budget.
  - CameraField uses `<input type="file" accept="image/*" capture="environment">`.
  - The field is a drop zone (shadcn Attachment): a file dropped on it uploads just like a picked one, and goes through the same type and size checks. Job order receipts take up to 10 dropped files at once. The hint line below states the allowed types and size.
- **Placeholders:** text inputs show a sample value in the expected shape (plate "ABC 1234", contact "09171234567", amounts "0.00"); free-text fields show a short example. Passwords, dates, and selects have none.
  - Client checks match the server: type and size per category (5 MB, or 10 MB for odometer photos).
  - FILE_TOO_LARGE and FILE_TYPE_NOT_ALLOWED show on the field. A failed upload can be retried without losing the rest of the form.
- **Idempotency:** fuel, job order, checklist, car wash, and stock movement forms make one UUID when the form opens and send it as `Idempotency-Key` on every retry of that submit.
- **Money and decimal inputs:** text inputs with `inputmode="decimal"`, sent as decimal strings and never parsed to JS numbers for money. Display uses `Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })`.
- **Dates:** Popover + Calendar. Values are sent as `YYYY-MM-DD` (Asia/Manila) and timestamps as UTC ISO strings.
- **Pickers:** Combobox (Command in a Popover) with search for vehicles, drivers, mechanics, parts, and lookups, and only active entries offered (INACTIVE_REFERENCE as a fallback error).

### 4.1 Sign in and passwords
| Field | Input | Validation | Notes |
|---|---|---|---|
| Username | Input | required, ≤ 50 | autocomplete `username` |
| Password | Input password | required, ≤ 64 | autocomplete `current-password` |
| Current password | Input password | required | change form |
| New password | Input password | 10–64, must not contain the username | strength hint text, no character-mix rule (BR-02) |
| Confirm new password | Input password | must match | client-only |

### 4.2 User (Add user and Edit Dialogs on `/admin/users`, and `/admin/users/{id}`)
| Field | Input | Validation | Notes |
|---|---|---|---|
| Username | Input | required, 3–50, letters, digits, `.` `_` `-` | CONFLICT → "Username already taken" |
| First, middle, last name | Input | first and last required, ≤ 100 | |
| Job title | Input | ≤ 100 | |
| Department | Combobox | DEPARTMENT lookup | |
| Role | Select | required | |
| Driver record | Combobox | required when role is Driver; hidden otherwise | Hint "The driver this login is for." Drivers linked to another user show "Has login" and are disabled; the user's own driver stays selectable. With no free driver the hint says "No driver without a login. Add the driver under Drivers first." On a new user, picking a driver fills first, middle, and last name (still editable). DRIVER_ALREADY_LINKED |
| Can approve job orders | Switch | disabled when role is Driver | BR-04 |
| Temporary password | Input with show/hide inside and Generate in the label row; full width | 10–64, create only | shown once; Generate makes a readable password such as `k7mp-4xra-93tq` |

The form groups fields into sections, in this order: **Access** (role, driver record, and the approval switch with its explanation), **Person** (first, middle, last name; job title; department), and **Sign-in** (username; temporary password on create, full width, with show/hide inside the field and Generate in its label row). Access comes first because the role decides what the rest of the form needs. Opened from **Create login** on a driver, the form starts with the Driver role, that driver picked, and their name filled in.

### 4.3 Vehicle (New vehicle and Edit vehicle Dialogs)
A new Company vehicle splits the form into tabs: **Vehicle** (ownership, vehicle, company fields), **Registration**, and **Insurance** (the first periods). A failed submit opens the tab with the first invalid field. Personal vehicles and edits have no tabs.

| Field | Input | Validation | Notes |
|---|---|---|---|
| Ownership | RadioGroup (Company, Personal) | required; locked on edit | switches the field set |
| Plate number | Input (uppercased) | required, 2–20 | CONFLICT → "Plate number already registered to {vehicle}" |
| Brand, model | Input | required, ≤ 60 | |
| Company | Combobox | required (Company) | VEHICLE_COMPANY |
| Category | Select | required (Company) | VEHICLE_CATEGORY |
| Partner | Select | optional | PARTNER |
| MV number, OR number | Input | ≤ 30 | Company |
| Has top load | Switch | Company only (BR-40) | A Personal vehicle that already has it on can turn it off |
| Owner first, middle, last name | Input | first and last required (Personal), ≤ 100 | |
| Owner department | Combobox | required (Personal) | DEPARTMENT |
| First registration / first insurance / first top load | Registration, Insurance, and (with **Has top load** on) Top load tabs with the §4.6 fields | optional, create only, Company | saved together (AC-04.4, US-46); turning Has top load off drops the top load draft from the request |

### 4.4 Manual status (Dialog)
| Field | Input | Validation | Notes |
|---|---|---|---|
| Status | Select (Out of service, For disposal, Disposed) | required | VEHICLE_HAS_OPEN_WORK for Disposed |
| Reason | Textarea | required, ≤ 500 | |

### 4.5 Void period (Dialog)
| Field | Input | Validation | Notes |
|---|---|---|---|
| Reason | Textarea | required, ≤ 500 | "The period stays in history as Voided" |

### 4.6 Registration, insurance, or top load period (Dialog)

On the Compliance timeline, **View document** opens a dialog named for the file. It displays a JPG or PNG image or a paginated PDF. **Download** saves the original separately. Both actions use the private file API, including for voided periods. If the preview fails, the dialog reports the error and the download action remains available on the timeline.

Each period document is one split button: its label (**OR**, **CR**, or **Policy**) opens the preview, and a download icon beside it saves the original. Their accessible names are **View OR** and **Download OR**, **View CR** and **Download CR** (AC-12.5), **View policy** and **Download policy**, and for top load **View document** and **Download document**. A registration period saved before the OR and CR split shows "CR not uploaded" in place of the CR button.
| Field | Input | Validation | Notes |
|---|---|---|---|
| Type | Hidden or Select | required | from the section opened |
| Registration / policy / reference number | Input | required, ≤ 50 | label follows the type |
| Start date | Date | required | defaults to the day after the latest period's end (renewal) |
| End date | Date | required, after start | defaults to start + 1 year − 1 day |
| OR | FileUploadField (PDF, JPG, PNG ≤ 5 MB) | registration; required on create ("Attach the OR.") | category COMPLIANCE_DOCUMENT; on edit "Replace OR (optional)" |
| CR | FileUploadField (PDF, JPG, PNG ≤ 5 MB) | registration; required on create, and on edit when the period has no CR yet ("Attach the CR.") | category COMPLIANCE_DOCUMENT; on edit "Replace CR (optional)" when one exists; must differ from the OR (AC-09.5) |
| Document | FileUploadField (PDF, JPG, PNG ≤ 5 MB) | insurance and top load; required on create | category COMPLIANCE_DOCUMENT; on edit "Replace document (optional)" |

Errors: PERIOD_OVERLAP shows the conflicting dates under the date fields.

### 4.7 Driver (New driver and Edit Dialogs)
Two tabs: **Person** (names, birthdate, contact, partner) and **License** (number, type, dates, front and back images). Uploads stay on the License tab while switching. On **Edit**, the License tab has only number, type, and issue date, with "Renew or correct the expiry and images in the License history." (AC-47.5, #299); New driver keeps the expiry and images, which become the first license entry (AC-25.1).

| Field | Input | Validation | Notes |
|---|---|---|---|
| First, middle, last name | Input | first and last required, ≤ 100 | |
| Birthdate | Date | required, at least 18 years ago | |
| Contact number | Input (`inputmode="tel"`) | `09XXXXXXXXX` or `+639XXXXXXXXX` | shown back as +63 |
| Partner | Select | optional | PARTNER |
| License number | Input | required, 4–30 | CONFLICT → "License number already used by {driver}" |
| License type | RadioGroup | required | |
| Issued on | Date | Optional. After the birthdate, not in the future. | |
| Expires on | Date | Required. Must follow the issue date when supplied. | |
| License front, back | FileUploadField (PDF, JPG, PNG ≤ 5 MB) | required on create | LICENSE_IMAGE |

### 4.7a Add renewed license and Edit license (Dialogs, #299)
One form for both (US-47). Edit says "The replaced image stays on record."

| Field | Input | Validation | Notes |
|---|---|---|---|
| Expires on | Date | required; on Add, after the current license's expiry | LICENSE_NOT_LATER → "The expiry date must be after the current license's expiry, {date}." on the field (AC-47.2). LICENSE_BEFORE_ISSUE shows in the form alert |
| License front, back | FileUploadField (PDF, JPG, PNG ≤ 5 MB) | required on Add; Edit keeps the current file unless replaced | LICENSE_IMAGE; front and back must differ |

### 4.8 Assign or transfer driver (Dialog)
| Field | Input | Validation | Notes |
|---|---|---|---|
| Driver | Combobox (active drivers; shows current vehicle) | required | prefilled from the driver page |
| Vehicle | Combobox (company vehicles without a driver, not disposed) | required | prefilled from the vehicle page |
| Note | Textarea | ≤ 500 | |

Hidden fields carry the current assignment ids the dialog loaded, as `expectedDriverAssignmentId` and `expectedVehicleAssignmentId`. A driver who already has a vehicle shows "This transfers {driver} from {old plate}." Errors: 409 ASSIGNMENT_CHANGED → "This assignment changed. Refresh and try again." with a Refresh button. LICENSE_EXPIRED arrives as a confirmation.

### 4.9 Fuel entry (New fuel entry and Edit Dialogs)
One `lg` Dialog without tabs, because every field is needed on each entry: sections **Purchase** (date, charged to, vehicle or container, odometer, driver), **Payment** (PO, amounts, liters, invoice, station), and **Charge to** (department, site area, note).

| Field | Input | Validation | Notes |
|---|---|---|---|
| Purchase date | Date | required, not in the future | default today |
| Charged to | RadioGroup (Vehicle, Container) | required | |
| Vehicle | Combobox (company and personal, not disposed) | required for Vehicle | shows the last fuel odometer as a hint |
| Container | Select | required for Container | CONTAINER lookup |
| Odometer | Input decimal | required for Vehicle, ≥ 0 | ODOMETER_BELOW_PREVIOUS; ODOMETER_JUMP confirmation |
| PO number | Input | required, ≤ 50 | |
| PO amount, actual amount | Input money | required, > 0 | FUEL_ABOVE_PO confirmation on the actual amount |
| Liters | Input decimal (3 places) | required, > 0 | price per liter shown live as actual ÷ liters, display only; FUEL_PRICE_UNUSUAL confirmation |
| Sales invoice | Input | ≤ 50 | can be added later |
| Fuel station | Select | required | FUEL_STATION |
| Department | Combobox | required | DEPARTMENT |
| Site area | Combobox | required | SITE_AREA |
| Driver | Combobox (active) | optional | defaults to the vehicle's current driver |
| Note | Textarea | ≤ 2000 | |

### 4.10 Job order (`/job-orders/new`, `/job-orders/{id}/edit`)
| Field | Input | Validation | Notes |
|---|---|---|---|
| Service type | RadioGroup (Repair, Maintenance) | required | |
| Vehicle | Combobox (company, not disposed) | required | prefilled from `?vehicleId` or the checklist |
| Driver | Combobox (active) | optional | defaults to the current driver |
| Mechanic | Combobox (active) | optional | |
| Date requested | Date | required, from 2000 to today | |
| JO number | Input, the `JO-{YYYY}-` prefix from the date requested and up to 4 digits | new only, optional, 1–9999 | blank assigns the next number; 409 CONFLICT shows "This JO number is already in use." on the field (AC-17.4) |
| Odometer | Input decimal | optional | ODOMETER_BELOW_LATEST confirmation |
| Complaint | Textarea | required, ≤ 5000 | prefilled from flagged checklist items |
| Diagnosis, work description, remarks | Textarea | ≤ 5000 | |
| Materials | *app* MaterialsEditor: rows of part picker (optional) or description, quantity (> 0), unit, unit price (≥ 0), remarks; add, remove, and reorder by dragging a line's handle (mouse, touch, or keyboard: Space, arrow keys, Space; moves are announced); line totals and subtotal shown live | ≤ 100 lines | picking a part fills the name, unit, and last price |
| Other cost | Input money | ≥ 0 | shown with the materials cost and total, under Materials and cost |
| Total | read-only | | materials + other cost, display only; the server's figure is authoritative |
| Date started, date completed | Date | edit only, optional, from 2000 to today | normally set by Start and Complete |

On an approved job order, a scope or cost change returns APPROVAL_WILL_RESET as a confirmation: "Saving sends this job order back for approval."

### 4.11 Trip checklist (driver steps; office uses the same fields on one page)
| Step | Fields | Validation |
|---|---|---|
| 1. Vehicle and trip | Vehicle (locked to the assigned one, or picked from `availableVehicles`), trip start in Manila time (from 2000 to now, default now, with a calendar and separate hour and minute dropdowns), origin and destination (SITE_AREA), driver (office only) | all required |
| 2. Odometer in | Reading (decimal, ≥ the last odometer out, shown as a hint) and photo (CameraField, JPG, PNG, WEBP ≤ 10 MB) | both required |
| 3. Inspection | 11 items: brakes, lights, oil, water, battery, air, gas, engine, tires, tools, self, each a ToggleGroup of Good / Bad / For repair (no default, so the driver must choose) | all 11 required |
| 4. Tools carried | Up to 20 rows: name (≤ 100), quantity (≥ 1), condition, notes (≤ 500) | optional |
| 5. Remarks | Remarks (required, ≤ 2000), comments (≤ 2000) | |
| 6. Review | Summary, with a warning if any item is Bad or For repair ("Maintenance will be notified") | submit → `POST /checklists` |

For an offline trip started through the Outbox, the server uses the phone's capture timestamp as the start time when the entry syncs.

**End trip** (`POST /checklists/{id}/complete`): odometer out (≥ odometer in) and photo, with the distance shown live. TRIP_DISTANCE_HIGH arrives as a confirmation. A trip over 10,000 km is refused on the phone, before it's sent or queued (AC-28.4).

### 4.12 Car wash (office Dialog; driver phone page `/m/wash/new`)
| Field | Input | Validation | Notes |
|---|---|---|---|
| Vehicle | Combobox (company, not disposed) | required | default: the assigned vehicle (driver) |
| Driver | Combobox (active) | required (office only) | drivers are always themselves |
| Wash date | Date | required, from 2000 to today | default today |
| Location | Input | required, ≤ 100 | |
| Notes | Textarea | ≤ 2000 | |
| Photo | CameraField (JPG, PNG ≤ 5 MB) | required on create | CAR_WASH_PHOTO |

### 4.13 Spare part (New spare part and Edit Dialogs)
| Field | Input | Validation | Notes |
|---|---|---|---|
| Name | Input | required, ≤ 150 | code is generated |
| Unit | Select (Pieces, Set, Liter) | required; can't change once the part has stock movements (AC-33.3) | |
| Source | Select (In house, Purchased) | required | |
| Condition | Select | required | |
| Minimum stock | Input decimal | ≥ 0 | low-stock threshold |
| Default vendor | Combobox | optional | |
| Remarks | Textarea | ≤ 2000 | |
| Active | Switch | edit only | |

An edit sends only the fields changed since the Dialog opened, so it never undoes someone else's change to another field.

### 4.14 Stock movement (Dialog with type tabs)
| Type | Fields | Validation |
|---|---|---|
| Receive | Quantity (> 0), unit price (≥ 0), vendor, date, reference | quantity, price, date required; every type's date is from 2000 to today |
| Issue | Quantity (> 0, ≤ current stock, shown), company vehicle, job order (optional, filtered to that vehicle's open job orders), date, reference | INSUFFICIENT_STOCK on the quantity |
| Return | Quantity (> 0), vehicle (only vehicles this part was issued to, with the outstanding quantity), date, reason | RETURN_EXCEEDS_ISSUED |
| Adjust | Quantity change (+/−, not 0), date, reason (required) | the result can't go below 0 |

### 4.15 Vendor, mechanic, lookup value, settings
| Form | Fields and validation |
|---|---|
| Vendor | Name (required, ≤ 150, CONFLICT on a duplicate), contact number (09/+639 format), address (≤ 255), active |
| Mechanic | First and last name (required), middle name, contact number, address, active |
| Lookup value | Name (required, ≤ 100, CONFLICT within its type), sort order, active |
| Settings | Reminder window (integer 1–180), reminder send time (HH:MM, 30-minute steps, 00:00 to 18:00; AC-13.5) |
| Job order dialogs | Return note (required, ≤ 2000) · Hold / cancel reason (required, ≤ 500) · Start date and Completion date (required), from 2000 to today |

## 5. User flows
### Flow 1: Sign in, including a forced password change (US-01, US-02, AC-02.3)
```mermaid
flowchart TD
  start([/login]) --> submit[Submit username and password]
  submit --> res{Response}
  res -- 401 INVALID_CREDENTIALS --> e1[Alert: Invalid username or password] --> start
  res -- 401 ACCOUNT_INACTIVE --> e2[Alert: account inactive, contact the administrator] --> start
  res -- 429 --> e3[Alert: too many attempts, wait] --> start
  res -- 200 --> me[GET /auth/me]
  me --> must{mustChangePassword?}
  must -- Yes --> cp[/change-password/] --> cps[POST /auth/password]
  cps -- 400 or 422 --> cpe[Field errors] --> cp
  cps -- 204 --> role
  must -- No --> role{Role}
  role -- Driver --> m([/m Home])
  role -- Office --> d([/dashboard])
```

### Flow 2: Register a company vehicle with its papers (US-04, AC-04.4)
```mermaid
flowchart TD
  a([/vehicles]) --> b[New vehicle]
  b --> c[Fill company fields]
  c --> d{Add first registration or insurance?}
  d -- Yes --> e[Fill period and pick document] --> up[POST /files COMPLIANCE_DOCUMENT]
  up -- 422 file error --> e
  up -- 201 --> f
  d -- No --> f[Save: POST /vehicles]
  f -- 409 plate taken --> g[Error on plate field] --> c
  f -- 422 PERIOD_OVERLAP --> h[Error on dates] --> e
  f -- 201 --> i([Vehicle profile, status Available])
```

### Flow 3: Renew registration or insurance early (US-09, US-10, US-13)
```mermaid
flowchart TD
  r([Bell, /expiring, or the daily email]) --> v[Vehicle profile, Compliance tab]
  v --> add[Add period: start prefilled to the day after the current end]
  add --> doc[Pick document] --> up[POST /files]
  up --> save[POST /vehicles/id/compliance-periods]
  save -- 422 PERIOD_OVERLAP --> ov[Show conflicting dates] --> add
  save -- 201 --> ok[Period shows Upcoming; vehicle no longer Expiring]
  ok --> done([Badge returns to Compliant])
```

### Flow 4: Record fuel with an odometer check (US-14, US-15)
```mermaid
flowchart TD
  a([/fuel: New entry Dialog]) --> b[Pick vehicle: last fuel odometer shown]
  b --> c[Enter odometer, amounts, liters, lookups]
  c --> s[POST /fuel-entries with Idempotency-Key]
  s -- 422 ODOMETER_BELOW_PREVIOUS --> e[Error on odometer with previous reading and date] --> c
  s -- 422 CONFIRMATION_REQUIRED, every warning at once --> w{User confirms?}
  w -- Go back --> c
  w -- Confirm --> s2[Resend with confirmWarnings] --> ok
  s -- 201 --> ok([Entry saved, price per liter shown])
  ok --> inv{Invoice missing?}
  inv -- Yes --> later[Later: Add invoice from the list, PATCH] --> done([Leaves the Missing invoice filter])
```

### Flow 5: Job order from request to completion (US-17 to US-22, BR-22)
```mermaid
flowchart TD
  n([/job-orders/new]) --> f[Fill details and materials] --> c[POST /job-orders]
  c -- 201 --> dr[Draft]
  dr --> sub[Submit] --> fa[For approval: appears in approvers' list and badge]
  fa --> who{Approver action}
  who -- Return with note --> dr
  who -- Approve --> chk{Submitted or changed by the same user?}
  chk -- Yes --> forb[403: Another approver must approve] --> fa
  chk -- No --> ap[Approved: vehicle shows Under repair or maintenance]
  who -- Someone else acted first --> conf[409: toast and refresh] --> fa
  ap --> st[Start: In progress]
  st --> hold{Hold?}
  hold -- Yes --> oh[On hold with reason] --> res[Resume] --> st
  hold -- No --> edit{Scope or cost edited?}
  edit -- Yes --> warn[Confirm APPROVAL_WILL_RESET] --> fa
  edit -- No --> comp[Complete with date]
  comp -- 422 INSUFFICIENT_STOCK --> short[Dialog lists short parts: receive stock first] --> comp
  comp -- 200 --> done([Completed and locked; parts issued; vehicle status recalculated])
  done --> rec[Attach receipts: POST /files then /receipts] --> pdf[Print PDF]
  dr -. any time before Completed .-> can[Cancel with reason] --> cx([Cancelled])
```

### Flow 6: Driver trip, start to end (US-27, US-28)
```mermaid
flowchart TD
  h([/m Home]) --> open{Open trip?}
  open -- Yes --> end1[End trip button]
  open -- No --> st[Start trip] --> ctx[GET /checklists/new-context]
  ctx --> blk{Vehicle or driver has an open trip?}
  blk -- Yes --> lnk[Message with link to that trip] --> h
  blk -- No --> s1[Step 1: vehicle, time, origin, destination]
  s1 --> s2[Step 2: odometer in and photo] --> up[POST /files ODOMETER_PHOTO]
  up -- fail --> retry[Retry upload, other fields kept] --> s2
  up -- ok --> s3[Step 3: 11 inspection items] --> s4[Step 4: tools] --> s5[Step 5: remarks] --> rv[Review]
  rv --> post[POST /checklists with Idempotency-Key]
  post -- 422 ODOMETER_BELOW_PREVIOUS --> s2
  post -- network error --> keep[Keep values, Retry with the same key] --> post
  post -- 201 --> h2([Home shows End trip])
  end1 --> eo[Odometer out and photo] --> cmp[POST /checklists/id/complete]
  cmp -- 422 ODOMETER_OUT_BELOW_IN or TRIP_DISTANCE_TOO_HIGH --> eo
  cmp -- 422 CONFIRMATION_REQUIRED TRIP_DISTANCE_HIGH --> cf{Confirm?}
  cf -- Yes --> cmp
  cf -- No --> eo
  cmp -- 200 --> done([Trip completed, distance shown])
```

### Flow 7: Flagged inspection becomes a job order (US-29)
```mermaid
flowchart TD
  a([Dashboard: Checklists flagged]) --> b[/checklists?hasIssues=true/]
  b --> c[Open checklist: items marked Bad or For repair highlighted]
  c --> d[Create job order]
  d --> e[/job-orders/new?fromChecklist=id: vehicle, driver, odometer, complaint prefilled/]
  e --> f[Review and save] --> g([Draft job order linked to the checklist])
```

### Flow 8: Car wash from a phone (US-31)
```mermaid
flowchart TD
  a([/m/wash/new]) --> b[Vehicle prefilled, date today, location]
  b --> p[Take photo] --> up[POST /files CAR_WASH_PHOTO]
  up -- 422 file error --> p
  up -- 201 --> s[POST /car-washes with Idempotency-Key]
  s -- 201 --> ok([Saved; listed under Wash])
  s -- network error --> r[Retry with the same key] --> s
```

### Flow 9: Assign, transfer, and release a driver (US-26, AC-25.5)
```mermaid
flowchart TD
  a([Driver page or vehicle profile]) --> b[Assign or transfer dialog]
  b --> c[Pick driver and free vehicle]
  c --> s[POST /assignments with expected current ids]
  s -- 409 ASSIGNMENT_CHANGED --> r[Refresh and try again] --> b
  s -- 422 CONFIRMATION_REQUIRED LICENSE_EXPIRED --> cf{Confirm?}
  cf -- Yes --> s
  cf -- No --> b
  s -- 201 --> ok([Current driver shown; vehicle status Assigned])
  ok --> rel[Release with note: POST /assignments/id/end] --> av([Vehicle Available])
  ok --> deact[Deactivate driver] --> auto([Assignment ends automatically])
```

### Flow 10: Receive and issue stock (US-34, US-35)
```mermaid
flowchart TD
  a([/spare-parts/id]) --> m[Record movement]
  m --> t{Type}
  t -- Receive --> rcv[Quantity, price, vendor] --> s[POST /stock-movements with Idempotency-Key]
  t -- Issue --> iss[Quantity, vehicle, optional job order] --> s
  t -- Return --> ret[Quantity up to outstanding, vehicle] --> s
  t -- Adjust --> adj[Change and reason] --> s
  s -- 422 INSUFFICIENT_STOCK --> e1[Show available] --> m
  s -- 422 RETURN_EXCEEDS_ISSUED --> e2[Show outstanding] --> m
  s -- 201 --> ok([Ledger row added; current stock and low-stock flag updated])
```

### Flow 11: Preview and export a report (US-39)
```mermaid
flowchart TD
  a([/reports]) --> b[Pick type: list filtered by role]
  b --> c[Date range; vehicle for the vehicle summary]
  c --> p[Preview report]
  p --> s[Review sample and switch worksheets]
  s --> d
  s --> c
  c --> d[Download: GET /reports/type]
  d -- 422 REPORT_TOO_LARGE --> e[Narrow the range] --> c
  d -- 200 --> f([.xlsx saved; export audited])
```

### Flow 12: Admin creates a Driver login (US-03, AC-03.3, AC-03.7, AC-03.8, AC-25.6)
```mermaid
flowchart TD
  a([/admin/users: Add user Dialog]) --> b[Role: Driver]
  b --> c[Pick driver record: drivers with a login disabled; approval switch disabled]
  a2([/drivers/id: Create login]) --> c2[Add user Dialog: Driver role, driver picked]
  c --> n[Name filled from the driver record, editable]
  c2 --> n
  n --> u[Username] --> d[Generate temporary password] --> s[POST /users]
  s -- 409 username taken --> e[Field error] --> b
  s -- 422 DRIVER_ALREADY_LINKED --> f[Pick another driver] --> c
  s -- 201 --> g[Show temporary password once with copy button]
  g --> h([Driver signs in, must change password, lands on /m])
```

## 6. Design notes
The full design system (tokens, components, do and don't rules) is in [`DESIGN.md`](../DESIGN.md) at the repository root. This section records the decisions pages must follow.

- **Light, soft monochrome theme.**
  - Compose the shared UI from shadcn/ui components in the **Maia** style (soft and rounded), keeping Geist and Lucide instead of the style's default font and icons. Use the Chart component with grayscale series for data visualizations.
  - Cool neutrals with no brand hue: canvas and sidebar `#F5F6F6`, content `#FFFFFF`, ink `#14191B` for text and primary buttons, secondary text `#4A5357`, meta and placeholder text `#626B6F`, dividers `#E3E6E7`, field and secondary-button fill `#F1F3F3`.
  - Shape: pill buttons, badges, and filter chips; fields and selects filled with `#F1F3F3`, no border, 10 px radius; 12 px on cards and dialogs; 10 px on tables, alerts, and menus; 16 px on toasts. Cards have a hairline border and a faint 1 px shadow; menus, popovers, dialogs, and toasts carry the only real shadow.
  - Focus darkens a field's edge and adds a soft ring; buttons and toggles get a 2 px ink outline with an offset. Text selection, caret, checkbox, and scrollbar colors come from the same tokens.
  - Geist Sans via `next/font`, 14 px office base and 16 px driver base, fixed type scale 12 / 13 / 14 / 16 / 20 / 24 px. **Geist Mono** for identifiers and measurements read character by character or compared down a column: plates, JO numbers, odometer readings, liters, money in tables, and request IDs. Tabular figures everywhere.
- **Plate chip.** The plate is Ignition's signature element: the plate number in Geist Mono, semibold, slightly tracked, inside a thin ink outline with small square corners like a real plate. It is the first column of every vehicle list, the vehicle profile title, the driver Home vehicle, and plate search results. The chip is reserved for real plates and is the one control-sized element without rounded corners. Use `AppLogoMark` for the Ignition logo.
- **List controls.** Page header (title, one-line description, one primary action on the right), then a toolbar (search field, `DataTableFacetedFilter` buttons that show their chosen value, and Clear filters when anything is applied), then the shadcn data table with sortable column headers, then `DataTablePagination`. Filters, sort, tab, and page live in the URL.
- **Status and feedback.**
  - Healthy records show a plain fact in secondary text ("Valid to 14 Mar 2027", Available); voided periods are struck through. Every other status uses `StatusBadge`: an outline pill with dark text and the tone's color only in its icon, so it still reads in grayscale.
  - Tones (icon colors):

    | Tone | Icon | Means | States |
    |---|---|---|---|
    | `danger` `#D92D20` | filled alert, bold text | Wrong today | Expired, Missing (no compliance record), Issues, Overdue, Low stock |
    | `warning` `#D97706` | filled clock (pause for On hold) | Wrong soon unless someone acts | Expiring soon ("Expires in 12 days"), On hold, Returned, Missing invoice |
    | `progress` `#2563EB` | loader (dot for For approval) | Moving through a workflow | For approval, In progress, Open trip |
    | `done` `#16A34A` | filled check | Finished, approved, or active | Approved, Completed, Active (accounts) |
    | `neutral` `#8A9296` | dashed or minus circle | Lifecycle state that needs nothing | Draft, Cancelled, Assigned, Under repair, Under maintenance, Out of service, For disposal, Disposed, Inactive |

  - A new status takes a tone from this table; never add a color. Under repair and Under maintenance stay neutral because the job order already carries the In progress tone.
  - State status as a dated fact: "Expired 24 Nov 2026", "Expires in 12 days". Spell units out.
  - Alerts keep tinted backgrounds in the matching tone, sit at the top of the record they concern, and carry the action that clears them.
  - On driver pages, badges are 32 px tall with 14 px text, and `danger` is solid (white on `#B42318`) to stay readable in direct sun.
  - Label chart series and values so they can be read in grayscale.
- **Motion and smoothness.** Motion only explains a change of state; nothing animates on page load or scroll.
  - Timing: 100 ms press feedback (buttons and toggles scale to 98%), 150 ms hover and focus, 200 ms state changes (badges, tab underline, progress, inline errors), 240 ms for menus, popovers, sheets, dialogs, and toasts entering, 140 ms for anything leaving. One ease-out curve, `cubic-bezier(0.16, 1, 0.3, 1)`, no bounce.
  - The designed moment is a flag clearing: when a save resolves an exception, its badge fades into the plain fact and the related counts update.
  - Saving shows progress inside the button without changing its width. Saves of money, dates, and compliance wait for the server; never show them as done early.
  - Loading uses Skeleton rows at the real row height so nothing shifts. No spinner in the middle of content.
  - Reduced motion keeps color and opacity changes and drops movement, scale, blur, and pulsing.
- **Copy.** Use the office's terms (LTO registration, OR/CR, job order, assignment, site area). Buttons name the action and its object ("Add registration period"). No greetings, slogans, exclamation marks, or emoji on working screens.
- **Office pages:**
  - Design for 1280 px and wider, with a Sheet for office navigation on phones. At tablet widths (768 to 1023 px) the page never scrolls sideways: the plate search shrinks, and the fleet status chart sits above its cards. Wide tables scroll horizontally with the first column pinned. Use 40 px rows.
  - Make the plate the strongest identifier on vehicle records and keep it visible in the profile header across tabs.
  - A form with unsaved changes, on office and driver pages, asks before they are lost (NFR-11): an AlertDialog "Discard your changes?" with Keep editing and Discard changes. It opens on Escape, Close, Cancel, or an outside click in a Dialog or Sheet, and on a link, Back, plate search, or sign-out from a page form. Reloading or closing the tab shows the browser's own warning. Nothing asks when nothing was changed, once the save went through (even while lists still refresh), or after the entry went to the Outbox. While a save is running, leaving the page still asks. On Change password only the new password counts, because a browser can fill in the current one. Two things aren't counted as changes: an optional note in a confirmation box, and the status chosen in the manual status Dialog (its reason is). When a background refresh fails, a page keeps the data it already loaded, with any open form or dialog; the full-page error shows only when nothing has loaded.
  - The global search in the header jumps to a vehicle by plate (AC-08.3). The header button, or Ctrl/⌘+K, opens a Command dialog that calls `GET /vehicles?q=&pageSize=10` as the user types (plate, brand, or model). Results show the plate chip, brand, and model; choosing one opens `/vehicles/{id}`. With an empty box it lists the last 5 vehicles the user opened from it (kept per user in this browser). Shown only with `read Vehicle`; phones get an icon button.
  - List search fields search as the user types, 300 ms after typing stops, and keep the term in `?q=`. Enter or the search button searches at once.
- **Driver pages:**
  - Use one column, at least 44 px tap targets, and bottom tabs on browse screens. Reserve the bottom of forms for a sticky action bar. Keep the actions clear of the phone safe area and on-screen keyboard.
  - Inspection choices are 48 px pill toggles with a visible border (`#D3D8D9`) so they hold up outdoors; the step shows "x of 11 answered" and its progress bar as the driver answers.
  - Put Start trip or End trip immediately below the assigned vehicle area. Keep Home to the vehicle summary, the trip action, and recent trips (NFR-02).
  - Show a title and progress label on each trip step. Let longer steps scroll, including the full 11-item inspection.
- **Accessibility (NFR-10):**
  - Every input has a visible label, and errors are tied to their field with `aria-describedby` and announced.
  - Focus is visible and dialogs trap focus. The inspection ToggleGroups work by keyboard and screen reader ("Brakes: Good, selected").
  - Contrast meets WCAG 2.1 AA.
  - New trip, End trip, a trip's page, and Edit trip keep their main heading while loading and when there is nothing to show or fill in. After a failed load, a page has one main heading: its own, or the error's when the page shows only the error. A table that scrolls sideways can be scrolled by keyboard.
  - Playwright with axe runs on sign-in, checklist, car wash, fuel entry, and job order flows.
  - Review the office layouts at 1280 px and narrower widths. Review the driver layouts at 320 px and on the planned Android and iPhone viewports, including upload failure, save retry, and the sticky action bar with the keyboard open.
- **Formatting (NFR-12):** dates like "24 Nov 2026" (Asia/Manila), money as "₱1,234.50", liters to 3 decimals, odometer as "48,231.5 km".
- **Forms and dialogs:** follow `DESIGN.md` (Forms, Dialogs). Forms use `FormField`, `FormSection`, and `SwitchField` from `components/forms/form-field.tsx`, mark optional fields "(optional)", and group fields into titled sections. Dialogs are `DialogHeader` → scrolling `DialogBody` → `DialogFooter` (Cancel then the primary action, right-aligned, on a tinted bar), sized `sm`, `md`, or `lg`. Clicking outside never closes a form, and a one-time result (a temporary password) gets its own step. Every office create and edit form is a Dialog; long ones split into tabs that keep one height (`DESIGN.md`, Dialogs). Only the job order form is a page; driver phone forms under `/m` are pages. Lists put Edit and View details in a ⋯ row menu.
- **Feedback:** sonner toasts for success (short) and unexpected errors (with the request id). Destructive or irreversible actions (deactivate, void, cancel, anonymize, remove receipt) use AlertDialog with a clear verb on the button. A failed save keeps everything entered. Closing a Dialog or Sheet returns focus to the control that opened it.
- **Permission-aware UI:** menus and buttons use the `/auth/me` rules (`<Can>`). Record-level buttons on job orders and checklists use `allowedActions`. The API still checks every request.
- **Guided tutorials (F16, US-44, US-45):**
  - Pages register a `page:` tutorial and workflows an `action:` tutorial, with steps that point at `data-tour` anchors. The first use in this account and browser or installed app starts it. Only one runs at a time, and an action tutorial takes precedence over the page tutorial. Steps whose control isn't shown are skipped, including a control that disappears mid-tutorial. If none remain, the tutorial doesn't start or it ends. A page tutorial whose controls render late starts once they appear, but never while a Dialog is open.
  - The tip is a popover beside the control: "Step 2 of 4", a title that starts with the action, a short body, Back, Next or Done, and Close. Everything except the control and the tip blurs. Clicks on the blurred area do nothing, and the highlighted control responds only after the tip closes. The tip sits below the control. A control taller than half the window gets the tip beside it when there is room. When a control and a tip below it can't both fit, the control scrolls to just under the header.
  - **Take a tour** (a help icon) sits in the office header before the reminder bell and in the driver header before the account menu. It shows only when the screen has a tutorial. It replays the open form's tutorial, otherwise the page's. With immediate actions on the page, it opens a menu: "This page" and one item per action. Form Dialogs also carry a **Take a tour** link in their header.
  - Immediate actions (a download, a print) show their tutorial on first use instead of running. The last tip offers **Cancel** and **Continue**, and only Continue runs the action, after the tip has closed. Replay works the same way, except for an action repeated on the page (a Download per row): its menu replay explains it and ends with Done.
  - Tutorials never submit, confirm, close a Dialog, or clear entered values. Esc closes only the tip. Focus returns to where it was, or to Take a tour.
  - Office fleet and overview page tutorials (T-7.2). Each step appears only when its control is shown to the user:
    - `page:dashboard`: navigation (the sidebar, or the menu button on narrow screens), plate search, the whole Fleet status and Job orders cards, the Compliance status tiles, and the Fuel usage dates, each only when the role sees that card. Only this tutorial teaches navigation.
    - `page:expiring`: reminder type tabs.
    - `page:vehicles`: Add vehicle, the Company and Personal tabs, and search and filters.
    - `page:vehicle-profile`: the vehicle's actions, section tabs, and date range.
    - `page:compliance`: status tabs, the Type select, and plate search with the row menu for adding coverage.
    - `page:drivers`: Add driver, and search and filters.
    - `page:driver-detail`: Assign and login actions, section tabs, and the License history (#299).
    - `page:assignments`: New assignment and the filters.
    - `page:reports`: report type, the period and presets, and Preview.
  - Office activity and maintenance page tutorials (T-7.5). Each step appears only when its control is shown to the user. `/fuel/new`, `/fuel/{id}/edit`, and `/car-washes/new` redirect, so they use the tutorial of the page they redirect to:
    - `page:fuel`: New entry, the search, dates, and Missing invoice filters, and the totals.
    - `page:fuel-entry`: Edit and Add invoice, and the entry's details.
    - `page:job-orders`: New job order, the Awaiting my approval tabs, the status buttons, and the search and dates.
    - `page:job-order-new`: the request, Add material, and Create job order. Starting from a flagged checklist uses the same tutorial.
    - `page:job-order-edit`: the request, Add material, and Save changes.
    - `page:job-order-detail`: the job order's actions, its progress, receipts, and the section tabs.
    - `page:checklists`: the filters.
    - `page:checklist-detail`: Create job order, Complete for the driver, Edit, and the odometer readings.
    - `page:car-washes`: New car wash and the filters.
    - `page:car-wash-detail`: Edit and the wash details.
  - Office stock and contacts page tutorials (T-7.6). Each step appears only when its control is shown to the user, and no step points at a table row, so empty lists still get their filters step:
    - `page:spare-parts`: New spare part, and the search, status, vendor, and Low stock filters.
    - `page:spare-part-detail`: Edit details, Record movement, the stock facts, and the Stock ledger and History tabs.
    - `page:vendors`: New vendor, and the search and status filters.
    - `page:mechanics`: New mechanic, and the search and status filters.
  - Administration and account page tutorials (T-7.7). Each step appears only when its control is shown to the user. The admin pages show only to Admins, and `/admin/users/new` redirects, so it uses `page:users`:
    - `page:users`: Add user, and the search, Role, Status, and Approval filters.
    - `page:user-detail`: Reset password, Edit user, the ⋯ menu with Activate or Deactivate, and the Person and Access summary.
    - `page:lookups`: the list tabs, Sort A–Z (only when the list has values), and the add-value form.
    - `page:settings`: the reminder window and email time, Save, and the last reminder run.
    - `page:audit-log`: the filters, and the entries table whose View details expands the changed values.
    - `page:change-password`: the current password, the new password and its confirmation, and Save password. The page has no app header, so **Take a tour** is a text button under the form, beside Back to account settings, and shows during a required change too. Closing the tip leaves the form ready to fill.
  - Driver record and navigation page tutorials (T-7.3). Each step appears only when its control is shown, and each tutorial starts once its page has loaded:
    - `page:home`: the Outbox counts (when entries wait), the assigned vehicle (or No vehicle assigned), Start trip or End trip (whichever Home shows), Recent trips, and the bottom navigation. Only this tutorial teaches the driver navigation.
    - `page:trips`: the trips (or No trips yet) and Load more.
    - `page:trip-detail`: the trip status, End trip and Edit while the trip is Open, the trip summary, and the inspection. It applies to every trip.
    - `page:wash`: New car wash and the car washes (or No car washes yet). The New wash sheet over Wash keeps `page:wash-new`.
    - `page:my-vehicle`: the assigned vehicle with its compliance (or No vehicle assigned), and Recent trips.
  - Driver form and Outbox page tutorials (T-7.8). Each step appears only when its control is on the screen, so a replay mid-form covers the current step. The `?entry=` edits from the Outbox and the old `/m/trips/{id}/end` address use the tutorial of the page they open. Office correction dialogs that reuse these forms aren't covered here:
    - `page:trip-new`: Cancel trip (or Back to Outbox), the step progress, the current step's fields, and Continue or Save trip.
    - `page:trip-edit`: the step progress, the current step's fields, and Continue or Save changes.
    - `page:trip-end`: the odometer out, trip distance, and photo, and End trip.
    - `page:wash-new`: the wash details, photo, and notes, and Record car wash. The page and the sheet over Wash share this tutorial. The sheet covers the driver header, so **Take a tour** is a text button in the sheet header, and the tutorial starts inside the open sheet.
    - `page:outbox`: Send now, and the entries (or Nothing waiting). No step opens Discard.
  - Compliance, driver, and assignment action tutorials (T-7.9). Each starts the first time its dialog opens. Every entry point to the same workflow shares one ID, and each form and confirmation has **Take a tour** in its header. Steps point at the fields and the dialog's own submit or confirm button, and are skipped when that control isn't shown:
    - `action:compliance-period.add`: the number, the dates (filled in for a renewal), the document, and Add period. Registration, insurance, and top load share it.
    - `action:compliance-period.edit`: the number, the dates, Replace document, and Save period.
    - `action:compliance-period.void`: the reason and Void period.
    - `action:document.view`: the preview of a compliance document, license image, or job order receipt (T-7.10).
    - `action:document.download`: Download on a compliance period, license image, or job order receipt (T-7.10). A first click shows the tip on that button, and Continue downloads that file. Replay from the Take a tour menu explains it and ends with Done, without downloading.
    - `action:driver.create` and `action:driver.edit`: the Person and License tabs, the shown tab's main fields, and Save. Edit opens from the driver page and the Drivers row menu.
    - `action:driver.deactivate` and `action:driver.activate`: what the change does, and the confirm button. They open from the driver page, the Drivers row, and the Assignments row.
    - `action:driver.anonymize`: typing the last name, and Anonymize driver.
    - `action:driver-license.add`, `action:driver-license.edit`: the expiry, the front and back images, and Save (#299).
    - `action:driver-license.void`: the reason and Void license (#299).
    - `action:driver-login.create`: Create login on a driver: the username, the temporary password, and Create user. Add user from Users isn't covered here.
    - `action:assignment.assign`: the driver, the vehicle, the transfer notice when the driver has a vehicle, the note, and Assign or Transfer driver. It is shared by New assignment, the driver page, the Drivers, Vehicles, and Assignments rows, and the vehicle profile.
    - `action:assignment.release`: the note and Release driver.
  - Job order action tutorials (T-7.10). New job order and Edit are pages, so every entry point (Job orders, the vehicle profile and row menu, and a flagged checklist's page and row) uses `page:job-order-new` or `page:job-order-edit`. The other workflows share one ID between the job order page and the Job orders row menu, and appear only when the job order's `allowedActions` include them:
    - `action:job-order.return`, `.start`, `.hold`, `.complete`, `.cancel`, and `.change-number`: start the first time their dialog opens, with **Take a tour** in its header. They cover the note, reason, date, or JO number, the parts issued from stock (Complete only), and the dialog's confirm button. Change JO number is on the job order page only.
    - `action:job-order.submit`, `.approve`, `.resume`, and `.print`: immediate actions. On the job order page the first click shows the tip on that button, and only Continue submits, approves, resumes, or opens the PDF in a new tab. From a row menu the tip points at that row's ⋯ button after the menu closes, and Continue runs that row's action. On Job orders a Take a tour menu replay explains it and ends with Done.
    - `action:job-order-receipt.attach`: Attach receipts. The first click or keypress on it shows the tip, and Continue opens the file chooser. Dropping files isn't guarded.
    - `action:job-order-receipt.remove`: what removing does, and Remove receipt.
  - Fuel and office activity action tutorials (T-7.11). Form and confirmation tutorials start the first time their dialog opens, with **Take a tour** in the header. Equivalent entry points share one ID:
    - `action:fuel-entry.create`: what the fuel is charged to, the purchase and payment, Charge to, and Record fuel. It is shared by New entry on Fuel, Record fuel on the vehicle profile, and the Vehicles row menu.
    - `action:fuel-entry.edit`: the same sections and Save changes, from the Fuel row menu, the vehicle Fuel tab row menu, and Edit on the entry page.
    - `action:fuel-entry.invoice`: the sales invoice and Add invoice, from the same three places.
    - `action:checklist.edit` and `action:checklist.complete`: the office correction and Complete for the driver dialogs, from the checklist page and the Checklists row menu. They cover the form's sections or the odometer out and photo, and Save changes or End trip. The driver pages that reuse these forms keep their page tutorials.
    - `action:car-wash.create` and `action:car-wash.edit`: the wash details, the photo, and Record car wash or Save changes. The driver New wash keeps `page:wash-new`.
    - `action:photo.view`: the full photo of a checklist odometer reading or an office car wash. Driver pages don't show it.
    - Create job order from a flagged checklist opens a page, so it uses `page:job-order-new`.
  - Stock, contacts, and report action tutorials (T-7.12):
    - `action:spare-part.create` and `action:spare-part.edit`: the name, the unit and minimum stock (New only), the Active switch (Edit only, which is how a part is activated or deactivated), and Add spare part or Save changes. Edit is shared by the Spare parts row menu and Edit details.
    - `action:stock-movement.receive`, `.issue`, `.return`, and `.adjust`: Record movement on the part page and the Spare parts row menu. The tutorial follows the selected type: the type tabs, that type's fields, and Save movement. Switching to a type not yet seen starts its tutorial.
    - `action:vendor.create`, `action:vendor.edit`, `action:mechanic.create`, and `action:mechanic.edit`: the name, the contact details, the Active switch (Edit only), and Add or Save changes. Edit opens from the row menu.
    - `action:report.export`: Download .xlsx is an immediate action. The first click shows the tip, and only Continue downloads. Preview is part of the page form, so `page:reports` covers it.
  - Administration and account action tutorials (T-7.13):
    - `action:user.create`: Add user on Users. It covers the role and the **Can approve job orders** switch, the sign-in, the temporary password, and Create user. Create login on a driver keeps `action:driver-login.create`.
    - `action:user.edit`: the same fields without the password, including the approval switch, which is how approval access is granted or removed. It is shared by Edit user and the Users row menu.
    - `action:user.activate`, `action:user.deactivate`, and `action:user.reset-password`: what the change does, and the confirm button. They are shared by the user page and the Users row menu.
    - `action:user.temporary-password`: starts when a temporary password shows after Add user, Create login, or Reset password, and points at the password and Copy. It is a form tutorial, so the first copy isn't blocked.
    - `action:lookup.rename`: the name and Save, when the rename form opens. `action:lookup.sort`: what sorting does, and Sort.
    - The lookup table keeps its rows mounted while a tutorial opens or closes, so a rename in progress keeps its text.
    - `action:lookup.status`: the Active switch on each value is an immediate action. The first toggle shows the tip on that switch, and only Continue changes it. Reordering by drag saves nothing until the drop, so `page:lookups` explains it.
    - `action:account.sign-out`: Sign out in the account menu, office and driver. The first use shows the tip on the account menu button after the menu closes, and Continue signs out the same way, including the unsent Outbox warning for Drivers. It is available on every page, so the **Take a tour** menu doesn't list it and page replays stay one tap.
    - Settings, Change password, and the audit log's View details are page forms or read-only, so their page tutorials cover them.
  - Driver action tutorials (T-7.14). Start, edit, and end a trip, New wash, and Outbox Edit open pages, so they use their page tutorials. The odometer photo is part of those steps; the camera input isn't guarded:
    - `action:outbox.send`: Send now is an immediate action. The first tap shows the tip, and only Continue sends.
    - `action:outbox.discard`: what discarding removes, including a queued end of the same trip, and Discard. **Take a tour** is in its header.
    - `action:app.install`: starts when the iPhone Install Ignition card shows and points at its steps and the X that hides the card. It sits beside the page's own tutorial in **Take a tour**. On Android, Chrome offers the install itself.
  - Vehicle action tutorials (T-7.4). Equivalent entry points share one ID, and each dialog has **Take a tour** in its header:
    - `action:vehicle.create`: New vehicle on Vehicles. It starts the first time the Dialog opens, separately from `page:vehicles`. Steps: the Vehicle, Registration, Insurance, and (with Has top load on) Top load tabs (a new Company vehicle only), the fields on the shown tab, which change with Company or Personal, and Register vehicle. No step switches tabs or ownership.
    - `action:vehicle.edit`: Edit vehicle on the profile and Edit in the Vehicles row menu. Steps: the fields, with ownership locked, and Save changes.
    - `action:vehicle.manual-status`: Set manual status on the profile and the row menu. Steps: the status, the reason, and Set status.
    - `action:vehicle.clear-status`: Clear manual status on the profile and the row menu is an immediate action. The first use shows the tip at the menu button, and only Continue clears the status. A replay from the Vehicles **Take a tour** menu only explains it and ends with Done, since it can't tell which row to clear.
  - Motion: the tip fades and slides 4 px (240 ms in, 140 ms out), the blur fades, and the control's outline pulses once. Reduced motion shows the same blur and outline without animation.

### Reference layouts

These sketches use synthetic records and counts. Page behavior and access are defined in §3.

**Fleet Readiness**

```text
Office sidebar      Search by plate                           User menu
                    Fleet readiness                         This month
                    Awaiting my approval · 3          When applicable
                    Available · 24   Assigned · 18   Under repair · 4

                    Upcoming renewals          Maintenance and trips
                    IGN 0142 · Registration    4 job orders in progress
                    Expired · 24 Nov 2026       2 flagged checklists

                    Fuel use and spend
                    Low stock and recent activity
```

Keep fleet counts linked to their filtered lists. Place the urgency-ordered renewals beside maintenance and trip summaries at desktop widths and stack them when space is limited.

**Vehicle Profile**

```text
Vehicles / IGN 0142                              Edit   Actions
IGN 0142                          Registration · Expired
Toyota Hilux · Assigned           Insurance · Active
Current driver                    Latest odometer · 48,231.5 km

Overview   Compliance   Job orders   Fuel   Trips   Car washes   …
Fuel and distance for the period                 Maintenance cost
```

Keep vehicle status, registration, and insurance individually labeled. Show the tabs and actions available for the vehicle type and role.

**Driver Home and trip checklist**

```text
Driver Home                    Start trip
Your assigned vehicle          Step 3 of 6 · Inspection
IGN 0142                       Brakes
Toyota Hilux                   [Good] [Bad] [For repair]
Registration · Expired
Insurance · Active             Lights
                               [Good] [Bad] [For repair]
[       Start trip       ]     …
Recent trips                   [Back]         [Continue]
Home   Trips   Wash   My vehicle
```

Home shows End trip while a trip is open and labels it Overdue after 24 hours. If the driver has no assigned vehicle, Start trip lets them select an available vehicle.

## 7. Open questions
None.

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-26 | First draft |
| 0.2 | 2026-11-26 | Record the approved light monochrome design, status cues, and reference layouts. |
| 0.4 | 2026-11-30 | Office create and edit forms open in Dialogs: Driver, Fuel entry, Spare part, and office Car wash join User and Vehicle; their `/new` and `/edit` routes redirect. Long Dialog forms use tabs with a steady height. Job order stays a page; driver phone forms stay pages. |
| 0.3 | 2026-11-29 | Replace the design notes with the soft monochrome direction: shadcn/ui Maia style, plate chip, exceptions-only status tones, motion rules, and copy rules. Details in `DESIGN.md`. |
| 0.5 | 2026-12-11 | Document the office user directory, account forms, action dialogs, and shared controls (#17). |
| 0.5 | 2026-12-11 | Describe lookup rename and reorder behavior and the last reminder run in Settings (#19). |
| 0.5 | 2026-12-11 | Document the vehicle list filters and Personal tab columns (#21). |
| 0.5 | 2026-12-11 | Document the vehicle profile, compliance tab and board, and the renewal browser journey (#23). |
| 0.5 | 2026-12-11 | Document the expiring list, reminder bell, and reminder status and failure feedback (#25). |
| 0.5 | 2026-12-11 | Deliver the driver list, profile, license dialogs, and shared history list as specified (#27). |
| 0.5 | 2026-12-11 | Document the fuel edit redirect and detail workflow (#31). |
| 0.5 | 2026-12-11 | Document the office vehicle summary, Manila date range defaults, and monthly fuel chart (#32). |
| 0.5 | 2026-12-11 | Document directory form redirects and vendor and mechanic workflow coverage (#34). |
| 0.5 | 2026-12-11 | Cover spare parts form redirects, the job order picker, and the stock movement journey (#36). |
| 0.5 | 2026-12-11 | Document job order draft rules, checklist and stock links, odometer warnings, and linked issuance coverage (#37). |
| 0.5 | 2026-12-11 | Document the job order status filter, approvals link, and list and form tests (#40). |
| 0.5 | 2026-12-11 | Document job order actions, receipts, approval and completion workflows, and their browser and component coverage (#41). |
| 0.5 | 2026-12-11 | Document driver trips, trip forms and edits, and API setup for the trip browser journey (#45). |
| 0.5 | 2026-12-11 | Document the checklist link on a job order, its foreign key and validation, and office checklist filters and actions (#46). |
| 0.5 | 2026-12-11 | Document searchable car wash vehicle options, My vehicle, and the driver car wash journey (#48). |
| 0.5 | 2026-12-11 | Document inline dashboard retries and the dashboard-to-renewal browser journey (#50). |
| 0.5 | 2026-12-11 | Deliver the Reports page and cover workbook downloads across office roles (#53). |
| 0.5 | 2026-12-11 | Document inclusive Manila audit log dates and the driver and spare part History tabs (#54). |
| 0.5 | 2026-12-11 | Cover desktop and phone browsers, Pixel 7 performance, and the 400,000-byte client photo budget (#56). |
| 0.5 | 2026-12-11 | Document the shared design system and Users redesign, including controls, dialogs, list styles, and UI coverage (#87). |
| 0.5 | 2026-12-11 | Document job order material reordering and cost layout, the form breadcrumbs, and dnd-kit (ADR-0007) (#125). |
| 0.5 | 2026-12-11 | Document the sign-in and change-password cards and their supporting information (#132). |
| 0.5 | 2026-12-11 | Document sample placeholders, file drop zones, upload validation hints, and progress (#133). |
| 0.5 | 2026-12-11 | Document the shared shadcn containers, empty states, and form controls (#134). |
| 0.5 | 2026-12-11 | Document PDF.js (ADR-0008), compliance document previews and downloads, and their test coverage (#151). |
| 0.5 | 2026-12-11 | Document report worksheet navigation, Manila date presets, and download coverage (#160). |
| 0.5 | 2026-12-11 | Document driver-first login linking, login status on driver records, and the admin browser journey (#179). |
| 0.5 | 2026-12-11 | Document the Profile layout and shared detail cards (#182). |
| 0.5 | 2026-12-11 | Add header plate search (AC-08.3) and document its keyboard shortcut, recent vehicles, and coverage (#184). |
| 0.5 | 2026-12-11 | Document list search after a 300 ms pause and immediate search on Enter (#185). |
| 0.5 | 2026-12-11 | Document home-screen installation, offline page and shell caching, and the install browser journey (#197). |
| 0.5 | 2026-12-11 | Document offline forms and saved context, outbox review and sign-out behavior, and the offline driver journey (#200). |
| 0.5 | 2026-12-11 | Allow an unknown driver license issue date and keep expiry required. |
| 0.5 | 2026-12-11 | Add in-app driver license and job order receipt previews, original downloads, and coverage. |
| 0.5 | 2026-12-11 | Document drag ordering and A–Z sorting for lookups and the toast styles. |
| 0.5 | 2026-12-11 | Document the office navigation, phone drawer, shared shadcn conventions, and browser coverage. |
| 0.5 | 2026-12-11 | Document the Users search and filter controls, clearing behavior, and styling guidance. |
| 0.5 | 2026-12-11 | Document the vehicle create and edit dialogs, first-period tabs, list actions, and redirects. |
| 0.6 | 2026-12-17 | Add the shared Take a tour controls, tips, and immediate-action Continue and Cancel to the "Guided tutorials" note (#223). |
| 0.6 | 2026-12-17 | List the office fleet and overview page tutorials and the tip placement for tall controls (#224). |
| 0.6 | 2026-12-17 | List the driver record and navigation page tutorials (#225). |
| 0.6 | 2026-12-17 | List the vehicle action tutorials (#226). |
| 0.6 | 2026-12-17 | List the office activity and maintenance page tutorials (#227). |
| 0.6 | 2026-12-17 | List the office stock and contacts page tutorials (#228). |
| 0.6 | 2026-12-17 | List the administration and account page tutorials (#229). |
| 0.6 | 2026-12-17 | List the driver form and Outbox page tutorials (#230). |
| 0.6 | 2026-12-17 | List the compliance, document, driver, and assignment action tutorials and how repeated actions replay (#231). |
| 0.6 | 2026-12-17 | List the job order action tutorials and their shared IDs, and cover receipt documents (#232). |
| 0.6 | 2026-12-17 | List the fuel, office checklist, car wash, and photo view action tutorials (#233). |
| 0.6 | 2026-12-17 | List the spare part, stock movement, vendor, mechanic, and report export action tutorials (#234). |
| 0.6 | 2026-12-17 | List the administration and account action tutorials; keep lookup rows mounted and leave Sign out out of the menu (#235). |
| 0.6 | 2026-12-17 | List the driver Send now, Discard, and install action tutorials (#236). |
| 0.6 | 2026-12-17 | Cover the no-link open trip message and the Outbox link in Driver trips errors (#243). |
| 0.6 | 2026-12-17 | Add the optional JO number field and the Change JO number Dialog (#254). |
| 0.6 | 2026-12-17 | Add the OR and CR upload fields and the split document buttons on the Compliance timeline (#255). |
| 0.7 | 2026-12-23 | Add top load to the Compliance page, vehicle profile, `/m/vehicle`, `/expiring`, dashboard renewals, forms, and tutorials (#293). |
| 0.7 | 2026-12-23 | Add the License history on `/drivers/{id}` with Add renewed license, Edit, and Void (§4.7a), and drop the expiry and images from Edit driver (#299). |
| 0.7 | 2026-12-23 | Label License history entries "Valid until" with Current, Expiring soon, and Expired states (#321). |
| 0.8 | 2026-12-28 | Drop the new-photo requirement from the checklist Edit dialog and the driver's trip edit (#338). |
| 0.8 | 2026-12-28 | Describe the New trip alert when the site areas need signal, its Try again button, and loading when signal returns (#347). |
| 0.8 | 2026-12-28 | Update the vehicle, job order, and user detail pages for the redesign (#352). |
| 0.8 | 2026-12-28 | Describe the compact fuel, checklist, car wash, and spare part detail pages (#354). |
| 0.8 | 2026-12-28 | Ask for confirmation on Edit checklist when a correction makes the trip over 1,000 km, and show the distance as readings are typed (#356). |
| 0.8 | 2026-12-28 | Refuse a trip over 10,000 km on End trip and Edit checklist (#359). |
| 0.8 | 2026-12-28 | Offer reminder send times up to 18:00 in Settings (#363). |
| 0.8 | 2026-12-28 | Send the job order version first shown when approving (#364). |
| 0.8 | 2026-12-28 | Send an `Idempotency-Key` with a new job order (#368). |
| 0.8 | 2026-12-28 | Describe what an open form does after signing in again in another tab (#369). |
| 0.8 | 2026-12-28 | Ask before unsaved changes are discarded (§6, #370). |
| 0.8 | 2026-12-28 | Update the Outbox Send now message and Retry (#371). |
| 0.8 | 2026-12-28 | Send only the changed fields when editing parts, vendors, and mechanics (#373). |
| 0.8 | 2026-12-28 | Describe the office layout from 768 px (§6, #376). |
| 0.8 | 2026-12-28 | Keep the main heading on New trip and End trip, and let scrolling tables scroll by keyboard (§6, #378). |
| 0.8 | 2026-12-28 | Show Has top load for Company vehicles only, and lock the unit of a part with stock movements (#380). |
| 0.8 | 2026-12-28 | Add the unusual fuel price and amount confirmations to the fuel form and flow (#381). |
| 0.8 | 2026-12-28 | Update the driver, job order, and car wash date fields for BR-43 and BR-44 (#383). |
| 0.8 | 2026-12-28 | Add the driver's open trip to the trip errors, and the refused correction to the office checklist page (#385). |
| 0.8 | 2026-12-28 | Move focus to a wrong current password, send only the changed Profile fields, and extend the main heading rule to a trip's page and Edit trip (#412). |
| 0.8 | 2026-12-28 | Keep loaded data and any open form when a background refresh fails (§6, #414). |
| 0.8 | 2026-12-28 | Describe when the unsaved changes question appears around a save and on Change password (§6, #415). |
| 0.8 | 2026-12-28 | Keep one main heading after a failed load (§6, #418). |
| 0.9 | 2026-12-28 | Keep the registration and insurance rows on the driver Home while the vehicle loads and when it fails, so the trip button never moves (#423). |
