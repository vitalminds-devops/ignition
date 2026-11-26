# Legacy Vehicle Management System: system reference

Source: provided by the dev on 2026-11-24 as the reference for the rebuild, with this note:

> We are trying to rebuild our vehicle management system. The important parts are fuel usage, vehicle registration and insurance, and job order. We are open to remodeling the data structure of the previous system and a new face for this new system. [...] We will make our own. Clean, scalable, maintainable, easy to use for the users.

The linked detail docs (daily-checklist-odometer.md, job-order-approval.md, job-order-receipts.md, driver-status-and-report-audit.md) were not provided.

---

Reference for rebuilding the system on a new stack. It describes what the current application does (modules, flows, business rules, data model) as of November 2026, including known quirks worth fixing rather than copying. It is a description of behavior, not a specification of the new system.

## 1. Overview

The system manages a company fleet in Oriental Mindoro: vehicles and their registration/insurance compliance, drivers and their vehicle assignments, daily pre-trip checklists with odometer readings, fuel usage, car washes, job orders (repairs and maintenance), spare parts, and Excel reports.

### Current stack (as-is)

| Layer | Technology |
| --- | --- |
| Backend | PHP 7.4/8.x (8.2 recommended; the bundled framework breaks on 8.4), CodeIgniter 4.2.12, server-rendered views |
| Database | MySQL/MariaDB (`vms_db`), InnoDB, utf8mb4 |
| Frontend | Bootstrap 5.2 (SB Admin Pro theme), jQuery 3.6, Feather/Font Awesome icons, SweetAlert2, Litepicker, Chart.js 4 |
| Client exports | jsPDF + html2canvas (job order PDF), SheetJS/TableExport (table exports) |
| Server exports | HTML tables / SpreadsheetML served as `.xls` |
| Sessions | File sessions (`writable/session`), cookie `ci_session`, CSRF tokens on all POSTs |
| Time zone | `Asia/Manila` |
| Hosting | Apache (XAMPP locally); code deployed with `git pull` from GitLab |

## 2. Users, roles, and access

### Roles

Four roles (`users.role`): **Admin, Operator, Registrar, Driver**. A single route allowlist (`app/Config/Access.php`) drives both request authorization and which sidebar links are shown.

| Module | Admin | Registrar | Operator | Driver |
| --- | :-: | :-: | :-: | :-: |
| Dashboard | ✓ | ✓ | ✓ | redirected to checklist records |
| Reports & exports | ✓ | ✓ | | |
| Vehicles, registration, insurance | ✓ | ✓ | | |
| Drivers | ✓ | ✓ | | |
| Driver–vehicle assignments | ✓ | ✓ | | |
| Fuel usage | ✓ | ✓ | | |
| Mechanics | ✓ | ✓ | | |
| Vendors | ✓ | ✓ | ✓ | |
| Spare parts | ✓ | ✓ | ✓ | |
| Job orders (create/edit/receipts) | ✓ | ✓ | ✓ | |
| Job order approval | if flagged | if flagged | if flagged | |
| Car wash | ✓ | ✓ | ✓ | own records |
| Daily checklist | ✓ | ✓ | ✓ | own records |
| Users | ✓ | | | |
| Own profile / password | ✓ | ✓ | ✓ | ✓ |

Special rules:

- **Job order approvers:** a user can approve when `status = Active`, `can_approve_job_orders = 1`, and role is Admin, Operator, or Registrar. Approvers also get read access to job orders and receipts. (The older approval doc says selected Drivers can approve; the code does not allow it.)
- **Driver record scoping:** Drivers only see and edit car wash and daily checklist records whose `created_by` is their own user id. Other roles see all records.
- **Password reset of another user** is Admin-only.

### Login and session

1. User submits username and password (CSRF-protected).
2. Password is checked against a bcrypt hash (`password_hash` / `password_verify`). Unknown user and wrong password give the same error. Inactive accounts are refused.
3. On success the session id is regenerated and the session stores `user_id`, names, `role`, `status`, and the user row without the password.
4. **Every request** (except login/logout) reloads the user from the database: missing, inactive, or unknown-role users are logged out immediately, and role/flag changes take effect on the next request. Then the route is checked against the allowlist; denied requests redirect to the dashboard with an error.
5. Logout destroys the session.

