# Data model: Ignition (Vehicle Management System)

> Status: Approved · Version 0.5 · Updated 2026-12-28 · Based on PRD v1.1, tech design v0.6

## 1. Overview
The **vehicle** is the center. Company vehicles have **compliance periods** (registration and insurance), **assignments** to **drivers**, **job orders** with **materials**, **receipts** and **events**, trip **checklists** with **tools**, **car washes**, **fuel entries**, and parts issued through **stock movements**. Personal vehicles have only fuel entries (BR-07a). **Users** sign in through **sessions**. A Driver user links to one driver record. Admin-managed lists (departments, site areas, containers, vehicle companies, partners, vehicle categories, fuel stations) share one **lookup values** table. Every upload is a row in **files**. Every change is written to the append-only **audit logs**. **Document counters** and **job runs** support numbering and the scheduled jobs.

Design choices:
- **One `vehicles` table** with an `ownership` column and nullable company and personal fields, guarded by CHECK constraints. The legacy three-table split added joins without benefit.
- **One `lookup_values` table** with a `type` column instead of seven near-identical tables. The service checks that a referenced value has the right type.
- **Inspection items are 11 columns** on `checklists`, because the PRD fixes the list (AC-27.2).
- **Who created or changed a record** comes from `audit_logs`. Explicit actor columns exist only where the business needs them: approver, submitter, completer, assignment start and end, stock movements, uploads, and who filed a checklist or car wash.
- **Case-insensitive uniqueness** uses a normalized `*Key` column with a plain unique index (e.g. `plateKey` = uppercase, no spaces or dashes). Prisma can't declare expression indexes.

## 2. ERD
```mermaid
erDiagram
  USER ||--o{ SESSION : has
  USER |o--o| DRIVER : "linked driver"
  USER ||--o{ AUDIT_LOG : acts
  LOOKUP_VALUE ||--o{ VEHICLE : "company, category, partner, owner dept"
  LOOKUP_VALUE ||--o{ DRIVER : partner
  LOOKUP_VALUE ||--o{ USER : department
  LOOKUP_VALUE ||--o{ FUEL_ENTRY : "container, station, dept, site"
  LOOKUP_VALUE ||--o{ CHECKLIST : "origin, destination"
  VEHICLE ||--o{ COMPLIANCE_PERIOD : has
  VEHICLE ||--o{ ASSIGNMENT : ""
  DRIVER ||--o{ ASSIGNMENT : ""
  VEHICLE ||--o{ FUEL_ENTRY : ""
  DRIVER ||--o{ FUEL_ENTRY : ""
  VEHICLE ||--o{ JOB_ORDER : ""
  DRIVER ||--o{ JOB_ORDER : ""
  MECHANIC ||--o{ JOB_ORDER : ""
  CHECKLIST |o--o{ JOB_ORDER : "source"
  JOB_ORDER ||--o{ JOB_ORDER_MATERIAL : contains
  JOB_ORDER ||--o{ JOB_ORDER_RECEIPT : has
  JOB_ORDER ||--o{ JOB_ORDER_EVENT : timeline
  SPARE_PART |o--o{ JOB_ORDER_MATERIAL : "stock part"
  VEHICLE ||--o{ CHECKLIST : ""
  DRIVER ||--o{ CHECKLIST : ""
  CHECKLIST ||--o{ CHECKLIST_TOOL : carries
  VEHICLE ||--o{ CAR_WASH : ""
  DRIVER ||--o{ CAR_WASH : ""
  VENDOR |o--o{ SPARE_PART : "default vendor"
  SPARE_PART ||--o{ STOCK_MOVEMENT : ledger
  VENDOR |o--o{ STOCK_MOVEMENT : "received from"
  VEHICLE |o--o{ STOCK_MOVEMENT : "issued to / returned from"
  JOB_ORDER |o--o{ STOCK_MOVEMENT : "issued for"
  FILE ||--o| COMPLIANCE_PERIOD : document
  FILE ||--o| JOB_ORDER_RECEIPT : file
  FILE ||--o| CHECKLIST : "odometer photos"
  FILE ||--o| CAR_WASH : photo
  DRIVER ||--|{ DRIVER_LICENSE : "license history"
  FILE ||--o| DRIVER_LICENSE : "license images"
```
`SYSTEM_SETTINGS`, `DOCUMENT_COUNTER`, and `JOB_RUN` stand alone. Append-only tables (`job_order_events`, `stock_movements`, `files`, `audit_logs`) keep the standard `updatedAt` column but are never updated.

## 3. Entities
Every table has `id` (UUID, PK), `createdAt`, and `updatedAt` (timestamptz) unless stated. Those columns aren't repeated below.

### User (`users`)
Sign-in accounts. Serves: US-01, US-02, US-03

| Field | Type | Constraints | Notes |
|---|---|---|---|
| username | varchar(50) | unique, required | Stored lowercase and trimmed (AC-03.2) |
| passwordHash | text | required | argon2id; never selected outside `auth` |
| firstName, lastName | varchar(100) | required | |
| middleName | varchar(100) | optional | |
| jobTitle | varchar(100) | optional | |
| email | varchar(254) | unique, optional | Stored lowercase and trimmed; where reminder digests go (AC-13.2) |
| departmentId | UUID | FK lookup_values, optional | Type DEPARTMENT (BR-34) |
| role | UserRole | required | |
| isActive | boolean | default true | BR-01: never deleted |
| canApproveJobOrders | boolean | default false | CHECK: false when role = DRIVER (BR-04) |
| mustChangePassword | boolean | default false | BR-03 |
| driverId | UUID | FK drivers, unique, optional | CHECK: required when role = DRIVER, null otherwise (AC-03.3) |
| lastLoginAt | timestamptz | optional | |

- Relations: department → Restrict; driver → Restrict.
- Indexes: `username` (unique), `driverId` (unique), `(role, isActive)` for approver and recipient lookups.

### Session (`sessions`)
Server-side sessions (ADR-0002). Serves: US-01

| Field | Type | Constraints | Notes |
|---|---|---|---|
| userId | UUID | FK users, required | |
| tokenHash | char(64) | unique | SHA-256 of the cookie token |
| csrfToken | varchar(64) | required | |
| expiresAt | timestamptz | required | Absolute expiry |
| idleExpiresAt | timestamptz | optional | Null for Drivers (no idle timeout) |
| lastSeenAt | timestamptz | required | |
| revokedAt | timestamptz | optional | |

- Relations: user → Cascade. Sessions belong to the user and aren't history.
- Indexes: `tokenHash` (unique), `userId`, `expiresAt` for cleanup.

### LookupValue (`lookup_values`)
Admin-managed lists. Serves: US-37 (and every form that offers these lists)

| Field | Type | Constraints | Notes |
|---|---|---|---|
| type | LookupType | required | |
| name | varchar(100) | required | Display name |
| nameKey | varchar(100) | unique with type | Lowercase, trimmed (AC-37.2) |
| isActive | boolean | default true | BR-33: deactivated, never deleted |
| sortOrder | integer | default 0 | Order in dropdowns |

- Indexes: `(type, nameKey)` unique; `(type, isActive, sortOrder)` for dropdowns.

### SystemSettings (`system_settings`)
A single row of settings. Serves: BR-09, US-13

| Field | Type | Constraints | Notes |
|---|---|---|---|
| singleton | boolean | unique, default true, CHECK true | Guarantees a single row |
| reminderWindowDays | integer | default 30, CHECK 1–180 | BR-09 |
| reminderSendTime | varchar(5) | default '07:00' | Asia/Manila time |

### Driver (`drivers`)
Driver records and licenses. Serves: US-25, US-26, US-13