### User management (Admin)

- Fields: username (unique), password (8–72 chars on create), first/middle/last name, role, job title, department (fixed list stored as text: Executive, Accounting, Network, Sales, Technical, Motorpool, Human Resource, Business Center, Enablement, Marketing, Engineering), status (Active/Inactive), can approve job orders.
- Users are never deleted; they are deactivated.
- Self-service password change requires the current password; the new one must be 8–12 chars with upper, lower, digit, and one of `@$!%*?&`. Admin reset has no complexity rule.
- Profile edit: username, names, job title.

### Audit

- `created_by` / `updated_by` (user ids) are set automatically on car wash and daily checklist; `spare_parts.created_by`, `job_orders.requested_by/approved_by`, `jo_receipt.uploaded_by`, and assignment `assigned_by/ended_by` are set explicitly.
- `recent_activities` is a free-text activity log ("Added Company Vehicle with plate number …") written by vehicle, driver, fuel usage, insurance, and registration actions; the dashboard shows the latest 10.

## 3. Modules and flows

### 3.1 Vehicles

- A vehicle is **Company** or **Personal** (`vehicle_ownership`). Common fields live in `vehicles`; ownership-specific fields in `company_vehicles` or `personal_vehicles` (one-to-one).
- **Company vehicle fields:** company (`vehicle_companies`), category (Toktok Vehicles, L300 Vehicles, Lite Ace Vehicles, Others), status, partner (JK2L2, MYFI, ICE, Optimus), MV number, OR/receipt number, registration number, insurance number, has top load.
- **Statuses** (set manually; nothing changes them automatically): Available, Assigned, In Use, Reserved, Under Inspection, Under Maintenance, Under Repair, Out of Service, For Registration Renewal, For Disposal, Disposed.
- **Personal vehicle fields:** owner first/middle/last name, department.
- **Create** runs in one transaction; the plate number must be unique (checked on create only). The form can optionally include the first registration and insurance (dates + optional JPG/PNG/PDF ≤ 5 MB).
- **Edit:** ownership type cannot change.
- **List:** filtered by ownership (default Company), with a registration badge: Expired, Expiring Soon (≤ 30 days), Active, No Registration.
- No delete.

### 3.2 Registration and insurance (Company vehicles only)

The two modules behave identically; each record is a coverage period with a document image.

- **Add (renewal):** end date must be after start date; the latest existing record must already be expired; the new start must be after the previous end; document (JPG/PNG/PDF ≤ 5 MB) is required.
- **Update:** dates and optional new document (old file is kept on disk).
- **Delete:** soft delete (`deleted_at`) and the file is removed.
- **Status shown:** Pending (before start), Active, Expiring (within one month), Expired.

### 3.3 Drivers

- Fields: first/middle/last name, birthdate, contact number (`09…` or `+639…`), partner, license number (unique), license type (Professional / Non-Professional), license issued and expiry dates, license image front and back (required on create, JPG/PNG/PDF ≤ 5 MB), status active/inactive.
- Create is an AJAX JSON endpoint; edit is on the driver view page.
- No delete; drivers are deactivated. No automatic license-expiry alerts.

### 3.4 Driver–vehicle assignments

```mermaid
stateDiagram-v2
    [*] --> Unassigned
    Unassigned --> Assigned: Assign driver to vehicle
    Assigned --> Assigned: Transfer to another vehicle\n(old row closed, new row opened)
    Assigned --> Unassigned: Release
```

- One current vehicle per driver and one current driver per vehicle, enforced by the database: `active` is `1` for the current row and `NULL` for history, with unique keys on `(driver_id, active)` and `(vehicle_id, active)`.
- Only active drivers and Company vehicles without a current driver can be assigned.
- The form carries the driver's current assignment id; if it changed meanwhile, the save is refused ("refresh and try again"). Rows are locked during the change.
- Closing a row sets `active = NULL`, `ended_at`, `ended_by`. History is never deleted and is listed on its own page.
- Assignments do not change vehicle status, and deactivating a driver does not release their vehicle.

### 3.5 Daily checklist (trip record)

One checklist per vehicle trip, filled by the driver (or staff on their behalf).

1. **Before the trip:** driver, vehicle, date/time, from (North/South) and to (one of 15 municipalities), odometer in + photo, inspection of 11 items (brakes, lights, oil, water, battery, air, gas, engine, tires, tools, self — each good / bad / for repair), tools used (free-text lines: name, quantity, condition, notes; up to 20), remarks (required), comments.
2. **After the trip:** the driver edits the checklist to add the odometer out + photo; distance is computed.
3. **Enforcement:** a vehicle cannot get a new checklist while its previous one has no odometer out; odometer in must not be lower than the previous odometer out; each new or changed reading needs a photo.

### 3.6 Fuel usage

- A fuel purchase charged to a **vehicle** or a **container** (e.g. a generator tank; `containers` table).
- Fields: PO number (required), PO amount, sales invoice, date, department, site area, fuel station (Petron Gas Station / Others), liters, actual amount, consumer, driver, note.
- No computed fields; amounts are stored as entered.
- List: date range (default current month), "no sales invoice" filter, free-text search, 25 per page.
- No delete.

### 3.7 Car wash

- Fields: vehicle, driver (active only), wash date, location (≤ 100 chars), notes (≤ 2000), GPS photo (required on create, JPG/PNG ≤ 5 MB).
- Available as a management page and as a standalone form for drivers. Drivers see only their own records. No delete.

### 3.8 Job orders

```mermaid
flowchart LR
    A[Create job order<br/>status Pending, approval Pending] --> B{Approver approves}
    B -->|approval Approved| C[Work: In Progress / On Hold]
    C --> D[Completed]
    A -.edit at any time.-> E[Any edit resets approval to Pending]
    A --> X[Cancelled: cannot be approved]
```

- **Number:** `JO-YYYY-NNNN`, next number per year; unique index with a "number was just taken, submit again" retry message. Can be edited manually (unique, ≤ 30 chars).
- **Fields:** service type (Repair / Maintenance), work status, with budget (flag only), vehicle (Company only), driver (active), mechanic, date requested/started/completed, odometer reading, complaint, diagnosis, work description, other cost, remarks.
- **Work status:** Pending, In Progress, On Hold, Completed, Cancelled — freely selectable; no enforced transitions. (`Approved` remains in the DB enum for legacy rows.)
- **Approval** is separate from work status: `approval_status` Pending → Approved, set by an approver with a conditional update (only when Pending and not Cancelled). Any edit resets approval to Pending.
- **Materials:** lines with item no, material, quantity (> 0), unit, unit price (≥ 0), remarks; line total is a generated column. `materials_cost` = Σ lines, `total_cost` = materials + other cost. Lines are replaced on every save; create/update run in a transaction.
- **Receipts:** 1–10 PDF/JPG/PNG files ≤ 5 MB per upload, stored privately and downloaded through an authorized route; all-or-nothing upload.
- **PDF:** generated in the browser (A4, one page) with details, materials, totals, and signature lines.
- **Vehicle availability:** a vehicle with a job order in Pending, Approved, In Progress, or On Hold counts as "in service" on the dashboard.

### 3.9 Spare parts

- Fields: name, code (`SP` + 5 digits, generated), unit (Pieces/Set/Liter), source (In House/Purchased), condition (New/Refurbished/Used/Damaged), current stock, vendor, unit price, purchase date, remarks.
- Stock is typed in directly; edits overwrite it (no movement ledger).
- **Assign to vehicle:** quantity ≤ current stock; stock is reduced in a transaction. The assignment row per vehicle+part is cumulative (quantity added, last previous/new stock overwritten), so only the latest assignment details are kept. No returns.

### 3.10 Vendors and mechanics