| Field | Type | Constraints | Notes |
|---|---|---|---|
| firstName, lastName | varchar(100) | required | Personal data |
| middleName | varchar(100) | optional | |
| birthdate | date | required | Personal data; field rule restricted |
| contactNumber | varchar(16) | required | E.164 (`+639…`); field rule restricted |
| partnerId | UUID | FK lookup_values, optional | Type PARTNER (BR-35) |
| licenseNumber | varchar(30) | required | Field rule restricted; masked elsewhere |
| licenseKey | varchar(50) | unique | Uppercase, no spaces (AC-25.2) |
| licenseType | LicenseType | required | |
| licenseIssuedOn | date | nullable | |
| licenseExpiresOn | date | required | CHECK > licenseIssuedOn when known (AC-25.3). Cached copy of the current license's expiry (BR-41), written in the same transaction as any license entry change (#298) |
| licenseFrontFileId | | | Removed (#298): moved to DriverLicense |
| licenseBackFileId | | | Removed (#298): moved to DriverLicense |
| isActive | boolean | default true | BR-25 |
| anonymizedAt | timestamptz | optional | NFR-08 |

- Relations: partner → Restrict; license entries (#298).
- Indexes: `licenseKey` (unique), `(isActive, licenseExpiresOn)` for reminders, `(lastName, firstName)` for search, `partnerId`.

### DriverLicense (`driver_licenses`)
A driver's license entries: the first from the driver form, then renewals. Serves: US-47, AC-25.1, AC-25.4, BR-41 (#298)

| Field | Type | Constraints | Notes |
|---|---|---|---|
| driverId | UUID | FK drivers, required | |
| expiresOn | date | required | A new entry's expiry must be after the current one (AC-47.2) and after `drivers.licenseIssuedOn` (AC-25.3) |
| frontFileId | UUID | FK files, unique, optional | Required by the API; null after anonymizing |
| backFileId | UUID | FK files, unique, optional | Same |
| createdById | UUID | FK users, optional | Null on entries created by the migration from existing drivers |
| voidReason | varchar(500) | optional | Required when voiding (BR-41) |
| voidedAt | timestamptz | optional | Voided entries stay listed and stop counting |
| voidedById | UUID | FK users, optional | |

- The current license is the non-voided entry with the latest `expiresOn`, newest `createdAt` on a tie (BR-41). At least one entry stays non-voided.
- Never deleted. Replaced images stay referenced through the audit log, like compliance documents (AC-47.4).
- Relations: driver, files, users → Restrict.
- Indexes: `(driverId, voidedAt, expiresOn)` for the current license, `createdById`, `voidedById`.

### Vehicle (`vehicles`)
Company and personal vehicles. Serves: US-04 to US-08

| Field | Type | Constraints | Notes |
|---|---|---|---|
| ownership | VehicleOwnership | required, can't change | AC-05.2 |
| plateNumber | varchar(20) | required | As entered |
| plateKey | varchar(20) | unique | Uppercase, no spaces or dashes (BR-05) |
| brand, model | varchar(60) | required | |
| companyId | UUID | FK lookup_values | Company only, required (type VEHICLE_COMPANY) |
| categoryId | UUID | FK lookup_values | Company only, required (type VEHICLE_CATEGORY) |
| partnerId | UUID | FK lookup_values, optional | Company only (type PARTNER) |
| mvNumber | varchar(30) | optional | Company only |
| orNumber | varchar(30) | optional | Company only |
| hasTopLoad | boolean | default false | |
| ownerFirstName, ownerLastName | varchar(100) | | Personal only, required |
| ownerMiddleName | varchar(100) | optional | Personal only |
| ownerDepartmentId | UUID | FK lookup_values | Personal only, required (type DEPARTMENT) |
| derivedStatus | DerivedVehicleStatus | default AVAILABLE | Recalculated in-transaction (tech design §4) |
| manualStatus | ManualVehicleStatus | optional | Overrides derived (BR-07) |
| manualStatusReason | varchar(500) | optional | Required with manualStatus |
| manualStatusSetAt | timestamptz | optional | |

- CHECK: company fields set only when `ownership = COMPANY` (company and category required), owner fields only when `PERSONAL` (first name, last name, and department required); personal vehicles have no manual status; `manualStatusReason` is set exactly when `manualStatus` is. `hasTopLoad` is allowed on both.
- Grant: `ignition_app` may select, insert, and update vehicles, never delete (BR-06).
- Relations: all lookups → Restrict.
- Indexes: `plateKey` (unique), `(ownership, manualStatus, derivedStatus)` for lists and dashboard counts, `companyId`, `categoryId`, `partnerId`, `ownerDepartmentId`, `(brand, model)` for search.

### CompliancePeriod (`compliance_periods`)
Registration, insurance, and top load periods. Serves: US-09 to US-12, US-13, US-46

| Field | Type | Constraints | Notes |
|---|---|---|---|
| vehicleId | UUID | FK vehicles, required | Company vehicles only (BR-11, checked in service) |
| type | ComplianceType | required | |
| referenceNumber | varchar(50) | required | Registration number or policy number |
| startDate | date | required | |
| endDate | date | required | CHECK > startDate (AC-09.2) |
| documentFileId | UUID | FK files, required | The OR for registration, the policy for insurance, the top load document for top load. Older documents stay in `files`; the audit diff keeps the old id (AC-11.1) |
| crDocumentFileId | UUID | FK files, optional | The CR, registration only (AC-09.5). Required on create and on any edit of a registration period; null on insurance, top load, and registration periods saved before the OR and CR split (#255) |
| status | PeriodStatus | default ACTIVE | ACTIVE or VOIDED |
| voidReason | varchar(500) | optional | Required when VOIDED (BR-10) |
| voidedAt | timestamptz | optional | |
| voidedById | UUID | FK users, optional | |

- Exclusion constraint (raw SQL): no overlapping `daterange(startDate, endDate, '[)')` per `(vehicleId, type)` among ACTIVE rows (AC-09.3). The upper bound is open so a renewal may start on the previous end date (AC-10.1); coverage still includes the end date (BR-08).
- CHECK: `endDate > startDate`; `status = 'VOIDED'` exactly when `voidReason`, `voidedAt`, and `voidedById` are set.
- Grant: `ignition_app` may select, insert, and update periods, never delete (BR-10).
- `btree_gist` is installed `WITH SCHEMA public`, and the constraint names its operator classes with the schema (`public.gist_uuid_ops`, `public.gist_enum_ops`).
- Relations: vehicle → Restrict; document → Restrict; crDocument → Restrict; voidedBy → Restrict.
- Indexes: `(vehicleId, type, status, endDate)` for compliance status, `(type, status, endDate)` for reminders, `documentFileId`, `crDocumentFileId`, `voidedById`.
- The CR rules (required for registration, refused for insurance, different from the OR) are checked in the service, not by a CHECK, so older registration periods without a CR stay valid.

### Assignment (`assignments`)
Driver–vehicle assignment history. Serves: US-26, AC-25.5

| Field | Type | Constraints | Notes |
|---|---|---|---|
| driverId | UUID | FK drivers, required | |
| vehicleId | UUID | FK vehicles, required | Company only |
| startedAt | timestamptz | required | |
| startedById | UUID | FK users, required | |
| endedAt | timestamptz | optional | Null = current |
| endedById | UUID | FK users, optional | |
| endReason | varchar(537) | optional | Allows a generated transfer reason with a 20-character plate and a 500-character note |

- Partial unique indexes (raw SQL): `(driverId) WHERE endedAt IS NULL` and `(vehicleId) WHERE endedAt IS NULL` (BR-24).
- CHECKs: `endedAt` and `endedById` are set together, and `endedAt` is not before `startedAt`.
- Relations: driver, vehicle, users → Restrict. History is never deleted (BR-25).
- Indexes: `(driverId, startedAt)`, `(vehicleId, startedAt)`, `startedById`, `endedById`.

### FuelEntry (`fuel_entries`)
One fuel purchase. Serves: US-14 to US-16, AC-06.2, AC-38.4

| Field | Type | Constraints | Notes |
|---|---|---|---|
| purchaseDate | date | required | |
| consumerType | FuelConsumerType | required | |
| vehicleId | UUID | FK vehicles, optional | CHECK: set only when VEHICLE |
| containerId | UUID | FK lookup_values, optional | CHECK: set only when CONTAINER (type CONTAINER) |
| odometer | decimal(10,1) | optional | CHECK: required when VEHICLE (AC-14.2); order checked in the service |
| poNumber | varchar(50) | required | |
| poAmount | decimal(18,2) | required, CHECK > 0 | PHP |
| actualAmount | decimal(18,2) | required, CHECK > 0 | PHP |
| liters | decimal(10,3) | required, CHECK > 0 | BR-14 |
| salesInvoice | varchar(50) | optional | Null = "Missing invoice" (AC-15.1) |
| fuelStationId | UUID | FK lookup_values, required | Type FUEL_STATION |
| departmentId | UUID | FK lookup_values, required | Type DEPARTMENT |
| siteAreaId | UUID | FK lookup_values, required | Type SITE_AREA |
| driverId | UUID | FK drivers, optional | |
| note | text | optional | |

- CHECKs: VEHICLE entries have `vehicleId` and `odometer` and no `containerId`; CONTAINER entries have `containerId` and no `vehicleId` or `odometer`; `poAmount`, `actualAmount`, and `liters` are above zero.
- Price per liter is computed on read (actualAmount ÷ liters), not stored.
- Relations: all → Restrict. Entries are never deleted (BR-16).
- Indexes: `purchaseDate`, `(vehicleId, purchaseDate, createdAt)` for odometer order and km/L, `(containerId, purchaseDate)`, `departmentId`, `siteAreaId`, `fuelStationId`, `driverId`, `poNumber`, `salesInvoice`.

### Mechanic (`mechanics`)
Serves: US-36, US-17

| Field | Type | Constraints | Notes |
|---|---|---|---|
| firstName, lastName | varchar(100) | required | |
| middleName | varchar(100) | optional | |
| contactNumber | varchar(16) | optional | E.164 |
| address | varchar(255) | optional | |
| isActive | boolean | default true | AC-36.3 |

- Indexes: `(isActive, lastName)`.

### Vendor (`vendors`)
Serves: US-36, US-33, US-34

| Field | Type | Constraints | Notes |
|---|---|---|---|
| code | varchar(10) | unique, generated | `V-{NNNN}` from sequence `vendor_code_seq` |
| name | varchar(150) | required | |
| nameKey | varchar(150) | unique | Lowercase, trimmed (AC-36.1) |
| contactNumber | varchar(16) | optional | E.164 |
| address | varchar(255) | optional | |
| isActive | boolean | default true | |

### JobOrder (`job_orders`)
Serves: US-17 to US-24, US-29, AC-06.3, AC-07.1

| Field | Type | Constraints | Notes |
|---|---|---|---|
| number | varchar(20) | unique | `JO-{YYYY}-{NNNN}` (BR-19) |
| numberYear | integer | required | Year of dateRequested |
| numberSeq | integer | required | Unique with numberYear |
| serviceType | ServiceType | required | |
| status | JobOrderStatus | default DRAFT | Lifecycle in PRD F6 |
| vehicleId | UUID | FK vehicles, required | Company, not Disposed (BR-18) |
| driverId | UUID | FK drivers, optional | |
| mechanicId | UUID | FK mechanics, optional | |
| sourceChecklistId | UUID | FK checklists, optional | AC-29.2. Set on create only |
| dateRequested | date | required | |
| dateStarted | date | optional | AC-21.1 |
| dateCompleted | date | optional | AC-21.3 |
| odometer | decimal(10,1) | optional | |
| complaint | text | required | |
| diagnosis | text | optional | |
| workDescription | text | optional | |
| materialsCost | decimal(18,2) | default 0 | Sum of lines, kept in step by the service |
| otherCost | decimal(18,2) | default 0, CHECK ≥ 0 | |
| totalCost | decimal(18,2) | default 0 | materialsCost + otherCost |
| remarks | text | optional | |
| returnNote | text | optional | Latest return note (AC-20.2) |
| holdReason | varchar(500) | optional | Current hold reason |
| cancelReason | varchar(500) | optional | |
| submittedById / submittedAt | UUID / timestamptz | FK users, optional | Self-approval rule (BR-20) |
| approvalEditorIds | UUID[] | default empty | Users who changed the scope or cost while For approval, plus the submitters of returned rounds; they can't approve (BR-20). Cleared on approval |
| approvedById / approvedAt | UUID / timestamptz | FK users, optional | |
| completedById / completedAt | UUID / timestamptz | FK users, optional | |
| createdById | UUID | FK users, required | Requested by (PDF signature line) |

- Relations: all → Restrict.
- Indexes: `number` (unique), `(numberYear, numberSeq)` (unique), `(status, dateRequested)`, `(vehicleId, status)` for derived status, `(vehicleId, dateRequested)` for the profile, `mechanicId`, `driverId`, `sourceChecklistId`, `submittedById`, `approvedById`, `completedById`, `createdById`, `serviceType`.

### JobOrderMaterial (`job_order_materials`)
Serves: US-18, BR-22

| Field | Type | Constraints | Notes |
|---|---|---|---|
| jobOrderId | UUID | FK job_orders, required | |
| lineNo | integer | unique with jobOrderId | Display order |
| description | varchar(200) | required | Copied from the part when linked |
| quantity | decimal(12,2) | required, CHECK > 0 | |
| unit | varchar(20) | required | |
| unitPrice | decimal(18,2) | required, CHECK ≥ 0 | Kept even if the part's price changes |
| lineTotal | decimal(18,2) | required | quantity × unitPrice, set by the service |
| sparePartId | UUID | FK spare_parts, optional | Issued at completion (BR-22) |
| remarks | varchar(500) | optional | |

- Relations: jobOrder → Cascade (lines belong to the job order; job orders aren't deleted anyway); sparePart → Restrict.
- Indexes: `(jobOrderId, lineNo)` (unique), `sparePartId`.

### JobOrderReceipt (`job_order_receipts`)
Serves: US-22

| Field | Type | Constraints | Notes |
|---|---|---|---|
| jobOrderId | UUID | FK job_orders, required | |
| fileId | UUID | FK files, unique | |
| uploadedById | UUID | FK users, required | |

- Removal deletes the row (audited, AC-22.3); orphan cleanup removes the file.
- Relations: jobOrder → Cascade; file → Restrict; uploadedBy → Restrict.
- Indexes: `jobOrderId`, `fileId` (unique), `uploadedById`.

### JobOrderEvent (`job_order_events`)
Lifecycle timeline (BR-23). Serves: US-19 to US-21

| Field | Type | Constraints | Notes |
|---|---|---|---|
| jobOrderId | UUID | FK job_orders, required | |
| action | JobOrderAction | required | |
| fromStatus | JobOrderStatus | optional | Null for CREATE |
| toStatus | JobOrderStatus | required | |
| note | text | optional | Return note, hold or cancel reason |
| actorId | UUID | FK users, required | |

- Relations: jobOrder → Cascade; actor → Restrict.
- Indexes: `(jobOrderId, createdAt)`, `actorId`.

### DocumentCounter (`document_counters`)
Per-year numbering (tech design §4). Serves: AC-17.2

| Field | Type | Constraints | Notes |
|---|---|---|---|
| type | CounterType | unique with year | |
| year | integer | unique with type | |
| lastValue | integer | default 0 | Incremented with `UPDATE … RETURNING` |


### Checklist (`checklists`)
One per trip. Serves: US-27 to US-30, AC-38.3

| Field | Type | Constraints | Notes |
|---|---|---|---|
| vehicleId | UUID | FK vehicles, required | Company only |
| driverId | UUID | FK drivers, required | Ownership rule for Drivers |
| startedAt | timestamptz | required | Trip date and time |
| originSiteId | UUID | FK lookup_values, required | Type SITE_AREA |
| destinationSiteId | UUID | FK lookup_values, required | Type SITE_AREA |
| status | ChecklistStatus | default OPEN | |
| odometerIn | decimal(10,1) | required, CHECK ≥ 0 | |
| odometerInPhotoId | UUID | FK files, unique, required | |
| odometerOut | decimal(10,1) | optional | CHECK ≥ odometerIn (AC-28.2) |
| odometerOutPhotoId | UUID | FK files, unique, optional | CHECK: set when odometerOut is set |
| distance | decimal(10,1) | optional | odometerOut − odometerIn (BR-29) |
| completedAt | timestamptz | optional | |
| brakes, lights, oil, water, battery, air, gas, engine, tires, tools, self | InspectionResult | required | 11 items (AC-27.2) |
| hasIssues | boolean | default false | True when any item is BAD or FOR_REPAIR (AC-29.1) |
| remarks | text | required | |
| comments | text | optional | |
| createdById | UUID | FK users, required | Who filed it (driver or staff) |

- Partial unique index (raw SQL): `(vehicleId) WHERE status = 'OPEN'` (BR-27). One open checklist per driver (BR-45) is checked in the service.
- CHECK: `status = 'COMPLETED'` exactly when odometerOut, odometerOutPhotoId, and completedAt are set.
- Relations: all → Restrict.
- Indexes: `(vehicleId, startedAt)`, `(driverId, startedAt)`, `(startedAt, id)` for the default list order, `(startedAt DESC, id)` for the report export order, `(status, startedAt)` for Overdue, `(hasIssues, startedAt)`, `originSiteId`, `destinationSiteId`, `createdById`.

### ChecklistTool (`checklist_tools`)
Tools carried on a trip. Serves: AC-27.2

| Field | Type | Constraints | Notes |
|---|---|---|---|
| checklistId | UUID | FK checklists, required | At most 20 per checklist (service) |
| lineNo | integer | unique with checklistId | |
| name | varchar(100) | required | |
| quantity | integer | required, CHECK > 0 | |
| condition | InspectionResult | required | |
| notes | varchar(500) | optional | |

- Relations: checklist → Cascade.
- Indexes: `(checklistId, lineNo)` (unique).

### CarWash (`car_washes`)
Serves: US-31, US-32

| Field | Type | Constraints | Notes |
|---|---|---|---|
| vehicleId | UUID | FK vehicles, required | Company only |
| driverId | UUID | FK drivers, required | Ownership rule for Drivers |
| washDate | date | required | |
| location | varchar(100) | required | |
| notes | varchar(2000) | optional | |
| photoFileId | UUID | FK files, unique, required | |
| createdById | UUID | FK users, required | |

- Relations: all → Restrict (BR-30).
- Indexes: `(vehicleId, washDate)`, `(driverId, washDate)`, `washDate`, `createdById`.

### SparePart (`spare_parts`)
Serves: US-33 to US-35, AC-38.5

| Field | Type | Constraints | Notes |
|---|---|---|---|
| code | varchar(10) | unique, generated | `SP-{NNNNN}` from sequence `spare_part_code_seq` (AC-33.2) |
| name | varchar(150) | required | |
| unit | PartUnit | required | |
| source | PartSource | required | |
| condition | PartCondition | required | |
| minimumStock | decimal(12,2) | default 0, CHECK ≥ 0 | Low-stock flag (AC-35.1) |
| currentStock | decimal(12,2) | default 0, CHECK ≥ 0 | Maintained only by stock movements (BR-31) |
| lastUnitPrice | decimal(18,2) | optional | From the latest receipt; default for job order lines |
| defaultVendorId | UUID | FK vendors, optional | |
| remarks | text | optional | |
| isActive | boolean | default true | |

- Relations: defaultVendor → Restrict.
- Indexes: `code` (unique), `name`, `defaultVendorId`, `(isActive, currentStock)`.

### StockMovement (`stock_movements`)
The stock ledger. Serves: US-34, US-35, BR-22, AC-35.3

| Field | Type | Constraints | Notes |
|---|---|---|---|
| sparePartId | UUID | FK spare_parts, required | |
| type | StockMovementType | required | |
| quantityChange | decimal(12,2) | required, CHECK ≠ 0 | Positive for RECEIVED and RETURNED, negative for ISSUED, either sign for ADJUSTED |
| stockAfter | decimal(12,2) | required, CHECK ≥ 0 | |
| movementDate | date | required | |
| unitPrice | decimal(18,2) | optional | RECEIVED |
| vendorId | UUID | FK vendors, optional | RECEIVED |
| vehicleId | UUID | FK vehicles, optional | Required for ISSUED and RETURNED |
| jobOrderId | UUID | FK job_orders, optional | ISSUED for a job order. |
| reference | varchar(100) | optional | e.g. receipt number |
| reason | varchar(500) | optional | Required for ADJUSTED (AC-34.5) |
| createdById | UUID | FK users, required | |

- CHECKs on the sign of `quantityChange` by type, and the required fields above.
- Relations: all → Restrict.
- Indexes: `(sparePartId, createdAt)` for the ledger, `(vehicleId, sparePartId)` for returns and the vehicle tab, `jobOrderId`, `vendorId`, `createdById`, `movementDate`.

### File (`files`)
Every upload (ADR-0004). Serves: US-09, US-22, US-25, US-27, US-28, US-31

| Field | Type | Constraints | Notes |
|---|---|---|---|
| category | FileCategory | required | Decides size limit, allowed types, and folder |
| storageKey | varchar(200) | unique | Random path on the uploads volume |
| thumbnailKey | varchar(200) | optional | `sharp` thumbnail for images |
| originalName | varchar(255) | required | Shown on download |
| mimeType | varchar(100) | required | From magic bytes (`file-type`) |
| sizeBytes | integer | required | |
| uploadedById | UUID | FK users, required | |

- Relations: uploadedBy → Restrict.
- Indexes: `storageKey` (unique), `uploadedById`, `createdAt` for orphan cleanup.

### AuditLog (`audit_logs`)
Append-only audit trail (F14). Serves: US-40, AC-38.5, NFR-07

| Field | Type | Constraints | Notes |
|---|---|---|---|
| actorId | UUID | FK users, optional | Null for system jobs |
| action | varchar(60) | required | e.g. `vehicle.updated`, `job_order.approved`, `report.exported` |
| entityType | varchar(40) | required | e.g. `Vehicle` |
| entityId | UUID | optional | Null for actions without a record (exports) |
| changes | jsonb | optional | `{ field: { from, to } }`, personal fields masked (AC-40.4) |
| metadata | jsonb | optional | e.g. export filters |
| requestId | varchar(64) | optional | |

- The app's database role has INSERT and SELECT only on this table (raw SQL grant, AC-40.5).
- Relations: actor → Restrict.
- Indexes: `(entityType, entityId, createdAt)` for history tabs, `(actorId, createdAt)`, `(action, createdAt)`, `createdAt`.

### IdempotencyKey (`idempotency_keys`)
Replays of create requests sent with an `Idempotency-Key` header (API conventions). Serves: TC-IDEM-01

| Field | Type | Constraints | Notes |
|---|---|---|---|
| userId | UUID | FK users, required; unique with key | Keys are per user |
| key | UUID | required | The client's `Idempotency-Key` |
| method | varchar(10) | required | |
| path | varchar(200) | required | A key reused on another path is refused |
| requestHash | char(64) | optional | SHA-256 of the request body; a saved key sent with other data is refused. Null on keys from before #380, which still replay |
| statusCode | integer | optional | Null while the first request is still running |
| responseBody | jsonb | optional | The first response, replayed on repeats |
| expiresAt | timestamptz | required | 24 hours after the first request |

- Relations: user → Cascade (keys are disposable).
- Indexes: `(userId, key)` (unique), `expiresAt` for the nightly purge.

### JobRun (`job_runs`)
Scheduled job log (ADR-0006). Serves: US-13

| Field | Type | Constraints | Notes |
|---|---|---|---|
| jobName | varchar(50) | unique with runDate | |
| runDate | date | required | Asia/Manila date |
| status | JobRunStatus | required | |
| attempts | integer | default 0 | |
| lastError | text | optional | No personal data |
| startedAt | timestamptz | required | |
| finishedAt | timestamptz | optional | |

- Indexes: `(jobName, runDate)` (unique).

## 4. Enums
| Enum | Values | Used by |
|---|---|---|
| UserRole | ADMIN, FLEET_OFFICER, MAINTENANCE_OFFICER, VIEWER, DRIVER | User |
| LookupType | DEPARTMENT, SITE_AREA, CONTAINER, VEHICLE_COMPANY, PARTNER, VEHICLE_CATEGORY, FUEL_STATION | LookupValue |
| LicenseType | PROFESSIONAL, NON_PROFESSIONAL | Driver |
| VehicleOwnership | COMPANY, PERSONAL | Vehicle |
| DerivedVehicleStatus | AVAILABLE, ASSIGNED, UNDER_REPAIR, UNDER_MAINTENANCE | Vehicle |
| ManualVehicleStatus | OUT_OF_SERVICE, FOR_DISPOSAL, DISPOSED | Vehicle |
| ComplianceType | REGISTRATION, INSURANCE, TOP_LOAD | CompliancePeriod |
| PeriodStatus | ACTIVE, VOIDED | CompliancePeriod |
| FuelConsumerType | VEHICLE, CONTAINER | FuelEntry |
| ServiceType | REPAIR, MAINTENANCE | JobOrder |
| JobOrderStatus | DRAFT, FOR_APPROVAL, APPROVED, IN_PROGRESS, ON_HOLD, COMPLETED, CANCELLED | JobOrder, JobOrderEvent |
| JobOrderAction | CREATE, SUBMIT, RETURN, APPROVE, START, HOLD, RESUME, COMPLETE, CANCEL, REOPEN_FOR_CHANGE | JobOrderEvent |
| CounterType | JOB_ORDER | DocumentCounter |
| ChecklistStatus | OPEN, COMPLETED | Checklist |
| InspectionResult | GOOD, BAD, FOR_REPAIR | Checklist, ChecklistTool |
| PartUnit | PIECES, SET, LITER | SparePart |
| PartSource | IN_HOUSE, PURCHASED | SparePart |
| PartCondition | NEW, REFURBISHED, USED, DAMAGED | SparePart |
| StockMovementType | RECEIVED, ISSUED, RETURNED, ADJUSTED | StockMovement |
| FileCategory | LICENSE_IMAGE, COMPLIANCE_DOCUMENT, JOB_ORDER_RECEIPT, ODOMETER_PHOTO, CAR_WASH_PHOTO | File |
| JobRunStatus | RUNNING, SENT, NOTHING_TO_SEND, FAILED, DONE | JobRun |

Compliance status (MISSING, UPCOMING, ACTIVE, EXPIRING_SOON, EXPIRED) and the effective vehicle status are computed values, not stored enums (BR-07, BR-08).

## 5. Data rules
- **Uniqueness:**
  - `users.username` (lowercase), `vehicles.plateKey`, `drivers.licenseKey`, `vendors.nameKey`, `(lookup_values.type, nameKey)`, `job_orders.number`, `spare_parts.code`, `vendors.code`.
  - One current assignment per driver and per vehicle, one OPEN checklist per vehicle, and no overlapping ACTIVE compliance periods per vehicle and type. These come from partial unique indexes and an exclusion constraint.
  - The service turns violations into friendly 409 or 422 errors.
- **Constraints Prisma can't express:** added as raw SQL in the same migration as their tables, and listed in a comment in `schema.prisma`:
  - Partial unique indexes on `assignments` and `checklists`.
  - The exclusion constraint on `compliance_periods` (needs the `btree_gist` extension).
  - CHECK constraints for ownership fields, fuel consumer, user role versus driver link and approval flag, stock sign rules, checklist completion, and non-negative amounts.
  - Sequence-based defaults for `spare_parts.code` and `vendors.code`.
  - The INSERT/SELECT-only grant on `audit_logs`.
- **Soft delete and history:**
  - No table uses `deletedAt`. Records are deactivated (`isActive`), voided (`compliance_periods.status`), cancelled (job orders), or corrected by a new row (stock adjustments).
  - All relations to history are `Restrict`, so a referenced row can't be deleted.
  - `Cascade` is used only for children owned by their parent: sessions, job order materials, receipts, and events, and checklist tools.
- **Money and currency:**
  - Single currency, PHP, so there's no currency column. The API adds `"currency": "PHP"` to money objects.
  - Money is `Decimal(18,2)`, liters `Decimal(10,3)`, stock quantities `Decimal(12,2)`, odometer `Decimal(10,1)`.
  - Totals are computed with `Prisma.Decimal` in the service.
- **Dates:**
  - Business dates (purchase, period start and end, wash, requested, started, completed, birthdate, license dates) are `date`.
  - Events (startedAt, completedAt, audit) are `timestamptz` in UTC.
  - "Today" for compliance and numbering is the Asia/Manila date.
- **Tenant isolation:** single tenant. No `tenantId`.
- **Retention:**
  - Records are kept for at least 5 years and never purged automatically (NFR-08).
  - Anonymizing a driver replaces names, birthdate, contact number, and license number with placeholders ("Anonymized", 1900-01-01, +639000000000, "ANONYMIZED"), clears the image file ids on every license entry, voided ones included (those files and any replaced license images are deleted), and sets `anonymizedAt`. It's audited, and the `licenseKey` becomes `ANON-{id}` to keep uniqueness.
  - Sessions are purged 7 days after expiry. Job runs are kept for one year.

## 6. Prisma schema draft
Models and enums only. Generator and datasource settings come from the scaffolded project.

```prisma
// Raw SQL in migrations (Prisma can't declare these):
// - CREATE EXTENSION btree_gist; exclusion constraint on compliance_periods (vehicle_id, type, daterange) WHERE status = 'ACTIVE'
// - partial unique: assignments(driver_id) WHERE ended_at IS NULL; assignments(vehicle_id) WHERE ended_at IS NULL
// - partial unique: checklists(vehicle_id) WHERE status = 'OPEN'
// - CHECK constraints listed in docs/data-model.md §3 and §5
// - sequences spare_part_code_seq, vendor_code_seq used by the code defaults
// - audit_logs: REVOKE UPDATE, DELETE from the app role

// ───────── Enums ─────────
enum UserRole {
  ADMIN
  FLEET_OFFICER
  MAINTENANCE_OFFICER
  VIEWER
  DRIVER

  @@map("user_role")
}

enum LookupType {
  DEPARTMENT
  SITE_AREA
  CONTAINER
  VEHICLE_COMPANY
  PARTNER
  VEHICLE_CATEGORY
  FUEL_STATION

  @@map("lookup_type")
}

enum LicenseType {
  PROFESSIONAL
  NON_PROFESSIONAL

  @@map("license_type")
}

enum VehicleOwnership {
  COMPANY
  PERSONAL

  @@map("vehicle_ownership")
}

enum DerivedVehicleStatus {
  AVAILABLE
  ASSIGNED
  UNDER_REPAIR
  UNDER_MAINTENANCE

  @@map("derived_vehicle_status")
}

enum ManualVehicleStatus {
  OUT_OF_SERVICE
  FOR_DISPOSAL
  DISPOSED

  @@map("manual_vehicle_status")
}

enum ComplianceType {
  REGISTRATION
  INSURANCE
  TOP_LOAD

  @@map("compliance_type")
}

enum PeriodStatus {
  ACTIVE
  VOIDED

  @@map("period_status")
}

enum FuelConsumerType {
  VEHICLE
  CONTAINER

  @@map("fuel_consumer_type")
}

enum ServiceType {
  REPAIR
  MAINTENANCE

  @@map("service_type")
}

enum JobOrderStatus {
  DRAFT
  FOR_APPROVAL
  APPROVED
  IN_PROGRESS
  ON_HOLD
  COMPLETED
  CANCELLED

  @@map("job_order_status")
}

enum JobOrderAction {
  CREATE
  SUBMIT
  RETURN
  APPROVE
  START
  HOLD
  RESUME
  COMPLETE
  CANCEL
  REOPEN_FOR_CHANGE

  @@map("job_order_action")
}

enum CounterType {
  JOB_ORDER

  @@map("counter_type")
}

enum ChecklistStatus {
  OPEN
  COMPLETED

  @@map("checklist_status")
}

enum InspectionResult {
  GOOD
  BAD
  FOR_REPAIR

  @@map("inspection_result")
}

enum PartUnit {
  PIECES
  SET
  LITER

  @@map("part_unit")
}

enum PartSource {
  IN_HOUSE
  PURCHASED

  @@map("part_source")
}

enum PartCondition {
  NEW
  REFURBISHED
  USED
  DAMAGED

  @@map("part_condition")
}

enum StockMovementType {
  RECEIVED
  ISSUED
  RETURNED
  ADJUSTED

  @@map("stock_movement_type")
}

enum FileCategory {
  LICENSE_IMAGE
  COMPLIANCE_DOCUMENT
  JOB_ORDER_RECEIPT
  ODOMETER_PHOTO
  CAR_WASH_PHOTO

  @@map("file_category")
}

enum JobRunStatus {
  RUNNING
  SENT
  NOTHING_TO_SEND
  FAILED
  DONE

  @@map("job_run_status")
}

// ───────── Identity and access ─────────
model User {
  id                  String    @id @default(uuid()) @db.Uuid
  username            String    @unique @db.VarChar(50)
  passwordHash        String    @map("password_hash")
  firstName           String    @map("first_name") @db.VarChar(100)
  middleName          String?   @map("middle_name") @db.VarChar(100)
  lastName            String    @map("last_name") @db.VarChar(100)
  jobTitle            String?   @map("job_title") @db.VarChar(100)
  departmentId        String?   @map("department_id") @db.Uuid
  role                UserRole
  isActive            Boolean   @default(true) @map("is_active")
  canApproveJobOrders Boolean   @default(false) @map("can_approve_job_orders")
  mustChangePassword  Boolean   @default(false) @map("must_change_password")
  driverId            String?   @unique @map("driver_id") @db.Uuid
  lastLoginAt         DateTime? @map("last_login_at") @db.Timestamptz(3)
  createdAt           DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt           DateTime  @updatedAt @map("updated_at") @db.Timestamptz(3)

  department LookupValue? @relation("UserDepartment", fields: [departmentId], references: [id], onDelete: Restrict)
  driver     Driver?      @relation(fields: [driverId], references: [id], onDelete: Restrict)

  sessions            Session[]
  auditLogs           AuditLog[]
  uploadedFiles       File[]
  periodsVoided       CompliancePeriod[] @relation("PeriodVoidedBy")
  licensesAdded       DriverLicense[]    @relation("LicenseCreatedBy")
  licensesVoided      DriverLicense[]    @relation("LicenseVoidedBy")
  assignmentsStarted  Assignment[]       @relation("AssignmentStartedBy")
  assignmentsEnded    Assignment[]       @relation("AssignmentEndedBy")
  jobOrdersCreated    JobOrder[]         @relation("JobOrderCreatedBy")
  jobOrdersSubmitted  JobOrder[]         @relation("JobOrderSubmittedBy")
  jobOrdersApproved   JobOrder[]         @relation("JobOrderApprovedBy")
  jobOrdersCompleted  JobOrder[]         @relation("JobOrderCompletedBy")
  jobOrderEvents      JobOrderEvent[]
  jobOrderReceipts    JobOrderReceipt[]
  checklistsCreated   Checklist[]
  carWashesCreated    CarWash[]
  stockMovements      StockMovement[]

  @@index([departmentId])
  @@index([role, isActive])
  @@map("users")
}

model Session {
  id            String    @id @default(uuid()) @db.Uuid
  userId        String    @map("user_id") @db.Uuid
  tokenHash     String    @unique @map("token_hash") @db.Char(64)
  csrfToken     String    @map("csrf_token") @db.VarChar(64)
  expiresAt     DateTime  @map("expires_at") @db.Timestamptz(3)
  idleExpiresAt DateTime? @map("idle_expires_at") @db.Timestamptz(3)
  lastSeenAt    DateTime  @map("last_seen_at") @db.Timestamptz(3)
  revokedAt     DateTime? @map("revoked_at") @db.Timestamptz(3)
  createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt     DateTime  @updatedAt @map("updated_at") @db.Timestamptz(3)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([expiresAt])
  @@map("sessions")
}

// ───────── Master data ─────────
model LookupValue {
  id        String     @id @default(uuid()) @db.Uuid
  type      LookupType
  name      String     @db.VarChar(100)
  nameKey   String     @map("name_key") @db.VarChar(100)
  isActive  Boolean    @default(true) @map("is_active")
  sortOrder Int        @default(0) @map("sort_order")
  createdAt DateTime   @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt DateTime   @updatedAt @map("updated_at") @db.Timestamptz(3)

  usersInDepartment     User[]       @relation("UserDepartment")
  vehiclesAsCompany     Vehicle[]    @relation("VehicleCompany")
  vehiclesAsCategory    Vehicle[]    @relation("VehicleCategory")
  vehiclesAsPartner     Vehicle[]    @relation("VehiclePartner")
  vehiclesAsOwnerDept   Vehicle[]    @relation("VehicleOwnerDepartment")
  driversAsPartner      Driver[]     @relation("DriverPartner")
  fuelAsContainer       FuelEntry[]  @relation("FuelContainer")
  fuelAsStation         FuelEntry[]  @relation("FuelStation")
  fuelAsDepartment      FuelEntry[]  @relation("FuelDepartment")
  fuelAsSiteArea        FuelEntry[]  @relation("FuelSiteArea")
  checklistsAsOrigin    Checklist[]  @relation("ChecklistOrigin")
  checklistsAsDest      Checklist[]  @relation("ChecklistDestination")

  @@unique([type, nameKey])
  @@index([type, isActive, sortOrder])
  @@map("lookup_values")
}

model SystemSettings {
  id                 String   @id @default(uuid()) @db.Uuid
  singleton          Boolean  @unique @default(true)
  reminderWindowDays Int      @default(30) @map("reminder_window_days")
  reminderSendTime   String   @default("07:00") @map("reminder_send_time") @db.VarChar(5)
  createdAt          DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt          DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  @@map("system_settings")
}

model Mechanic {
  id            String   @id @default(uuid()) @db.Uuid
  firstName     String   @map("first_name") @db.VarChar(100)
  middleName    String?  @map("middle_name") @db.VarChar(100)
  lastName      String   @map("last_name") @db.VarChar(100)
  contactNumber String?  @map("contact_number") @db.VarChar(16)
  address       String?  @db.VarChar(255)
  isActive      Boolean  @default(true) @map("is_active")
  createdAt     DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt     DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  jobOrders JobOrder[]

  @@index([isActive, lastName])
  @@map("mechanics")
}

model Vendor {
  id            String   @id @default(uuid()) @db.Uuid
  code          String   @unique @default(dbgenerated("'V-' || lpad(nextval('vendor_code_seq')::text, 4, '0')")) @db.VarChar(10)
  name          String   @db.VarChar(150)
  nameKey       String   @unique @map("name_key") @db.VarChar(150)
  contactNumber String?  @map("contact_number") @db.VarChar(16)
  address       String?  @db.VarChar(255)
  isActive      Boolean  @default(true) @map("is_active")
  createdAt     DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt     DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  spareParts     SparePart[]
  stockMovements StockMovement[]

  @@map("vendors")
}

// ───────── Fleet ─────────
model Driver {
  id                 String      @id @default(uuid()) @db.Uuid
  firstName          String      @map("first_name") @db.VarChar(100)
  middleName         String?     @map("middle_name") @db.VarChar(100)
  lastName           String      @map("last_name") @db.VarChar(100)
  birthdate          DateTime    @db.Date
  contactNumber      String      @map("contact_number") @db.VarChar(16)
  partnerId          String?     @map("partner_id") @db.Uuid
  licenseNumber      String      @map("license_number") @db.VarChar(30)
  licenseKey         String      @unique @map("license_key") @db.VarChar(50)
  licenseType        LicenseType @map("license_type")
  licenseIssuedOn    DateTime?   @map("license_issued_on") @db.Date
  licenseExpiresOn   DateTime    @map("license_expires_on") @db.Date
  isActive           Boolean     @default(true) @map("is_active")
  anonymizedAt       DateTime?   @map("anonymized_at") @db.Timestamptz(3)
  createdAt          DateTime    @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt          DateTime    @updatedAt @map("updated_at") @db.Timestamptz(3)

  partner LookupValue? @relation("DriverPartner", fields: [partnerId], references: [id], onDelete: Restrict)

  user        User?
  licenses    DriverLicense[]
  assignments Assignment[]
  fuelEntries FuelEntry[]
  jobOrders   JobOrder[]
  checklists  Checklist[]
  carWashes   CarWash[]

  @@index([partnerId])
  @@index([isActive, licenseExpiresOn])
  @@index([lastName, firstName])
  @@map("drivers")
}

model DriverLicense {
  id          String    @id @default(uuid()) @db.Uuid
  driverId    String    @map("driver_id") @db.Uuid
  expiresOn   DateTime  @map("expires_on") @db.Date
  frontFileId String?   @unique @map("front_file_id") @db.Uuid
  backFileId  String?   @unique @map("back_file_id") @db.Uuid
  createdById String?   @map("created_by_id") @db.Uuid
  voidReason  String?   @map("void_reason") @db.VarChar(500)
  voidedAt    DateTime? @map("voided_at") @db.Timestamptz(3)
  voidedById  String?   @map("voided_by_id") @db.Uuid
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime  @updatedAt @map("updated_at") @db.Timestamptz(3)

  driver    Driver @relation(fields: [driverId], references: [id], onDelete: Restrict)
  front     File?  @relation("DriverLicenseFront", fields: [frontFileId], references: [id], onDelete: Restrict)
  back      File?  @relation("DriverLicenseBack", fields: [backFileId], references: [id], onDelete: Restrict)
  createdBy User?  @relation("LicenseCreatedBy", fields: [createdById], references: [id], onDelete: Restrict)
  voidedBy  User?  @relation("LicenseVoidedBy", fields: [voidedById], references: [id], onDelete: Restrict)

  @@index([driverId, voidedAt, expiresOn])
  @@index([createdById])
  @@index([voidedById])
  @@map("driver_licenses")
}

model Vehicle {
  id                 String                @id @default(uuid()) @db.Uuid
  ownership          VehicleOwnership
  plateNumber        String                @map("plate_number") @db.VarChar(20)
  plateKey           String                @unique @map("plate_key") @db.VarChar(20)
  brand              String                @db.VarChar(60)
  model              String                @db.VarChar(60)
  companyId          String?               @map("company_id") @db.Uuid
  categoryId         String?               @map("category_id") @db.Uuid
  partnerId          String?               @map("partner_id") @db.Uuid
  mvNumber           String?               @map("mv_number") @db.VarChar(30)
  orNumber           String?               @map("or_number") @db.VarChar(30)
  hasTopLoad         Boolean               @default(false) @map("has_top_load")
  ownerFirstName     String?               @map("owner_first_name") @db.VarChar(100)
  ownerMiddleName    String?               @map("owner_middle_name") @db.VarChar(100)
  ownerLastName      String?               @map("owner_last_name") @db.VarChar(100)
  ownerDepartmentId  String?               @map("owner_department_id") @db.Uuid
  derivedStatus      DerivedVehicleStatus  @default(AVAILABLE) @map("derived_status")
  manualStatus       ManualVehicleStatus?  @map("manual_status")
  manualStatusReason String?               @map("manual_status_reason") @db.VarChar(500)
  manualStatusSetAt  DateTime?             @map("manual_status_set_at") @db.Timestamptz(3)
  createdAt          DateTime              @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt          DateTime              @updatedAt @map("updated_at") @db.Timestamptz(3)

  company         LookupValue? @relation("VehicleCompany", fields: [companyId], references: [id], onDelete: Restrict)
  category        LookupValue? @relation("VehicleCategory", fields: [categoryId], references: [id], onDelete: Restrict)
  partner         LookupValue? @relation("VehiclePartner", fields: [partnerId], references: [id], onDelete: Restrict)
  ownerDepartment LookupValue? @relation("VehicleOwnerDepartment", fields: [ownerDepartmentId], references: [id], onDelete: Restrict)

  compliancePeriods CompliancePeriod[]
  assignments       Assignment[]
  fuelEntries       FuelEntry[]
  jobOrders         JobOrder[]
  checklists        Checklist[]
  carWashes         CarWash[]
  stockMovements    StockMovement[]

  @@index([ownership, manualStatus, derivedStatus])
  @@index([companyId])
  @@index([categoryId])
  @@index([partnerId])
  @@index([ownerDepartmentId])
  @@index([brand, model])
  @@map("vehicles")
}

model CompliancePeriod {
  id              String         @id @default(uuid()) @db.Uuid
  vehicleId       String         @map("vehicle_id") @db.Uuid
  type            ComplianceType
  referenceNumber String         @map("reference_number") @db.VarChar(50)
  startDate       DateTime       @map("start_date") @db.Date
  endDate         DateTime       @map("end_date") @db.Date
  documentFileId  String         @map("document_file_id") @db.Uuid
  crDocumentFileId String?       @map("cr_document_file_id") @db.Uuid
  status          PeriodStatus   @default(ACTIVE)
  voidReason      String?        @map("void_reason") @db.VarChar(500)
  voidedAt        DateTime?      @map("voided_at") @db.Timestamptz(3)
  voidedById      String?        @map("voided_by_id") @db.Uuid
  createdAt       DateTime       @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt       DateTime       @updatedAt @map("updated_at") @db.Timestamptz(3)

  vehicle  Vehicle @relation(fields: [vehicleId], references: [id], onDelete: Restrict)
  document File    @relation("PeriodDocument", fields: [documentFileId], references: [id], onDelete: Restrict)
  crDocument File? @relation("PeriodCrDocument", fields: [crDocumentFileId], references: [id], onDelete: Restrict)
  voidedBy User?   @relation("PeriodVoidedBy", fields: [voidedById], references: [id], onDelete: Restrict)

  @@index([vehicleId, type, status, endDate])
  @@index([type, status, endDate])
  @@index([documentFileId])
  @@index([crDocumentFileId])
  @@index([voidedById])
  @@map("compliance_periods")
}

model Assignment {
  id          String    @id @default(uuid()) @db.Uuid
  driverId    String    @map("driver_id") @db.Uuid
  vehicleId   String    @map("vehicle_id") @db.Uuid
  startedAt   DateTime  @map("started_at") @db.Timestamptz(3)
  startedById String    @map("started_by_id") @db.Uuid
  endedAt     DateTime? @map("ended_at") @db.Timestamptz(3)
  endedById   String?   @map("ended_by_id") @db.Uuid
  endReason   String?   @map("end_reason") @db.VarChar(537)
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime  @updatedAt @map("updated_at") @db.Timestamptz(3)

  driver    Driver  @relation(fields: [driverId], references: [id], onDelete: Restrict)
  vehicle   Vehicle @relation(fields: [vehicleId], references: [id], onDelete: Restrict)
  startedBy User    @relation("AssignmentStartedBy", fields: [startedById], references: [id], onDelete: Restrict)
  endedBy   User?   @relation("AssignmentEndedBy", fields: [endedById], references: [id], onDelete: Restrict)

  @@index([driverId, startedAt])
  @@index([vehicleId, startedAt])
  @@index([startedById])
  @@index([endedById])
  @@map("assignments")
}

model FuelEntry {
  id            String           @id @default(uuid()) @db.Uuid
  purchaseDate  DateTime         @map("purchase_date") @db.Date
  consumerType  FuelConsumerType @map("consumer_type")
  vehicleId     String?          @map("vehicle_id") @db.Uuid
  containerId   String?          @map("container_id") @db.Uuid
  odometer      Decimal?         @db.Decimal(10, 1)
  poNumber      String           @map("po_number") @db.VarChar(50)
  poAmount      Decimal          @map("po_amount") @db.Decimal(18, 2)
  actualAmount  Decimal          @map("actual_amount") @db.Decimal(18, 2)
  liters        Decimal          @db.Decimal(10, 3)
  salesInvoice  String?          @map("sales_invoice") @db.VarChar(50)
  fuelStationId String           @map("fuel_station_id") @db.Uuid
  departmentId  String           @map("department_id") @db.Uuid
  siteAreaId    String           @map("site_area_id") @db.Uuid
  driverId      String?          @map("driver_id") @db.Uuid
  note          String?
  createdAt     DateTime         @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt     DateTime         @updatedAt @map("updated_at") @db.Timestamptz(3)

  vehicle     Vehicle?     @relation(fields: [vehicleId], references: [id], onDelete: Restrict)
  container   LookupValue? @relation("FuelContainer", fields: [containerId], references: [id], onDelete: Restrict)
  fuelStation LookupValue  @relation("FuelStation", fields: [fuelStationId], references: [id], onDelete: Restrict)
  department  LookupValue  @relation("FuelDepartment", fields: [departmentId], references: [id], onDelete: Restrict)
  siteArea    LookupValue  @relation("FuelSiteArea", fields: [siteAreaId], references: [id], onDelete: Restrict)
  driver      Driver?      @relation(fields: [driverId], references: [id], onDelete: Restrict)

  @@index([purchaseDate])
  @@index([vehicleId, purchaseDate, createdAt])
  @@index([containerId, purchaseDate])
  @@index([fuelStationId])
  @@index([departmentId])
  @@index([siteAreaId])
  @@index([driverId])
  @@index([poNumber])
  @@index([salesInvoice])
  @@map("fuel_entries")
}

// ───────── Job orders ─────────
model JobOrder {
  id                String         @id @default(uuid()) @db.Uuid
  number            String         @unique @db.VarChar(20)
  numberYear        Int            @map("number_year")
  numberSeq         Int            @map("number_seq")
  serviceType       ServiceType    @map("service_type")
  status            JobOrderStatus @default(DRAFT)
  vehicleId         String         @map("vehicle_id") @db.Uuid
  driverId          String?        @map("driver_id") @db.Uuid
  mechanicId        String?        @map("mechanic_id") @db.Uuid
  sourceChecklistId String?        @map("source_checklist_id") @db.Uuid
  dateRequested     DateTime       @map("date_requested") @db.Date
  dateStarted       DateTime?      @map("date_started") @db.Date
  dateCompleted     DateTime?      @map("date_completed") @db.Date
  odometer          Decimal?       @db.Decimal(10, 1)
  complaint         String
  diagnosis         String?
  workDescription   String?        @map("work_description")
  materialsCost     Decimal        @default(0) @map("materials_cost") @db.Decimal(18, 2)
  otherCost         Decimal        @default(0) @map("other_cost") @db.Decimal(18, 2)
  totalCost         Decimal        @default(0) @map("total_cost") @db.Decimal(18, 2)
  remarks           String?
  returnNote        String?        @map("return_note")
  holdReason        String?        @map("hold_reason") @db.VarChar(500)
  cancelReason      String?        @map("cancel_reason") @db.VarChar(500)
  submittedById     String?        @map("submitted_by_id") @db.Uuid
  submittedAt       DateTime?      @map("submitted_at") @db.Timestamptz(3)
  approvalEditorIds String[]       @default([]) @map("approval_editor_ids") @db.Uuid
  approvedById      String?        @map("approved_by_id") @db.Uuid
  approvedAt        DateTime?      @map("approved_at") @db.Timestamptz(3)
  completedById     String?        @map("completed_by_id") @db.Uuid
  completedAt       DateTime?      @map("completed_at") @db.Timestamptz(3)
  createdById       String         @map("created_by_id") @db.Uuid
  createdAt         DateTime       @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime       @updatedAt @map("updated_at") @db.Timestamptz(3)

  vehicle         Vehicle    @relation(fields: [vehicleId], references: [id], onDelete: Restrict)
  driver          Driver?    @relation(fields: [driverId], references: [id], onDelete: Restrict)
  mechanic        Mechanic?  @relation(fields: [mechanicId], references: [id], onDelete: Restrict)
  sourceChecklist Checklist? @relation(fields: [sourceChecklistId], references: [id], onDelete: Restrict)
  submittedBy     User?      @relation("JobOrderSubmittedBy", fields: [submittedById], references: [id], onDelete: Restrict)
  approvedBy      User?      @relation("JobOrderApprovedBy", fields: [approvedById], references: [id], onDelete: Restrict)
  completedBy     User?      @relation("JobOrderCompletedBy", fields: [completedById], references: [id], onDelete: Restrict)
  createdBy       User       @relation("JobOrderCreatedBy", fields: [createdById], references: [id], onDelete: Restrict)

  materials      JobOrderMaterial[]
  receipts       JobOrderReceipt[]
  events         JobOrderEvent[]
  stockMovements StockMovement[]

  @@unique([numberYear, numberSeq])
  @@index([status, dateRequested])
  @@index([vehicleId, status])
  @@index([vehicleId, dateRequested])
  @@index([serviceType])
  @@index([driverId])
  @@index([mechanicId])
  @@index([sourceChecklistId])
  @@index([submittedById])
  @@index([approvedById])
  @@index([completedById])
  @@index([createdById])
  @@map("job_orders")
}

model JobOrderMaterial {
  id          String   @id @default(uuid()) @db.Uuid
  jobOrderId  String   @map("job_order_id") @db.Uuid
  lineNo      Int      @map("line_no")
  description String   @db.VarChar(200)
  quantity    Decimal  @db.Decimal(12, 2)
  unit        String   @db.VarChar(20)
  unitPrice   Decimal  @map("unit_price") @db.Decimal(18, 2)
  lineTotal   Decimal  @map("line_total") @db.Decimal(18, 2)
  sparePartId String?  @map("spare_part_id") @db.Uuid
  remarks     String?  @db.VarChar(500)
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  jobOrder  JobOrder   @relation(fields: [jobOrderId], references: [id], onDelete: Cascade)
  sparePart SparePart? @relation(fields: [sparePartId], references: [id], onDelete: Restrict)

  @@unique([jobOrderId, lineNo])
  @@index([sparePartId])
  @@map("job_order_materials")
}

model JobOrderReceipt {
  id           String   @id @default(uuid()) @db.Uuid
  jobOrderId   String   @map("job_order_id") @db.Uuid
  fileId       String   @unique @map("file_id") @db.Uuid
  uploadedById String   @map("uploaded_by_id") @db.Uuid
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  jobOrder   JobOrder @relation(fields: [jobOrderId], references: [id], onDelete: Cascade)
  file       File     @relation("ReceiptFile", fields: [fileId], references: [id], onDelete: Restrict)
  uploadedBy User     @relation(fields: [uploadedById], references: [id], onDelete: Restrict)

  @@index([jobOrderId])
  @@index([uploadedById])
  @@map("job_order_receipts")
}

model JobOrderEvent {
  id         String          @id @default(uuid()) @db.Uuid
  jobOrderId String          @map("job_order_id") @db.Uuid
  action     JobOrderAction
  fromStatus JobOrderStatus? @map("from_status")
  toStatus   JobOrderStatus  @map("to_status")
  note       String?
  actorId    String          @map("actor_id") @db.Uuid
  createdAt  DateTime        @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  jobOrder JobOrder @relation(fields: [jobOrderId], references: [id], onDelete: Cascade)
  actor    User     @relation(fields: [actorId], references: [id], onDelete: Restrict)

  @@index([jobOrderId, createdAt])
  @@index([actorId])
  @@map("job_order_events")
}

model DocumentCounter {
  id        String      @id @default(uuid()) @db.Uuid
  type      CounterType
  year      Int
  lastValue Int         @default(0) @map("last_value")
  createdAt DateTime    @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt DateTime    @updatedAt @map("updated_at") @db.Timestamptz(3)

  @@unique([type, year])
  @@map("document_counters")
}

// ───────── Trips and washes ─────────
model Checklist {
  id                 String           @id @default(uuid()) @db.Uuid
  vehicleId          String           @map("vehicle_id") @db.Uuid
  driverId           String           @map("driver_id") @db.Uuid
  startedAt          DateTime         @map("started_at") @db.Timestamptz(3)
  originSiteId       String           @map("origin_site_id") @db.Uuid
  destinationSiteId  String           @map("destination_site_id") @db.Uuid
  status             ChecklistStatus  @default(OPEN)
  odometerIn         Decimal          @map("odometer_in") @db.Decimal(10, 1)
  odometerInPhotoId  String           @unique @map("odometer_in_photo_id") @db.Uuid
  odometerOut        Decimal?         @map("odometer_out") @db.Decimal(10, 1)
  odometerOutPhotoId String?          @unique @map("odometer_out_photo_id") @db.Uuid
  distance           Decimal?         @db.Decimal(10, 1)
  completedAt        DateTime?        @map("completed_at") @db.Timestamptz(3)
  brakes             InspectionResult
  lights             InspectionResult
  oil                InspectionResult
  water              InspectionResult
  battery            InspectionResult
  air                InspectionResult
  gas                InspectionResult
  engine             InspectionResult
  tires              InspectionResult
  tools              InspectionResult
  self               InspectionResult
  hasIssues          Boolean          @default(false) @map("has_issues")
  remarks            String
  comments           String?
  createdById        String           @map("created_by_id") @db.Uuid
  createdAt          DateTime         @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt          DateTime         @updatedAt @map("updated_at") @db.Timestamptz(3)

  vehicle         Vehicle     @relation(fields: [vehicleId], references: [id], onDelete: Restrict)
  driver          Driver      @relation(fields: [driverId], references: [id], onDelete: Restrict)
  originSite      LookupValue @relation("ChecklistOrigin", fields: [originSiteId], references: [id], onDelete: Restrict)
  destinationSite LookupValue @relation("ChecklistDestination", fields: [destinationSiteId], references: [id], onDelete: Restrict)
  odometerInPhoto  File       @relation("ChecklistOdometerIn", fields: [odometerInPhotoId], references: [id], onDelete: Restrict)
  odometerOutPhoto File?      @relation("ChecklistOdometerOut", fields: [odometerOutPhotoId], references: [id], onDelete: Restrict)
  createdBy       User        @relation(fields: [createdById], references: [id], onDelete: Restrict)

  toolLines ChecklistTool[]
  jobOrders JobOrder[]

  @@index([vehicleId, startedAt])
  @@index([driverId, startedAt])
  @@index([startedAt, id])
  @@index([startedAt(sort: Desc), id], map: "checklists_report_order_idx")
  @@index([status, startedAt])
  @@index([hasIssues, startedAt])
  @@index([originSiteId])
  @@index([destinationSiteId])
  @@index([createdById])
  @@map("checklists")
}

model ChecklistTool {
  id          String           @id @default(uuid()) @db.Uuid
  checklistId String           @map("checklist_id") @db.Uuid
  lineNo      Int              @map("line_no")
  name        String           @db.VarChar(100)
  quantity    Int
  condition   InspectionResult
  notes       String?          @db.VarChar(500)
  createdAt   DateTime         @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime         @updatedAt @map("updated_at") @db.Timestamptz(3)

  checklist Checklist @relation(fields: [checklistId], references: [id], onDelete: Cascade)

  @@unique([checklistId, lineNo])
  @@map("checklist_tools")
}

model CarWash {
  id          String   @id @default(uuid()) @db.Uuid
  vehicleId   String   @map("vehicle_id") @db.Uuid
  driverId    String   @map("driver_id") @db.Uuid
  washDate    DateTime @map("wash_date") @db.Date
  location    String   @db.VarChar(100)
  notes       String?  @db.VarChar(2000)
  photoFileId String   @unique @map("photo_file_id") @db.Uuid
  createdById String   @map("created_by_id") @db.Uuid
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  vehicle   Vehicle @relation(fields: [vehicleId], references: [id], onDelete: Restrict)
  driver    Driver  @relation(fields: [driverId], references: [id], onDelete: Restrict)
  photo     File    @relation("CarWashPhoto", fields: [photoFileId], references: [id], onDelete: Restrict)
  createdBy User    @relation(fields: [createdById], references: [id], onDelete: Restrict)

  @@index([vehicleId, washDate])
  @@index([driverId, washDate])
  @@index([washDate])
  @@index([createdById])
  @@map("car_washes")
}

// ───────── Parts and stock ─────────
model SparePart {
  id              String        @id @default(uuid()) @db.Uuid
  code            String        @unique @default(dbgenerated("'SP-' || lpad(nextval('spare_part_code_seq')::text, 5, '0')")) @db.VarChar(10)
  name            String        @db.VarChar(150)
  unit            PartUnit
  source          PartSource
  condition       PartCondition
  minimumStock    Decimal       @default(0) @map("minimum_stock") @db.Decimal(12, 2)
  currentStock    Decimal       @default(0) @map("current_stock") @db.Decimal(12, 2)
  lastUnitPrice   Decimal?      @map("last_unit_price") @db.Decimal(18, 2)
  defaultVendorId String?       @map("default_vendor_id") @db.Uuid
  remarks         String?
  isActive        Boolean       @default(true) @map("is_active")
  createdAt       DateTime      @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt       DateTime      @updatedAt @map("updated_at") @db.Timestamptz(3)

  defaultVendor Vendor? @relation(fields: [defaultVendorId], references: [id], onDelete: Restrict)

  movements         StockMovement[]
  jobOrderMaterials JobOrderMaterial[]

  @@index([name])
  @@index([defaultVendorId])
  @@index([isActive, currentStock])
  @@map("spare_parts")
}

model StockMovement {
  id             String            @id @default(uuid()) @db.Uuid
  sparePartId    String            @map("spare_part_id") @db.Uuid
  type           StockMovementType
  quantityChange Decimal           @map("quantity_change") @db.Decimal(12, 2)
  stockAfter     Decimal           @map("stock_after") @db.Decimal(12, 2)
  movementDate   DateTime          @map("movement_date") @db.Date
  unitPrice      Decimal?          @map("unit_price") @db.Decimal(18, 2)
  vendorId       String?           @map("vendor_id") @db.Uuid
  vehicleId      String?           @map("vehicle_id") @db.Uuid
  jobOrderId     String?           @map("job_order_id") @db.Uuid
  reference      String?           @db.VarChar(100)
  reason         String?           @db.VarChar(500)
  createdById    String            @map("created_by_id") @db.Uuid
  createdAt      DateTime          @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  sparePart SparePart @relation(fields: [sparePartId], references: [id], onDelete: Restrict)
  vendor    Vendor?   @relation(fields: [vendorId], references: [id], onDelete: Restrict)
  vehicle   Vehicle?  @relation(fields: [vehicleId], references: [id], onDelete: Restrict)
  jobOrder  JobOrder? @relation(fields: [jobOrderId], references: [id], onDelete: Restrict)
  createdBy User      @relation(fields: [createdById], references: [id], onDelete: Restrict)

  @@index([sparePartId, createdAt])
  @@index([vehicleId, sparePartId])
  @@index([jobOrderId])
  @@index([vendorId])
  @@index([createdById])
  @@index([movementDate])
  @@map("stock_movements")
}

// ───────── Files, audit, jobs ─────────
model File {
  id           String       @id @default(uuid()) @db.Uuid
  category     FileCategory
  storageKey   String       @unique @map("storage_key") @db.VarChar(200)
  thumbnailKey String?      @map("thumbnail_key") @db.VarChar(200)
  originalName String       @map("original_name") @db.VarChar(255)
  mimeType     String       @map("mime_type") @db.VarChar(100)
  sizeBytes    Int          @map("size_bytes")
  uploadedById String       @map("uploaded_by_id") @db.Uuid
  createdAt    DateTime     @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  uploadedBy User @relation(fields: [uploadedById], references: [id], onDelete: Restrict)

  driverLicenseFront DriverLicense?    @relation("DriverLicenseFront")
  driverLicenseBack  DriverLicense?    @relation("DriverLicenseBack")
  periodDocuments    CompliancePeriod[] @relation("PeriodDocument")
  crCompliancePeriods CompliancePeriod[] @relation("PeriodCrDocument")
  jobOrderReceipt    JobOrderReceipt?  @relation("ReceiptFile")
  checklistOdoIn     Checklist?        @relation("ChecklistOdometerIn")
  checklistOdoOut    Checklist?        @relation("ChecklistOdometerOut")
  carWash            CarWash?          @relation("CarWashPhoto")

  @@index([uploadedById])
  @@index([createdAt])
  @@map("files")
}

model AuditLog {
  id         String   @id @default(uuid()) @db.Uuid
  actorId    String?  @map("actor_id") @db.Uuid
  action     String   @db.VarChar(60)
  entityType String   @map("entity_type") @db.VarChar(40)
  entityId   String?  @map("entity_id") @db.Uuid
  changes    Json?
  metadata   Json?
  requestId  String?  @map("request_id") @db.VarChar(64)
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  actor User? @relation(fields: [actorId], references: [id], onDelete: Restrict)

  @@index([entityType, entityId, createdAt])
  @@index([actorId, createdAt])
  @@index([action, createdAt])
  @@index([createdAt])
  @@map("audit_logs")
}

model IdempotencyKey {
  id           String    @id @default(uuid()) @db.Uuid
  userId       String    @map("user_id") @db.Uuid
  key          String    @db.Uuid
  method       String    @db.VarChar(10)
  path         String    @db.VarChar(200)
  requestHash  String?   @map("request_hash") @db.Char(64)
  statusCode   Int?      @map("status_code")
  responseBody Json?     @map("response_body")
  expiresAt    DateTime  @map("expires_at") @db.Timestamptz(3)
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt    DateTime  @updatedAt @map("updated_at") @db.Timestamptz(3)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, key])
  @@index([expiresAt])
  @@map("idempotency_keys")
}

model JobRun {
  id         String       @id @default(uuid()) @db.Uuid
  jobName    String       @map("job_name") @db.VarChar(50)
  runDate    DateTime     @map("run_date") @db.Date
  status     JobRunStatus
  attempts   Int          @default(0)
  lastError  String?      @map("last_error")
  startedAt  DateTime     @map("started_at") @db.Timestamptz(3)
  finishedAt DateTime?    @map("finished_at") @db.Timestamptz(3)
  createdAt  DateTime     @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt  DateTime     @updatedAt @map("updated_at") @db.Timestamptz(3)

  @@unique([jobName, runDate])
  @@map("job_runs")
}
```

## 7. Seed data
- **Reference data for every environment** (idempotent `upsert`):
  - `system_settings` row 1 (30 days, 07:00).
  - The first Admin user, with username and temporary password from env at first seed and `mustChangePassword = true`.
  - Lookup values:
    - Departments: Executive, Accounting, Network, Sales, Technical, Motorpool, Human Resource, Business Center, Enablement, Marketing, Engineering, Admin, Maintenance.
    - Site areas: the 15 municipalities of Oriental Mindoro (Baco, Bansud, Bongabong, Bulalacao, Calapan, Gloria, Mansalay, Naujan, Pinamalayan, Pola, Puerto Galera, Roxas, San Teodoro, Socorro, Victoria), plus Lalud and Parang.
    - Vehicle categories: Toktok, L300, Lite Ace, Others.
    - Partners: JK2L2, MYFI, ICE, Optimus.
    - Fuel stations: Petron, Others.
  - Vehicle companies and containers start empty; the Admin adds them.
- **Fake data for development only** (behind an environment check, `@faker-js/faker`, never real personal data): one user per role (with a linked Driver), about 30 company vehicles and 5 personal vehicles, 20 drivers with assignments, compliance periods in every status (active, expiring, expired, missing, upcoming), 6 months of fuel entries with rising odometers, job orders in every status with materials, checklists (open, completed, flagged, overdue), car washes, and spare parts with ledger movements. Placeholder files come from a small set of generated images and PDFs.

## 8. Open questions
- [x] One `lookup_values` table for all seven lists. (Confirmed 2026-11-26)
- [x] Seed lists as in §7, with Lalud and Parang as site areas. (Confirmed 2026-11-26)

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-26 | First draft |
| 0.2 | 2026-12-11 | Record vehicle CHECK constraints and the no-delete grant (#20). |
| 0.2 | 2026-12-11 | Document period CHECKs, the no-delete grant, and the overlap constraint that allows adjacent periods (#22). |
| 0.2 | 2026-12-11 | Add optional user email (#24). |
| 0.2 | 2026-12-11 | Widen the license key for anonymized driver identifiers and document the role constraint on driver links (#26). |
| 0.2 | 2026-12-11 | Require assignment end fields together and prevent end dates before start dates (#28). |
| 0.2 | 2026-12-11 | Document fuel entry CHECK constraints and the idempotency key model (#30). |
| 0.2 | 2026-12-11 | Document the stock movement job order reference, initially pending a foreign key (#35). |
| 0.2 | 2026-12-11 | Add the stock movement foreign key to job orders (#37). |
| 0.2 | 2026-12-11 | Document the job order receipt table and align its relation names with Prisma (#39). |
| 0.2 | 2026-12-11 | Require Driver users to link to a driver record through the user CHECK constraint (#42). |
| 0.2 | 2026-12-11 | Add a foreign key from a job order to its source checklist (#46). |
| 0.2 | 2026-12-11 | Add the checklist list-order index on `(startedAt, id)` (#57). |
| 0.2 | 2026-12-11 | Add the checklist export-order index on `(startedAt DESC, id)` (#171). |
| 0.2 | 2026-12-11 | Allow an unknown driver license issue date and keep expiry required. |
| 0.3 | 2026-12-17 | Add `CompliancePeriod.crDocumentFileId` for the registration CR; `documentFileId` is the OR or the policy (#255). |
| 0.4 | 2026-12-23 | Add `TOP_LOAD` to `ComplianceType` and cover top load periods with one document (#292). |
| 0.4 | 2026-12-23 | Add `DriverLicense` (`driver_licenses`), drop the driver license image fields, and document `licenseExpiresOn` as the cached current license (#298). |
| 0.5 | 2026-12-28 | Add `JobOrder.approvalEditorIds` (`job_orders.approval_editor_ids`) for the second self-approval rule (BR-20, #365). |
| 0.5 | 2026-12-28 | Add `IdempotencyKey.requestHash` (`idempotency_keys.request_hash`) to refuse a saved key sent with different data (#380). |
| 0.5 | 2026-12-28 | Note that one open checklist per driver (BR-45) is checked in the service, not by an index (#385). |