- **Vendors:** generated id (`A` + sequence), name (unique), 11-digit contact, address. Referenced by spare parts.
- **Mechanics:** names, 11-digit contact, address. Referenced by job orders.
- Neither can be deleted.

### 3.11 Dashboard

Optional date range filter. Widgets:

- Company vehicle count by status (Available vs others).
- Vehicles with open job orders, by service type.
- Fuel liters per vehicle per month, fuel cost and liters (vehicles vs containers), with count/average/min/max/cost per liter.
- Car wash and daily checklist counts per Company vehicle.
- Registration and insurance compliance: latest record per vehicle flagged Expired or Expiring (within one month).
- Latest 10 activity log entries; counts of drivers, mechanics, vendors, company vehicles.

### 3.12 Reports

Exports by `report_type`, optional date range and vehicle. Files are Excel-readable `.xls`.

| Report | Date filter | Contents |
| --- | --- | --- |
| Drivers master list | created date | Driver details, license, status, current vehicle |
| Driver assignments | assigned date | Assignment history with assigned/ended by |
| Vehicles master list | — | Vehicle, company details, latest registration and insurance, current driver |
| Vehicle summary | per section | Per vehicle: details, registration/insurance, checklists, car washes, fuel, job orders |
| Fuel usage | fuel date | Fuel records with department, site, driver |
| Job orders (with materials) | date requested | One block per job order plus its materials |
| Job orders list | date requested | One row per job order |
| Spare parts | created / assigned date | Two sheets: inventory and vehicle assignments |
| Daily checklist | checklist date | Inspection, tools, odometer, audit names |
| Car wash | wash date | Wash records with audit names |
| Repairs, Preventive maintenance | created date | **Legacy** tables; currently broken (missing join tables) |

The reports page also shows, per company vehicle, its registration, insurance, car wash, and checklist records. Job order exports do not include approval status or receipts.

## 4. Data model

### 4.1 Entity relationships (active tables)

Solid foreign keys exist only where noted in §4.3; most `user_id` / `created_by` links are logical (no database constraint).

```mermaid
erDiagram
    users ||--o{ recent_activities : logs
    vehicle_ownership ||--o{ vehicles : classifies
    vehicles ||--o| company_vehicles : "company details"
    vehicles ||--o| personal_vehicles : "personal details"
    vehicle_companies ||--o{ company_vehicles : owns
    department ||--o{ personal_vehicles : ""
    vehicles ||--o{ registration : ""
    vehicles ||--o{ insurance : ""
    drivers ||--o{ driver_vehicle_assignments : ""
    vehicles ||--o{ driver_vehicle_assignments : ""
    drivers ||--o{ daily_checklist : ""
    vehicles ||--o{ daily_checklist : ""
    daily_checklist ||--o{ daily_checklist_tools : ""
    vehicles ||--o{ car_wash : ""
    drivers ||--o{ car_wash : ""
    vehicles ||--o{ fuel_usages : "consumer (vehicle)"
    containers ||--o{ fuel_usages : "consumer (container)"
    drivers ||--o{ fuel_usages : ""
    department ||--o{ fuel_usages : ""
    site_area ||--o{ fuel_usages : ""
    vehicles ||--o{ job_orders : ""
    drivers ||--o{ job_orders : ""
    mechanics ||--o{ job_orders : ""
    users ||--o{ job_orders : "requested / approved by"
    job_orders ||--o{ job_order_materials : ""
    job_orders ||--o{ jo_receipt : ""
    vendors ||--o{ spare_parts : ""
    spare_parts ||--o{ vehicle_spare_assignments : ""
    vehicles ||--o{ vehicle_spare_assignments : ""
```

### 4.2 Table dictionary (active tables)

Every table has an integer `id` primary key unless stated. `user_id` on master tables is the user who created the row. Timestamps are `created_at` / `updated_at` unless stated.

**users** — accounts.
`username` (unique), `password` (bcrypt), `first_name`, `middle_name`, `last_name`, `role` enum(Admin, Operator, Registrar, Driver), `job_title`, `department` (text), `status` enum(Active, Inactive), `can_approve_job_orders` bool.

**recent_activities** — activity log. `user_id`, `description` (≤ 255), `created_at`.

**department** — lookup (`name`), e.g. SALES, ADMIN, MAINTENANCE, LALUD, PARANG. Used by personal vehicles and fuel usage.

**site_area** — lookup (`name`): the 15 municipalities and similar sites, used by fuel usage.

**vehicle_ownership** — lookup: Company, Personal.

**vehicle_companies** — lookup (`name`, unique).

**vehicles** — `ownership_id`, `brand`, `model`, `plate_number`, `has_top_load` bool, `user_id`.

**company_vehicles** (one per Company vehicle) — `vehicle_id`, `company_id`, `category` enum, `status` varchar (see §3.1), `partners`, `mv_number`, `receipt_number`, `registration_number`, `insurance_number`, `user_id`.

**personal_vehicles** (one per Personal vehicle) — `vehicle_id`, `owner_first_name`, `owner_middle_name`, `owner_last_name`, `department_id`, `user_id`.

**registration** / **insurance** — `vehicle_id`, `{registration|insurance}_start_date`, `_end_date`, `_image` (file name), `user_id`, `deleted_at` (soft delete).

**drivers** — `first_name`, `middle_name`, `last_name`, `birthdate`, `contact_number` (11), `partner`, `license_number` (unique in validation), `license_type` enum(Non-Professional, Professional), `license_issued_date`, `license_expiration_date`, `license_image_front`, `license_image_back`, `status` enum(active, inactive), `user_id`.

**driver_vehicle_assignments** — `driver_id`, `vehicle_id`, `active` (1 = current, NULL = ended), `assigned_at`, `assigned_by`, `ended_at`, `ended_by`, `notes` (≤ 500). Unique `(driver_id, active)` and `(vehicle_id, active)`.

**daily_checklist** — `drivers_id`, `vehicle_id`, `datetime`, `location_from`, `location_to`, eleven `*_status` columns (good / bad / for_repair), `odometer_in`, `odometer_out`, `distance_traveled` (decimal 12,1), `odometer_in_image`, `odometer_out_image`, `remarks`, `comments`, `created_by`, `updated_by`. Indexed on `(datetime, id)` and `(created_by, datetime, id)`.

**daily_checklist_tools** — `daily_checklist_id` (cascade delete), `tool_name` (≤ 100), `quantity`, `condition`, `remarks` (≤ 500).

**car_wash** (PK `wash_id`) — `vehicle_id`, `driver_id`, `wash_date`, `location`, `notes`, `picture_gps` (file name), `user_id`, `created_by`, `updated_by`.

**fuel_usages** — `consumer_type` enum(vehicle, container), `consumer_id` (vehicle or container id; polymorphic, no FK), `po_number`, `po_amount`, `sales_invoice`, `date`, `department_id`, `site_area_id`, `fuel_station` enum(Petron Gas Station, Others), `liters`, `actual_amount`, `driver_id`, `note`, `user_id`.

**containers** — `name`, `user_id`. Non-vehicle fuel consumers.

**job_orders** — `jo_number` (unique), `service_type` enum(Repair, Maintenance), `status` enum(Pending, Approved*, In Progress, On Hold, Completed, Cancelled), `approval_status` enum(Pending, Approved), `with_budget` bool, `vehicle_id`, `driver_id`, `mechanic_id`, `date_requested`, `date_started`, `date_of_completion`, `odometer_reading`, `complaint`, `diagnosis`, `work_description`, `materials_cost`, `other_cost`, `total_cost`, `requested_by`, `approved_by`, `approved_at`, `remarks`. Legacy: `approval_signatory`, `completed_by` (never written). *`Approved` work status is legacy.

**job_order_materials** — `job_order_id` (cascade delete), `item_no` (unique per job order), `material_name`, `quantity`, `unit`, `unit_price`, `total_cost` (generated = quantity × unit price), `remarks`.

**jo_receipt** — `job_order_id` (cascade delete), `file_name`, `original_name`, `mime_type`, `file_size`, `uploaded_by`, `created_at`.

**mechanics** — `first_name`, `middle_name`, `last_name`, `contact_number`, `address`, `user_id`.

**vendors** — `generated_id` (unique), `name` (unique), `contact_number`, `address`, `user_id`.

**spare_parts** — `name`, `part_code` (unique), `unit` enum(Pieces, Set, Liter), `source` enum(In House, Purchased), `condition` enum(New, Refurbished, Used, Damaged), `current_stock`, `minimum_stock` (unused), `vendor_id`, `unit_price`, `purchase_date`, `remarks`, `created_by`.

**vehicle_spare_assignments** — `vehicle_id`, `spare_part_id`, `quantity` (cumulative), `previous_stock`, `new_stock`, `assigned_by`, `assigned_at`, `remarks`.

### 4.3 Database foreign keys

Enforced in the database: daily_checklist → drivers, vehicles (cascade); daily_checklist_tools → daily_checklist (cascade); car_wash → drivers; job_orders → vehicles, drivers, mechanics; job_order_materials → job_orders; jo_receipt → job_orders; spare_parts → users, vendors; vehicle_spare_assignments → vehicles, spare_parts, users. All other relationships are enforced only in application code.

### 4.4 Legacy tables (do not migrate as active features)

| Table(s) | State |
| --- | --- |
| `repairs`, `maintenance`, `main_category`, `line_category` | Replaced by job orders; only read by two broken legacy exports. Migrate as historical data if needed. |
| `odometer_trackings` | Replaced by odometer fields on `daily_checklist`. |
| `tools`, `tool_stock`, `tool_assignments` | Tool inventory/assignment feature was removed; tools are now free-text lines on daily checklists. |
| `purchased_parts`, `in_house_parts`, `planned_spare_parts` | Replaced by `spare_parts`. |
| `top_load_registration`, `vehicle_reports`, `vehicle_status` | Unused. (`SourceModel` points to a `source` table that no longer exists.) |
| `budget_request*` | Dropped; replaced by job order receipts. |

## 5. File storage

| Files | Location | Access | Naming |
| --- | --- | --- | --- |
| Driver licenses | `uploads/drivers/` | public URL | `license_front_{hex}.{ext}` |
| Registration / insurance docs | `uploads/registration/`, `uploads/insurance/` | public URL | `{type}_{PLATE}_{Ymd}_{rand}.{ext}` |
| Car wash GPS photos | `uploads/car_wash/` | public URL | `CW-{Ymd}-{6 digits}.{ext}` |
| Job order receipts | `writable/uploads/job_order_receipts/` | authorized download | `{JO}_{date}_receipt_{hex}.{ext}` |
| Odometer photos | `writable/uploads/daily_checklist_odometer/` | authorized, scoped like the record | `checklist_{in\|out}_{timestamp}_{hex}.{ext}` |

The database stores only the file name. Limits are 5 MB (10 MB for odometer photos); allowed types are JPG/PNG (plus PDF for documents, WEBP for odometer photos).

## 6. Known quirks worth fixing in the rebuild

- Public upload folders (driver licenses, registration, insurance, car wash) are reachable by URL without login; store them privately like receipts and odometer photos.
- Uniqueness checks are inconsistent: plate number and license number are not re-checked on edit; vendor name may fail its unique check on an unchanged edit; spare part and vendor codes are generated from counts/max ids and can collide under concurrency.
- Operator and Registrar can open Edit Profile but cannot save it (missing route permission).
- Expiry windows differ: 30 days on the vehicle list, one month elsewhere.
- Vehicle status is manual and not linked to driver assignments or job orders.
- Spare part stock has no movement ledger, and vehicle assignments overwrite history.
- Job order status has no enforced transitions; `completed_by` is never recorded.
- Registration/insurance delete removes the file but keeps the soft-deleted row.
- A dashboard fuel chart hardcodes vehicle id 32 into the "Others" group.
- Activity log entries are free text; a structured audit trail (entity, action, before/after) would be more useful.
- The old daily checklist data (before 2026-11-24) has odometer typos and many trips without odometer out.
