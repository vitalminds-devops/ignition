# API specification: Ignition (Vehicle Management System)

> Status: Approved · Version 0.6 · Updated 2026-12-28 · Contract: [openapi.yaml](openapi.yaml) · Based on PRD v1.1, tech design v0.6, data model v0.2

## 1. Conventions
- Base URL `/api/v1`. JSON with camelCase fields, UUID ids, ISO 8601 UTC timestamps, date-only values as `YYYY-MM-DD` (Asia/Manila calendar dates), money as `{ "amount": "1250.00", "currency": "PHP" }`. Other decimals (liters, odometer, stock quantities) are decimal strings, e.g. `"38.250"`.
- One item: `{ "data": { … } }`. Lists: `{ "data": [ … ], "meta": { "page", "pageSize", "totalItems", "totalPages" } }`. Every list is paginated (`page` from 1, `pageSize` 20 by default and at most 100) and sorted only on the fields listed for it. Two small child lists (job order events and receipts) return `{ "data": [ … ] }` without paging.
- A valid page whose offset exceeds 2,147,483,647 returns HTTP 200 with empty `data`. The response echoes `page` and `pageSize` and includes totals for the requested filters.
- Errors: `{ "error": { "code", "message", "details", "requestId" } }`. `message` is safe to show users.
- **Auth:** server-side session in the `ignition_session` cookie (HttpOnly, Secure, SameSite=Lax), set by `POST /auth/login` ([ADR-0002](../adr/0002-auth-server-sessions.md)). Every POST, PATCH, PUT, and DELETE except sign-in sends `X-CSRF-Token` from `GET /auth/me`. A user with `mustChangePassword` gets 403 `PASSWORD_CHANGE_REQUIRED` on everything except `/auth/me`, `/auth/password`, and `/auth/logout`.
- **Permissions:** CASL ([ADR-0003](../adr/0003-permissions-in-code.md)). Each endpoint lists its action and subject. `GET /auth/me` returns the packed rules for show/hide; records that need per-record decisions (job orders, checklists) include `allowedActions`. A record the caller can't see returns 404.
- **Field-level permissions:** on `Driver`, `birthdate`, `contactNumber`, `licenseFront`, and `licenseBack` are present only for Admin and Fleet Officer, and `licenseNumber` is masked (`••••6789`) for other roles. Reports mask the same fields.
- **Uploads:** two steps. `POST /files` (multipart, with a `category`) returns a file id; the record's JSON request then references that id. Unreferenced uploads are deleted after 24 hours. A record only accepts files of its own category (`FILE_CATEGORY_MISMATCH`).
- **Confirmations:** some rules are warnings, not hard stops. The first request returns 422 `CONFIRMATION_REQUIRED` with `details` like `[{ "field": "odometer", "message": "…", "code": "ODOMETER_JUMP" }]`; the client asks the user and resends the same body with `"confirmWarnings": ["ODOMETER_JUMP"]`. Codes: `ODOMETER_JUMP` (fuel, over 2,000 km since the last fill-up), `FUEL_PRICE_UNUSUAL` (fuel price per liter below ₱30.00 or above ₱150.00), `FUEL_ABOVE_PO` (fuel actual amount more than 10% above the PO amount), `ODOMETER_BELOW_LATEST` (job order odometer below the vehicle's latest), `LICENSE_EXPIRED` (assignment), `TRIP_DISTANCE_HIGH` (checklist trip over 1,000 km, up to 10,000 km), `APPROVAL_WILL_RESET` (editing scope or cost of an approved job order), `JO_NUMBER_JUMP` (an entered JO number more than 100 after the year's last one).
- **Idempotency:** `POST /fuel-entries`, `/job-orders`, `/checklists`, `/checklists/{checklistId}/complete`, `/car-washes`, and `/stock-movements` accept an optional `Idempotency-Key` (UUID). A repeat with the same key within 8 days returns the first response instead of creating a duplicate. Keys are per user. A repeat that arrives while the first is still running gets 409 `IDEMPOTENCY_IN_PROGRESS`; after 2 minutes, a first request that never finished is taken over and the repeat is saved instead; a key reused on another endpoint, or for different data after the first was saved, gets 422 `IDEMPOTENCY_KEY_REUSED` (`confirmWarnings` isn't compared, nor are a Driver's `startedAt`, `washDate`, and `capturedAt`, because the Outbox resends those differently); a failed request doesn't use up its key. Job order transitions are naturally safe: a repeat gets 409 `JOB_ORDER_STATE_CHANGED`.
- **Rate limits:** `POST /auth/login`: 5 attempts per 15 minutes per username and 20 per IP, then 429 `RATE_LIMITED`.
- **Request ids:** send `X-Request-Id` or one is generated; it's echoed on every response and in error bodies.
- **Manual dates:** Fuel purchase dates, car wash dates, driver birthdates, job order start and completion dates, and compliance period dates must use calendar years 0001–9999. Fuel purchases, car washes, stock movements, and job order dates, including the date requested, may be dated through today in Asia/Manila. Job order, stock movement, trip, and car wash dates start at 2000-01-01 (BR-43). Drivers must be at least 18, and a license issue date must follow the birthdate and not be in the future (BR-44). Unchanged stored dates are not checked again. An omitted PATCH field keeps its stored value. When a changed date depends on another field, validation compares it with that field's effective value. Date validation errors identify the field in `details`.
- **Trip dates:** An online trip start must be at or before server time. A corrected start must also be at or before the stored completion and preserve historical odometer comparisons. Online End Trip returns 422 `TRIP_START_IN_FUTURE` when the server clock precedes the stored start and can be retried when it reaches that time.
- **Offline capture:** Start Trip, End Trip, and car wash replay use the original `capturedAt`. The server accepts captures up to seven days old and up to five minutes ahead. For car washes, the saved wash date is the capture's Manila calendar day. A 422 `CAPTURED_AT_OUT_OF_RANGE` includes a `capturedAt` detail with code `FUTURE`, `EXPIRED`, or `BEFORE_START`.
- **Text keys:** A normalized plate, license number, vendor name, or lookup name may contain up to 20, 50, 150, or 100 Unicode code points respectively. A failed bound returns a detail on the submitted field. Supported database-backed text fields reject embedded NUL characters.
- **Workbook precision:** Fuel PO amount, actual amount, and price per liter use numeric cells for values with up to 15 significant digits. Larger values are written as exact text to preserve centavos. Spreadsheet sorting and formulas may handle those cells as text.

## 2. Endpoint summary

| Method | Path | Purpose | Permission | Stories |
|---|---|---|---|---|
| POST | `/auth/login` | Sign in | `public` | US-01 |
| POST | `/auth/logout` | Sign out | `any signed-in user` | US-01 |
| GET | `/auth/me` | Current user, rules, CSRF token, and header counts | `any signed-in user` | US-01, AC-06.4, AC-13.1, AC-19.2 |
| PATCH | `/auth/profile` | Edit own profile | `any signed-in user` | US-02 |
| POST | `/auth/password` | Change own password | `any signed-in user` | US-02, AC-02.3 |
| GET | `/users` | List users | `manage User` | US-03 |
| POST | `/users` | Create a user | `manage User` | US-03 |
| GET | `/users/{userId}` | Get a user | `manage User` | US-03 |
| PATCH | `/users/{userId}` | Edit a user | `manage User` | US-03, AC-03.5 |
| POST | `/users/{userId}/deactivate` | Deactivate a user | `manage User` | AC-03.4 |
| POST | `/users/{userId}/activate` | Reactivate a user | `manage User` | AC-03.4 |
| POST | `/users/{userId}/reset-password` | Set a temporary password | `manage User` | AC-03.6, BR-03 |
| GET | `/settings` | Get system settings | `manage Setting` | BR-09, AC-13.4 |
| PATCH | `/settings` | Update system settings | `manage Setting` | BR-09 |
| GET | `/lookups` | List lookup values | `read Lookup (all roles)` | US-37 |
| POST | `/lookups` | Add a lookup value | `manage Lookup` | US-37 |
| POST | `/lookups/reorder` | Save the order of a full lookup type | `manage Lookup` | US-37 |
| PATCH | `/lookups/{lookupId}` | Rename, reorder, or deactivate a lookup value | `manage Lookup` | US-37 |
| GET | `/vendors` | List vendors | `read Vendor` | US-36 |
| POST | `/vendors` | Create a vendor | `manage Vendor` | US-36 |
| GET | `/vendors/{vendorId}` | Get a vendor | `read Vendor` | US-36 |
| PATCH | `/vendors/{vendorId}` | Edit or deactivate a vendor | `manage Vendor` | US-36, AC-36.3 |
| GET | `/mechanics` | List mechanics | `read Mechanic` | US-36 |
| POST | `/mechanics` | Create a mechanic | `manage Mechanic` | US-36 |
| GET | `/mechanics/{mechanicId}` | Get a mechanic | `read Mechanic` | US-36 |
| PATCH | `/mechanics/{mechanicId}` | Edit or deactivate a mechanic | `manage Mechanic` | US-36, AC-36.3 |
| POST | `/files` | Upload a file | `create File (the category must match a create or update right, e.g. ODOMETER_PHOTO needs create Checklist)` | US-09, US-22, US-25, US-27, US-28, US-31 |
| GET | `/files/{fileId}` | Download a file | `read on the record that references it` | AC-12.2, AC-22.2, AC-25.4, AC-47.4 |
| GET | `/files/{fileId}/thumbnail` | Download a thumbnail | `read on the record that references it` | US-27, US-31 |
| GET | `/vehicles` | List vehicles | `read Vehicle` | US-08 |
| POST | `/vehicles` | Register a vehicle | `create Vehicle` | US-04 |
| GET | `/vehicles/{vehicleId}` | Get a vehicle profile header | `read Vehicle` | US-06, AC-06.4 |
| PATCH | `/vehicles/{vehicleId}` | Edit a vehicle | `update Vehicle` | US-05 |
| PUT | `/vehicles/{vehicleId}/manual-status` | Set a manual status | `update Vehicle` | AC-07.4, AC-07.5, AC-07.6 |
| DELETE | `/vehicles/{vehicleId}/manual-status` | Clear the manual status | `update Vehicle` | AC-07.4 |
| GET | `/vehicles/{vehicleId}/summary` | Fuel and maintenance totals for a range | `read Vehicle (office roles)` | AC-06.2, AC-06.3 |
| GET | `/vehicles/{vehicleId}/history` | Change history | `read History (office roles)` | AC-40.3 |
| GET | `/compliance` | Compliance status per company vehicle | `read CompliancePeriod` | US-12 |
| GET | `/vehicles/{vehicleId}/compliance-periods` | List a vehicle's periods | `read CompliancePeriod` | US-09, US-11 |
| POST | `/vehicles/{vehicleId}/compliance-periods` | Add a period or renewal | `create CompliancePeriod` | US-09, US-10 |
| PATCH | `/compliance-periods/{periodId}` | Correct a period | `update CompliancePeriod` | AC-11.1 |
| POST | `/compliance-periods/{periodId}/void` | Void a period | `void CompliancePeriod` | AC-11.2, BR-10 |
| GET | `/reminders` | Expiring and expired items | `read Reminder (office roles)` | US-13 |
| GET | `/reminders/summary` | Reminder counts | `read Reminder (office roles)` | AC-13.1 |
| GET | `/drivers` | List drivers | `read Driver` | US-25 |
| POST | `/drivers` | Create a driver | `create Driver` | US-25 |
| GET | `/drivers/{driverId}` | Get a driver | `read Driver` | US-25 |
| PATCH | `/drivers/{driverId}` | Edit a driver | `update Driver` | US-25, AC-47.5 |
| POST | `/drivers/{driverId}/deactivate` | Deactivate a driver | `update Driver` | AC-25.5 |
| POST | `/drivers/{driverId}/activate` | Reactivate a driver | `update Driver` | BR-25 |
| POST | `/drivers/{driverId}/anonymize` | Anonymize an inactive driver | `manage Driver (Admin)` | NFR-08 |
| GET | `/drivers/{driverId}/licenses` | List a driver's license entries | `read Driver (licenseFront, licenseBack)` | US-47, AC-47.3 |
| POST | `/drivers/{driverId}/licenses` | Add a renewed license | `update Driver` | US-47, AC-47.1, AC-47.2, BR-41 |
| PATCH | `/driver-licenses/{licenseId}` | Correct a license entry | `update Driver` | AC-47.4, BR-41 |
| POST | `/driver-licenses/{licenseId}/void` | Void a license entry | `update Driver` | AC-47.4, BR-41 |
| GET | `/drivers/{driverId}/history` | Change history | `read Driver (office roles)` | AC-40.3 |
| GET | `/assignments` | Assignment history | `read Assignment` | AC-26.6 |
| POST | `/assignments` | Assign or transfer a driver | `create Assignment` | AC-26.1, AC-26.2, AC-26.4, AC-26.5 |
| POST | `/assignments/{assignmentId}/end` | Release a driver | `update Assignment` | AC-26.3 |
| GET | `/fuel-entries` | List fuel entries with totals | `read FuelEntry` | US-16, AC-06.2 |
| POST | `/fuel-entries` | Record a fuel purchase | `create FuelEntry` | US-14 |
| GET | `/fuel-entries/{fuelEntryId}` | Get a fuel entry | `read FuelEntry` | US-15 |
| PATCH | `/fuel-entries/{fuelEntryId}` | Edit a fuel entry or add its invoice | `update FuelEntry` | US-15 |
| GET | `/job-orders` | List job orders | `read JobOrder` | US-24, AC-19.2, AC-06.3 |
| POST | `/job-orders` | Create a job order (Draft) | `create JobOrder` | US-17, US-18, AC-29.2, AC-17.4, AC-17.6, AC-17.7 |
| GET | `/job-orders/{jobOrderId}` | Get a job order | `read JobOrder` | US-18, US-24 |
| PATCH | `/job-orders/{jobOrderId}` | Edit a job order | `update JobOrder` | US-18, AC-21.5, AC-21.6 |
| POST | `/job-orders/{jobOrderId}/submit` | Submit for approval | `update JobOrder` | US-19 |
| POST | `/job-orders/{jobOrderId}/return` | Return to Draft with a note | `return JobOrder` | AC-20.2 |
| POST | `/job-orders/{jobOrderId}/approve` | Approve | `approve JobOrder` | AC-20.1, AC-20.3, AC-20.4, AC-20.6, AC-20.7 |
| POST | `/job-orders/{jobOrderId}/start` | Start work | `update JobOrder` | AC-21.1 |
| POST | `/job-orders/{jobOrderId}/hold` | Put on hold | `update JobOrder` | AC-21.2 |
| POST | `/job-orders/{jobOrderId}/resume` | Resume work | `update JobOrder` | AC-21.2 |
| POST | `/job-orders/{jobOrderId}/complete` | Complete | `update JobOrder` | AC-21.3, BR-22 |
| POST | `/job-orders/{jobOrderId}/cancel` | Cancel | `update JobOrder` | AC-21.7 |
| POST | `/job-orders/{jobOrderId}/number` | Change JO number | `update JobOrder` | AC-17.5, AC-17.6, BR-19, BR-21 |
| GET | `/job-orders/{jobOrderId}/events` | Lifecycle timeline | `read JobOrder` | BR-23 |
| GET | `/job-orders/{jobOrderId}/history` | Change history | `read JobOrder (office roles)` | AC-40.3 |
| GET | `/job-orders/{jobOrderId}/pdf` | Printable A4 job order, multi-page, with receipts appended | `read JobOrder` | US-23 |
| GET | `/job-orders/{jobOrderId}/receipts` | List receipts | `read JobOrder` | US-22 |
| POST | `/job-orders/{jobOrderId}/receipts` | Attach 1–10 uploaded receipts | `update JobOrder` | AC-22.1 |
| DELETE | `/job-orders/{jobOrderId}/receipts/{receiptId}` | Remove a receipt | `update JobOrder` | AC-22.3 |
| GET | `/checklists/new-context` | Vehicle choices and blockers for a new checklist | `create Checklist` | AC-27.1, AC-27.1a, AC-27.3 |
| GET | `/checklists` | List checklists | `read Checklist` | AC-29.1, AC-30.2 |
| POST | `/checklists` | File a pre-trip checklist | `create Checklist` | US-27 |
| GET | `/checklists/{checklistId}` | Get a checklist | `read Checklist` | US-27, US-30 |
| PATCH | `/checklists/{checklistId}` | Edit a checklist | `update Checklist` | AC-30.1, AC-30.3, AC-30.4 |
| POST | `/checklists/{checklistId}/complete` | Record odometer out | `update Checklist` | US-28 |
| GET | `/car-washes` | List car washes | `read CarWash` | AC-31.2, AC-32.1 |
| GET | `/car-washes/vehicle-options` | List vehicle choices for a wash | `create CarWash` | AC-31.1, AC-32.1 |
| POST | `/car-washes` | Record a car wash | `create CarWash` | US-31, US-32 |
| GET | `/car-washes/{carWashId}` | Get a car wash | `read CarWash` | US-31 |
| PATCH | `/car-washes/{carWashId}` | Edit a car wash | `update CarWash` | AC-32.1, BR-30 |
| GET | `/spare-parts` | List spare parts | `read SparePart` | AC-35.1 |
| POST | `/spare-parts` | Add a part | `create SparePart` | US-33 |
| GET | `/spare-parts/{sparePartId}` | Get a part | `read SparePart` | US-33, US-35 |
| PATCH | `/spare-parts/{sparePartId}` | Edit a part | `update SparePart` | US-33 |
| GET | `/spare-parts/{sparePartId}/history` | Change history | `read SparePart (office roles)` | AC-40.3 |
| GET | `/stock-movements` | Stock ledger | `read StockMovement` | AC-35.2, AC-35.3 |
| POST | `/stock-movements` | Record stock received, issued, returned, or adjusted | `create StockMovement` | US-34 |
| GET | `/dashboard` | Dashboard widgets | `read Dashboard` | US-38 |
| GET | `/reports/{reportType}` | Export a report as .xlsx | `export Report (Maintenance Officers: job-orders, job-orders-with-materials, spare-parts, stock-ledger, checklists, car-washes)` | US-39 |
| GET | `/reports/{reportType}/preview` | Preview a sample of each report worksheet | Same as Excel export | US-39 |
| GET | `/audit-logs` | Audit log | `read AuditLog` | US-40 |
| GET | `/health/live` | Liveness | `public` | NFR-05 |
| GET | `/health/ready` | Readiness (database and uploads volume) | `public` | NFR-05 |

102 operations.

## 3. Endpoints

### Auth
Sign-in, sessions, own profile (F1).

#### `POST /auth/login`: Sign in
- Permission: `public`
- Notes: Sets the `ignition_session` cookie (HttpOnly, Secure, SameSite=Lax). Sign-in checks `Origin` against the configured app origin. Unknown users and wrong passwords both return INVALID_CREDENTIALS. An inactive account with the correct password returns ACCOUNT_INACTIVE. A Driver whose linked driver record is inactive counts as inactive (AC-25.5). Limits are 5 attempts per 15 minutes per username and 20 per IP.
- Request:
```json
{
  "username": "jcruz",
  "password": "correct horse battery"
}
```
- Response 200:
```json
{
  "data": {
    "user": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "username": "jcruz",
      "firstName": "Juan",
      "middleName": "Juan",
      "lastName": "Juan",
      "jobTitle": "…",
      "department": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "role": "ADMIN",
      "canApproveJobOrders": true,
      "mustChangePassword": false,
      "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "assignedVehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
    },
    "rules": [
      []
    ],
    "csrfToken": "b1f4…",
    "counts": {
      "awaitingMyApproval": 0,
      "expiringItems": 0
    }
  }
}
```
- Errors: 400, 401, 403 for an invalid Origin, 429
- Stories: US-01

#### `POST /auth/logout`: Sign out
- Permission: `any signed-in user`
- Response 204: no body
- Errors: 401, 403
- Stories: US-01

#### `GET /auth/me`: Current user, rules, CSRF token, and header counts
- The approval count uses the same eligibility and self-approval rules as the awaiting-my-approval list.
- Permission: `any signed-in user`
- Response 200:
```json
{
  "data": {
    "user": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "username": "jcruz",
      "firstName": "Juan",
      "middleName": "Juan",
      "lastName": "Juan",
      "jobTitle": "…",
      "department": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "role": "ADMIN",
      "canApproveJobOrders": true,
      "mustChangePassword": false,
      "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "assignedVehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
    },
    "rules": [
      []
    ],
    "csrfToken": "b1f4…",
    "counts": {
      "awaitingMyApproval": 0,
      "expiringItems": 0
    }
  }
}
```
- Errors: 401
- Stories: US-01, AC-06.4, AC-13.1, AC-19.2

#### `PATCH /auth/profile`: Edit own profile
- Permission: `any signed-in user`
- Request:
```json
{
  "firstName": "Juan",
  "middleName": "Juan",
  "lastName": "Juan",
  "jobTitle": "…"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "username": "jcruz",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "jobTitle": "…",
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "role": "ADMIN",
    "canApproveJobOrders": true,
    "mustChangePassword": false,
    "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "assignedVehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
  }
}
```
- Errors: 400, 401, 403
- Stories: US-02

#### `POST /auth/password`: Change own password
- Permission: `any signed-in user`
- Notes: Clears `mustChangePassword`, revokes all prior sessions, and sets a fresh session cookie for this browser. Fetch `GET /auth/me` for the new CSRF token. A wrong current password returns WRONG_CURRENT_PASSWORD.
- Request:
```json
{
  "currentPassword": "…",
  "newPassword": "…"
}
```
- Response 204: no body
- Errors: 400, 401, 403, 422
- Stories: US-02, AC-02.3

### Users
User administration (F1). Driver users link exactly one driver record through `driverId`; responses show it as `driver` (AC-03.3).

#### `GET /users`: List users
- Permission: `manage User`
- Query: `role`, `isActive`, `canApproveJobOrders`, `page`, `pageSize`, `sort`, `q`
- Notes: Sort by lastName, username, or createdAt. The default is lastName ascending. Search matches usernames and names case-insensitively.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "username": "jcruz",
      "firstName": "Juan",
      "middleName": "Juan",
      "lastName": "Juan",
      "jobTitle": "…",
      "department": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "role": "ADMIN",
      "isActive": true,
      "canApproveJobOrders": true,
      "mustChangePassword": false,
      "driver": null,
      "lastLoginAt": null,
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-03

#### `POST /users`: Create a user
- Permission: `manage User`
- Notes: 409 CONFLICT for a taken username or email. `email` is optional, stored lowercased, and unique. 422 APPROVER_NOT_ALLOWED_FOR_DRIVER. A user with role DRIVER must link a driver record: 422 DRIVER_LINK_REQUIRED without one, 422 DRIVER_ALREADY_LINKED when another user has it, 400 when it does not exist, and 422 INACTIVE_REFERENCE when it is inactive unless it is the current link. Any other role clears the link (AC-03.3). A supplied department must exist (400), be a DEPARTMENT lookup (422 LOOKUP_TYPE_MISMATCH), and be active (422 INACTIVE_REFERENCE) unless it is the user's current department.
- Request:
```json
{
  "username": "…",
  "firstName": "Juan",
  "middleName": "Juan",
  "lastName": "Juan",
  "jobTitle": "…",
  "departmentId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "role": "ADMIN",
  "canApproveJobOrders": true,
  "driverId": null,
  "temporaryPassword": "…"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "username": "jcruz",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "jobTitle": "…",
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "role": "ADMIN",
    "isActive": true,
    "canApproveJobOrders": true,
    "mustChangePassword": false,
    "driver": null,
    "lastLoginAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 409, 422
- Stories: US-03

#### `GET /users/{userId}`: Get a user
- Permission: `manage User`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "username": "jcruz",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "jobTitle": "…",
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "role": "ADMIN",
    "isActive": true,
    "canApproveJobOrders": true,
    "mustChangePassword": false,
    "driver": null,
    "lastLoginAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: US-03

#### `PATCH /users/{userId}`: Edit a user
- Permission: `manage User`
- Notes: 422 LAST_ADMIN when demoting the last active Admin. The same username, department, approval, and driver link rules apply as on create, using the user's current role and link for fields not sent.
- Request:
```json
{
  "username": "…",
  "firstName": "Juan",
  "middleName": "Juan",
  "lastName": "Juan",
  "jobTitle": "…",
  "departmentId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "role": "ADMIN",
  "canApproveJobOrders": true,
  "driverId": null
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "username": "jcruz",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "jobTitle": "…",
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "role": "ADMIN",
    "isActive": true,
    "canApproveJobOrders": true,
    "mustChangePassword": false,
    "driver": null,
    "lastLoginAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: US-03, AC-03.5

#### `POST /users/{userId}/deactivate`: Deactivate a user
- Permission: `manage User`
- Notes: Revokes all sessions. 422 LAST_ADMIN.
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "username": "jcruz",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "jobTitle": "…",
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "role": "ADMIN",
    "isActive": true,
    "canApproveJobOrders": true,
    "mustChangePassword": false,
    "driver": null,
    "lastLoginAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-03.4

#### `POST /users/{userId}/activate`: Reactivate a user
- Permission: `manage User`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "username": "jcruz",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "jobTitle": "…",
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "role": "ADMIN",
    "isActive": true,
    "canApproveJobOrders": true,
    "mustChangePassword": false,
    "driver": null,
    "lastLoginAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: AC-03.4

#### `POST /users/{userId}/reset-password`: Set a temporary password
- Permission: `manage User`
- Notes: Sets mustChangePassword and revokes the user's sessions. Limited to 20 requests per 15 minutes per Admin.
- Request:
```json
{
  "temporaryPassword": "…"
}
```
- Response 204: no body
- Errors: 400, 401, 403, 404, 429
- Stories: AC-03.6, BR-03

### Settings
System settings (F3, F4).

#### `GET /settings`: Get system settings
- Permission: `manage Setting`
- Notes: `lastReminderRun` is today's or the latest reminder digest run; null before the first run.
- Response 200:
```json
{
  "data": {
    "reminderWindowDays": 30,
    "reminderSendTime": "07:00",
    "lastReminderRun": {
      "runDate": "2026-11-24",
      "status": "RUNNING",
      "attempts": 1,
      "lastError": null,
      "finishedAt": "2026-11-24T01:30:00.000Z"
    }
  }
}
```
- Errors: 401, 403
- Stories: BR-09, AC-13.4, AC-13.5

#### `PATCH /settings`: Update system settings
- Permission: `manage Setting`
- Notes: reminderWindowDays 1–180; reminderSendTime HH:MM in 30-minute steps, 00:00 to 18:00 (Asia/Manila). A later time saved earlier is returned as 18:00.
- Request:
```json
{
  "reminderWindowDays": 1,
  "reminderSendTime": "…"
}
```
- Response 200:
```json
{
  "data": {
    "reminderWindowDays": 30,
    "reminderSendTime": "07:00",
    "lastReminderRun": {
      "runDate": "2026-11-24",
      "status": "RUNNING",
      "attempts": 1,
      "lastError": null,
      "finishedAt": "2026-11-24T01:30:00.000Z"
    }
  }
}
```
- Errors: 400, 401, 403
- Stories: BR-09

### Lookups
Admin-managed lists (F11).

#### `GET /lookups`: List lookup values
- Permission: `read Lookup (all roles)`
- Query: `type`, `isActive`, `page`, `pageSize`, `sort`, `q`
- Notes: Sort: sortOrder (default), name.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "type": "DEPARTMENT",
      "name": "Calapan",
      "isActive": true,
      "sortOrder": 1
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401
- Stories: US-37

#### `POST /lookups`: Add a lookup value
- Permission: `manage Lookup`
- The name is unique within its type, ignoring case and surrounding spaces. Duplicates return 409 `CONFLICT` with a `name` detail. An omitted `sortOrder` appends after the highest rank in the type. If the highest rank is 2,147,483,647, the server compacts active and inactive ranks in ascending rank, name, and ID order within the same transaction. The create audit event records the type and number of changed ranks.

- Request:
```json
{
  "type": "DEPARTMENT",
  "name": "Calapan",
  "sortOrder": 1
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "type": "DEPARTMENT",
    "name": "Calapan",
    "isActive": true,
    "sortOrder": 1
  }
}
```
- Errors: 400, 401, 403, 409
- Stories: US-37

#### `PATCH /lookups/{lookupId}`: Rename, reorder, or deactivate a lookup value
- Permission: `manage Lookup`
- Notes: The type can't change and values are never deleted (BR-33). A rename to a name taken in the same type returns 409 CONFLICT with a `name` field detail.
- Request:
```json
{
  "name": "Calapan",
  "sortOrder": 1,
  "isActive": true
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "type": "DEPARTMENT",
    "name": "Calapan",
    "isActive": true,
    "sortOrder": 1
  }
}
```
- Errors: 400, 401, 403, 404, 409
- Stories: US-37

#### `POST /lookups/reorder` saves the full order

Send `{ "type": "SITE_AREA", "order": [[id, observedRank], ...] }` with every lookup ID of that type in the desired order, including inactive rows. Include the observed name as the third tuple item for Sort A–Z. Each ID must be unique. The server assigns consecutive ranks from zero and audits each changed lookup. A stale or mixed-type snapshot returns 409 `LOOKUP_ORDER_CHANGED`. Reload the list before retrying. The full request must fit within the 1 MB JSON body limit. A successful response is `{ "data": { "updatedRows": 2 } }`.

### Vendors
Vendors (F11).

#### `GET /vendors`: List vendors
- Permission: `read Vendor`
- Query: `isActive`, `page`, `pageSize`, `sort`, `q`
- Notes: Sort: name, code.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "code": "V-0007",
      "name": "Calapan Auto Supply",
      "contactNumber": "+639171234567",
      "address": "…",
      "isActive": true,
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-36

#### `POST /vendors`: Create a vendor
- Permission: `manage Vendor`
- Request:
```json
{
  "name": "Calapan",
  "contactNumber": "+639171234567",
  "address": "…"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "code": "V-0007",
    "name": "Calapan Auto Supply",
    "contactNumber": "+639171234567",
    "address": "…",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 409
- Stories: US-36

#### `GET /vendors/{vendorId}`: Get a vendor
- Permission: `read Vendor`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "code": "V-0007",
    "name": "Calapan Auto Supply",
    "contactNumber": "+639171234567",
    "address": "…",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400 (malformed UUID), 401, 403, 404
- Stories: US-36

#### `PATCH /vendors/{vendorId}`: Edit or deactivate a vendor
- Permission: `manage Vendor`
- Request:
```json
{
  "name": "Calapan",
  "contactNumber": "+639171234567",
  "address": "…",
  "isActive": true
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "code": "V-0007",
    "name": "Calapan Auto Supply",
    "contactNumber": "+639171234567",
    "address": "…",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409
- Stories: US-36, AC-36.3

### Mechanics
Mechanics (F11).

#### `GET /mechanics`: List mechanics
- Permission: `read Mechanic`
- Query: `isActive`, `page`, `pageSize`, `sort`, `q`
- Notes: Sort: lastName.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "firstName": "Juan",
      "middleName": "Juan",
      "lastName": "Juan",
      "contactNumber": "+639171234567",
      "address": "…",
      "isActive": true,
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-36

#### `POST /mechanics`: Create a mechanic
- Permission: `manage Mechanic`
- Request:
```json
{
  "firstName": "Juan",
  "middleName": "Juan",
  "lastName": "Juan",
  "contactNumber": "+639171234567",
  "address": "…"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "contactNumber": "+639171234567",
    "address": "…",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403
- Stories: US-36

#### `GET /mechanics/{mechanicId}`: Get a mechanic
- Permission: `read Mechanic`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "contactNumber": "+639171234567",
    "address": "…",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400 (malformed UUID), 401, 403, 404
- Stories: US-36

#### `PATCH /mechanics/{mechanicId}`: Edit or deactivate a mechanic
- Permission: `manage Mechanic`
- Request:
```json
{
  "firstName": "Juan",
  "middleName": "Juan",
  "lastName": "Juan",
  "contactNumber": "+639171234567",
  "address": "…",
  "isActive": true
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "contactNumber": "+639171234567",
    "address": "…",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: US-36, AC-36.3

### Files
Uploads and downloads (ADR-0004).

#### `POST /files`: Upload a file
- Permission: `create File (the category must match a create or update right, e.g. ODOMETER_PHOTO needs create Checklist)`
- Notes: Returns a file id that a record then references. Unreferenced files are deleted after 24 h. 422 FILE_TOO_LARGE, FILE_TYPE_NOT_ALLOWED.
- Request: `multipart/form-data` with `file` and `category` (e.g. `ODOMETER_PHOTO`). `COMPLIANCE_DOCUMENT` requires `complianceType` (`INSURANCE` or `REGISTRATION`). A new attachment must match its period type. Historical documents remain available through their existing file IDs.
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "category": "LICENSE_IMAGE",
    "originalName": "or-cr-2026.pdf",
    "mimeType": "application/pdf",
    "sizeBytes": 482133,
    "hasThumbnail": true
  }
}
```
- Errors: 400, 401, 403, 422
- Stories: US-09, US-22, US-25, US-27, US-28, US-31

#### `GET /files/{fileId}`: Download a file
- Permission: `read on the record that references it`
- Notes: Streams the file with Content-Disposition and nosniff. 404 when the caller can't read the owning record. A `LICENSE_IMAGE` is readable by roles that can read license images (Admin, Fleet Officer) when it belongs to any license entry, voided ones included, or was replaced on one.
- Response 200: file stream (`application/octet-stream`)
- Errors: 401, 404
- Stories: AC-12.2, AC-22.2, AC-25.4

#### `GET /files/{fileId}/thumbnail`: Download a thumbnail
- Permission: `read on the record that references it`
- Response 200: file stream (`image/jpeg`)
- Errors: 401, 404
- Stories: US-27, US-31

### Vehicles
Vehicles and the vehicle profile (F2).

#### `GET /vehicles`: List vehicles
- Permission: `read Vehicle`
- Query: `ownership`, `status`, `categoryId`, `companyId`, `partnerId`, `compliance`, `isDisposed`, `page`, `pageSize`, `sort`, `q`
- Notes: Sort: plateNumber (default), brand, status, updatedAt. Drivers see only their assigned vehicle. `ownership` defaults to COMPANY. `status` matches the effective status (manual first). `isDisposed=false` leaves out Disposed vehicles; pickers send it (AC-07.5). `compliance` also leaves them out, unless `isDisposed` or `status` is sent (AC-38.2). `q` matches brand, model, and the plate ignoring case, spaces, and dashes.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "ownership": "COMPANY",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300",
      "company": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "category": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "partner": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "mvNumber": "…",
      "orNumber": "…",
      "hasTopLoad": true,
      "owner": null,
      "status": "AVAILABLE",
      "manualStatusReason": null,
      "currentDriver": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "compliance": {
        "overall": "COMPLIANT",
        "registration": {
          "status": "MISSING",
          "endDate": "2026-11-24",
          "daysLeft": 42
        },
        "insurance": {
          "status": "MISSING",
          "endDate": "2026-11-24",
          "daysLeft": 42
        },
        "topLoad": {
          "status": "NOT_APPLICABLE",
          "endDate": null,
          "daysLeft": null
        }
      },
      "latestOdometer": "48231.5",
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-08

#### `POST /vehicles`: Register a vehicle
- Permission: `create Vehicle`
- Notes: 409 CONFLICT when the plate is taken (BR-05), with the message "Plate number already registered to {plate} ({brand} {model})" and a `plateNumber` field detail. 422 PERIOD_OVERLAP, LOOKUP_TYPE_MISMATCH, INACTIVE_REFERENCE. Vehicle and initial periods save together (at most one per type, Company only; a top load period needs `hasTopLoad` on, else 422 TOP_LOAD_NOT_APPLICABLE).
- Request:
```json
{
  "ownership": "COMPANY",
  "plateNumber": "…",
  "brand": "…",
  "model": "…",
  "companyId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "categoryId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "partnerId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "mvNumber": "…",
  "orNumber": "…",
  "hasTopLoad": true,
  "initialPeriods": [
    {
      "type": "REGISTRATION",
      "referenceNumber": "…",
      "startDate": "2026-11-24",
      "endDate": "2026-11-24",
      "documentFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "crDocumentFileId": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f"
    }
  ]
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "ownership": "COMPANY",
    "plateNumber": "NBC 1234",
    "brand": "Mitsubishi",
    "model": "L300",
    "company": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "category": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "mvNumber": "…",
    "orNumber": "…",
    "hasTopLoad": true,
    "owner": null,
    "status": "AVAILABLE",
    "manualStatusReason": null,
    "currentDriver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "compliance": {
      "overall": "COMPLIANT",
      "registration": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "insurance": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "topLoad": {
        "status": "NOT_APPLICABLE",
        "endDate": null,
        "daysLeft": null
      }
    },
    "latestOdometer": "48231.5",
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 409, 422
- Stories: US-04

#### `GET /vehicles/{vehicleId}`: Get a vehicle profile header
- Permission: `read Vehicle`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "ownership": "COMPANY",
    "plateNumber": "NBC 1234",
    "brand": "Mitsubishi",
    "model": "L300",
    "company": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "category": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "mvNumber": "…",
    "orNumber": "…",
    "hasTopLoad": true,
    "owner": null,
    "status": "AVAILABLE",
    "manualStatusReason": null,
    "currentDriver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "compliance": {
      "overall": "COMPLIANT",
      "registration": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "insurance": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "topLoad": {
        "status": "NOT_APPLICABLE",
        "endDate": null,
        "daysLeft": null
      }
    },
    "latestOdometer": "48231.5",
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404
- Stories: US-06, AC-06.4

#### `PATCH /vehicles/{vehicleId}`: Edit a vehicle
- Permission: `update Vehicle`
- Notes: `ownership` can't be sent (AC-05.2); fields of the other ownership, and turning `hasTopLoad` on for a Personal vehicle (BR-40), are refused with 400. A taken plate returns the same 409 as on create.
- Request:
```json
{
  "plateNumber": "…",
  "brand": "…",
  "model": "…",
  "companyId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "categoryId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "partnerId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "mvNumber": "…",
  "orNumber": "…",
  "hasTopLoad": true,
  "ownerFirstName": "Juan",
  "ownerMiddleName": "Juan",
  "ownerLastName": "Juan",
  "ownerDepartmentId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "ownership": "COMPANY",
    "plateNumber": "NBC 1234",
    "brand": "Mitsubishi",
    "model": "L300",
    "company": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "category": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "mvNumber": "…",
    "orNumber": "…",
    "hasTopLoad": true,
    "owner": null,
    "status": "AVAILABLE",
    "manualStatusReason": null,
    "currentDriver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "compliance": {
      "overall": "COMPLIANT",
      "registration": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "insurance": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "topLoad": {
        "status": "NOT_APPLICABLE",
        "endDate": null,
        "daysLeft": null
      }
    },
    "latestOdometer": "48231.5",
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: US-05

#### `PUT /vehicles/{vehicleId}/manual-status`: Set a manual status
- Permission: `update Vehicle`
- Notes: 422 VEHICLE_HAS_OPEN_WORK when setting DISPOSED with a current driver, open job order, or open trip. 422 VEHICLE_NOT_COMPANY for personal vehicles.
- Request:
```json
{
  "status": "OUT_OF_SERVICE",
  "reason": "Waiting for parts"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "ownership": "COMPANY",
    "plateNumber": "NBC 1234",
    "brand": "Mitsubishi",
    "model": "L300",
    "company": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "category": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "mvNumber": "…",
    "orNumber": "…",
    "hasTopLoad": true,
    "owner": null,
    "status": "AVAILABLE",
    "manualStatusReason": null,
    "currentDriver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "compliance": {
      "overall": "COMPLIANT",
      "registration": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "insurance": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "topLoad": {
        "status": "NOT_APPLICABLE",
        "endDate": null,
        "daysLeft": null
      }
    },
    "latestOdometer": "48231.5",
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-07.4, AC-07.5, AC-07.6

#### `DELETE /vehicles/{vehicleId}/manual-status`: Clear the manual status
- Permission: `update Vehicle`
- Notes: Returns 200 with the vehicle (its status falls back to the derived one).
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "ownership": "COMPANY",
    "plateNumber": "NBC 1234",
    "brand": "Mitsubishi",
    "model": "L300",
    "company": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "category": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "mvNumber": "…",
    "orNumber": "…",
    "hasTopLoad": true,
    "owner": null,
    "status": "AVAILABLE",
    "manualStatusReason": null,
    "currentDriver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "compliance": {
      "overall": "COMPLIANT",
      "registration": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "insurance": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "topLoad": {
        "status": "NOT_APPLICABLE",
        "endDate": null,
        "daysLeft": null
      }
    },
    "latestOdometer": "48231.5",
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404
- Stories: AC-07.4

#### `GET /vehicles/{vehicleId}/summary`: Fuel and maintenance totals for a range
- Permission: `read Vehicle (office roles)`
- Query: `from`, `to`
- Notes: Default range: current month (Asia/Manila). 400 when `from` is after `to`. Drivers get 403, like `/history`. Distance and km per liter follow BR-15 and are null with fewer than two odometer readings. Maintenance totals count and sum non-cancelled job orders by requested date within the inclusive range.
- Response 200:
```json
{
  "data": {
    "from": "2026-11-24",
    "to": "2026-11-24",
    "fuel": {
      "entries": 1,
      "liters": "412.350",
      "spend": {
        "amount": "1250.00",
        "currency": "PHP"
      },
      "distance": "3120.0",
      "kmPerLiter": "8.42"
    },
    "maintenance": {
      "jobOrders": 1,
      "totalCost": {
        "amount": "1250.00",
        "currency": "PHP"
      }
    }
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: AC-06.2, AC-06.3

#### `GET /vehicles/{vehicleId}/history`: Change history
- Permission: `read History (office roles)`
- Query: `page`, `pageSize`
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "action": "vehicle.updated",
      "actor": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "description": "Changed model from L300 to L300 FB",
      "changes": [
        {
          "field": "model",
          "from": "L300",
          "to": "L300 FB"
        }
      ],
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 401, 403, 404
- Stories: AC-40.3

### Compliance
Registration and insurance (F3).

#### `GET /compliance`: Compliance status per company vehicle
- Permission: `read CompliancePeriod`
- Query: `overall`, `type`, `status`, `page`, `pageSize`, `sort`, `q`
- Notes: Default sort: most urgent first (daysLeft:asc): Expired and Missing first, then fewest days left; `sort=plateNumber:asc` also works. Disposed vehicles excluded. `daysLeft` counts to the end of continuous coverage and is negative once Expired; it is null when Missing or Upcoming. `status` filters one type and needs `type`. `topLoad` is NOT_APPLICABLE unless the vehicle has `hasTopLoad` on (BR-40); then it's left out of `overall` and the days-left sort, and `type=TOP_LOAD&status=NOT_APPLICABLE` lists those vehicles.
- Response 200:
```json
{
  "data": [
    {
      "vehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "overall": "COMPLIANT",
      "registration": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "insurance": {
        "status": "MISSING",
        "endDate": "2026-11-24",
        "daysLeft": 42
      },
      "topLoad": {
        "status": "NOT_APPLICABLE",
        "endDate": null,
        "daysLeft": null
      }
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-12

#### `GET /vehicles/{vehicleId}/compliance-periods`: List a vehicle's periods
- Permission: `read CompliancePeriod`
- Query: `type`, `status`, `page`, `pageSize`, `sort`
- Notes: Sort: startDate:desc (default). `document` is the OR for registration and the policy for insurance; `crDocument` is the CR, or null for insurance and for registration periods saved before the OR and CR split (AC-12.5).
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "type": "REGISTRATION",
      "referenceNumber": "REG-2026-00123",
      "startDate": "2026-11-24",
      "endDate": "2026-11-24",
      "status": "ACTIVE",
      "coverage": "UPCOMING",
      "document": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "category": "LICENSE_IMAGE",
        "originalName": "or-2026.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "crDocument": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "category": "LICENSE_IMAGE",
        "originalName": "cr-2026.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "voidReason": null,
      "voidedAt": null,
      "voidedBy": null,
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: US-09, US-11

#### `POST /vehicles/{vehicleId}/compliance-periods`: Add a period or renewal
- Permission: `create CompliancePeriod`
- Notes: 422 PERIOD_OVERLAP (shows the conflicting dates), VEHICLE_NOT_COMPANY, VEHICLE_DISPOSED, TOP_LOAD_NOT_APPLICABLE, FILE_CATEGORY_MISMATCH. 400 when endDate ≤ startDate. Registration takes the OR as `documentFileId` and the CR as `crDocumentFileId`, both required and different (AC-09.5); insurance and top load take one `documentFileId` and refuse `crDocumentFileId` (400, AC-46.1). A TOP_LOAD period needs the vehicle's `hasTopLoad` on (BR-40); existing top load periods can still be corrected and voided when it's off (AC-46.3).
- Request:
```json
{
  "type": "REGISTRATION",
  "referenceNumber": "…",
  "startDate": "2026-11-24",
  "endDate": "2026-11-24",
  "documentFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "crDocumentFileId": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "type": "REGISTRATION",
    "referenceNumber": "REG-2026-00123",
    "startDate": "2026-11-24",
    "endDate": "2026-11-24",
    "status": "ACTIVE",
    "coverage": "UPCOMING",
    "document": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "crDocument": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "voidReason": null,
    "voidedAt": null,
    "voidedBy": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: US-09, US-10

#### `PATCH /compliance-periods/{periodId}`: Correct a period
- Permission: `update CompliancePeriod`
- Notes: 422 PERIOD_VOIDED, PERIOD_OVERLAP. Send `documentFileId` or `crDocumentFileId` only to replace that file; the replaced file stays in the history. 400 when a registration period would still have no CR (periods saved before the OR and CR split, AC-09.5), when the OR and the CR would be the same file, or when an insurance or top load period sends `crDocumentFileId`.
- Request:
```json
{
  "referenceNumber": "…",
  "startDate": "2026-11-24",
  "endDate": "2026-11-24",
  "documentFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "crDocumentFileId": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "type": "REGISTRATION",
    "referenceNumber": "REG-2026-00123",
    "startDate": "2026-11-24",
    "endDate": "2026-11-24",
    "status": "ACTIVE",
    "coverage": "UPCOMING",
    "document": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "crDocument": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "voidReason": null,
    "voidedAt": null,
    "voidedBy": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-11.1

#### `POST /compliance-periods/{periodId}/void`: Void a period
- Permission: `void CompliancePeriod`
- Notes: 422 PERIOD_VOIDED when already voided.
- Request:
```json
{
  "reason": "Waiting for parts"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "type": "REGISTRATION",
    "referenceNumber": "REG-2026-00123",
    "startDate": "2026-11-24",
    "endDate": "2026-11-24",
    "status": "ACTIVE",
    "coverage": "UPCOMING",
    "document": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "crDocument": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "voidReason": null,
    "voidedAt": null,
    "voidedBy": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-11.2, BR-10

### Reminders
Expiry reminders (F4).

#### `GET /reminders`: Expiring and expired items
- Permission: `read Reminder (office roles)`
- Query: `kind`, `status`, `page`, `pageSize`, `sort`
- Notes: Sort: dueDate:asc (default). Registration, insurance, and top load (where BR-40 applies) of active, non-Disposed Company vehicles that are Expiring soon or Expired (BR-12); licenses join with T-2.1 and use each driver's current license (BR-41). `recordId` is the vehicle.
- Response 200:
```json
{
  "data": [
    {
      "kind": "REGISTRATION",
      "status": "EXPIRING_SOON",
      "dueDate": "2026-11-24",
      "daysLeft": 12,
      "vehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "driver": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "recordId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-13

#### `GET /reminders/summary`: Reminder counts
- Permission: `read Reminder (office roles)`
- Response 200:
```json
{
  "data": {
    "expiringSoon": 0,
    "expired": 0,
    "total": 0
  }
}
```
- Errors: 401, 403
- Stories: AC-13.1

### Drivers
Drivers and licenses (F7).

#### `GET /drivers`: List drivers
- Permission: `read Driver`
- Query: `isActive`, `partnerId`, `licenseStatus`, `hasVehicle`, `page`, `pageSize`, `sort`, `q`
- Notes: Sort: lastName (default), licenseExpiresOn. Field rules apply. `q` matches names, and the license number only for roles that can read it.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "firstName": "Juan",
      "middleName": "Juan",
      "lastName": "Juan",
      "birthdate": "2026-11-24",
      "contactNumber": "+639171234567",
      "partner": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "licenseNumber": "N01-23-456789",
      "licenseType": "PROFESSIONAL",
      "licenseIssuedOn": "2026-11-24",
      "licenseExpiresOn": "2026-11-24",
      "licenseStatus": "VALID",
      "licenseFront": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "category": "LICENSE_IMAGE",
        "originalName": "or-cr-2026.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "licenseBack": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "category": "LICENSE_IMAGE",
        "originalName": "or-cr-2026.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "isActive": true,
      "currentVehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "linkedUserId": null,
      "anonymizedAt": null,
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-25

#### `POST /drivers`: Create a driver
- Permission: `create Driver`
- Returns 409 CONFLICT when the license number is already in use (AC-25.2). Omit `licenseIssuedOn` or send `null` when it is unknown. The expiry date is required and must follow any supplied issue date. The expiry and both images become the driver's first license entry (AC-25.1).
- Request:
```json
{
  "firstName": "Juan",
  "middleName": "Juan",
  "lastName": "Juan",
  "birthdate": "2026-11-24",
  "contactNumber": "+639171234567",
  "partnerId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "licenseNumber": "…",
  "licenseType": "PROFESSIONAL",
  "licenseIssuedOn": "2026-11-24",
  "licenseExpiresOn": "2026-11-24",
  "licenseFrontFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "licenseBackFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "birthdate": "2026-11-24",
    "contactNumber": "+639171234567",
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "licenseNumber": "N01-23-456789",
    "licenseType": "PROFESSIONAL",
    "licenseIssuedOn": "2026-11-24",
    "licenseExpiresOn": "2026-11-24",
    "licenseStatus": "VALID",
    "licenseFront": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "licenseBack": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "isActive": true,
    "currentVehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "linkedUserId": null,
    "anonymizedAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 409, 422
- Stories: US-25

#### `GET /drivers/{driverId}`: Get a driver
- Permission: `read Driver`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "birthdate": "2026-11-24",
    "contactNumber": "+639171234567",
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "licenseNumber": "N01-23-456789",
    "licenseType": "PROFESSIONAL",
    "licenseIssuedOn": "2026-11-24",
    "licenseExpiresOn": "2026-11-24",
    "licenseStatus": "VALID",
    "licenseFront": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "licenseBack": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "isActive": true,
    "currentVehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "linkedUserId": null,
    "anonymizedAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404
- Stories: US-25

#### `PATCH /drivers/{driverId}`: Edit a driver
- Permission: `update Driver`
- Send `licenseIssuedOn: null` to clear the issue date. Omit the field to keep its current value. A new issue date must be before the current license's expiry (400 on `licenseIssuedOn`, AC-25.3). `licenseExpiresOn`, `licenseFrontFileId`, and `licenseBackFileId` aren't accepted (400 VALIDATION_FAILED); they change only through the license entry endpoints (AC-47.5).
- Request:
```json
{
  "firstName": "Juan",
  "middleName": "Juan",
  "lastName": "Juan",
  "birthdate": "2026-11-24",
  "contactNumber": "+639171234567",
  "partnerId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "licenseNumber": "…",
  "licenseType": "PROFESSIONAL",
  "licenseIssuedOn": "2026-11-24"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "birthdate": "2026-11-24",
    "contactNumber": "+639171234567",
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "licenseNumber": "N01-23-456789",
    "licenseType": "PROFESSIONAL",
    "licenseIssuedOn": "2026-11-24",
    "licenseExpiresOn": "2026-11-24",
    "licenseStatus": "VALID",
    "licenseFront": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "licenseBack": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "isActive": true,
    "currentVehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "linkedUserId": null,
    "anonymizedAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: US-25

#### `POST /drivers/{driverId}/deactivate`: Deactivate a driver
- Permission: `update Driver`
- Notes: Ends the current assignment (reason "Driver deactivated") and revokes the linked user's sessions.
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "birthdate": "2026-11-24",
    "contactNumber": "+639171234567",
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "licenseNumber": "N01-23-456789",
    "licenseType": "PROFESSIONAL",
    "licenseIssuedOn": "2026-11-24",
    "licenseExpiresOn": "2026-11-24",
    "licenseStatus": "VALID",
    "licenseFront": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "licenseBack": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "isActive": true,
    "currentVehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "linkedUserId": null,
    "anonymizedAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404
- Stories: AC-25.5

#### `POST /drivers/{driverId}/activate`: Reactivate a driver
- Permission: `update Driver`
- Notes: 422 DRIVER_ANONYMIZED.
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "birthdate": "2026-11-24",
    "contactNumber": "+639171234567",
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "licenseNumber": "N01-23-456789",
    "licenseType": "PROFESSIONAL",
    "licenseIssuedOn": "2026-11-24",
    "licenseExpiresOn": "2026-11-24",
    "licenseStatus": "VALID",
    "licenseFront": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "licenseBack": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "isActive": true,
    "currentVehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "linkedUserId": null,
    "anonymizedAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404, 422
- Stories: BR-25

#### `POST /drivers/{driverId}/anonymize`: Anonymize an inactive driver
- Permission: `manage Driver (Admin)`
- Notes: 422 DRIVER_ACTIVE unless inactive; deletes the images of every license entry, voided and replaced ones included. Names become "Anonymized", birthdate 1900-01-01, contact +639000000000, license number "ANONYMIZED", and `licenseKey` `ANON-{id}`.
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "firstName": "Juan",
    "middleName": "Juan",
    "lastName": "Juan",
    "birthdate": "2026-11-24",
    "contactNumber": "+639171234567",
    "partner": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "licenseNumber": "N01-23-456789",
    "licenseType": "PROFESSIONAL",
    "licenseIssuedOn": "2026-11-24",
    "licenseExpiresOn": "2026-11-24",
    "licenseStatus": "VALID",
    "licenseFront": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "licenseBack": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "isActive": true,
    "currentVehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "linkedUserId": null,
    "anonymizedAt": null,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404, 422
- Stories: NFR-08

#### `GET /drivers/{driverId}/licenses`: List a driver's license entries
- Permission: `read Driver (licenseFront, licenseBack)`
- Query: `page`, `pageSize`
- Notes: Every entry, voided ones included, sorted by `expiresOn` descending, then `createdAt` descending. `isCurrent` marks the current license (BR-41). `front` and `back` are null after the driver is anonymized; `createdBy` is null for entries migrated from drivers recorded before license renewals. 403 for roles that can't read license images; 404 when the driver isn't visible.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "expiresOn": "2031-11-24",
      "isCurrent": true,
      "front": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "category": "LICENSE_IMAGE",
        "originalName": "license-front.jpg",
        "mimeType": "image/jpeg",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "back": {
        "id": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f",
        "category": "LICENSE_IMAGE",
        "originalName": "license-back.jpg",
        "mimeType": "image/jpeg",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "createdBy": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z",
      "voidReason": null,
      "voidedAt": null,
      "voidedBy": null
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 3,
    "totalPages": 1
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: US-47, AC-47.3

#### `POST /drivers/{driverId}/licenses`: Add a renewed license
- Permission: `update Driver`
- Notes: `frontFileId` and `backFileId` are unused `LICENSE_IMAGE` uploads by the caller (`POST /files`) and must be different files (400 on `backFileId`). 422 LICENSE_BEFORE_ISSUE when the license that would be current doesn't expire after the driver's `licenseIssuedOn` (AC-25.3). 422 LICENSE_NOT_LATER when `expiresOn` isn't after the current license's expiry; the message shows the current expiry and `details` names `expiresOn` (AC-47.2). 422 DRIVER_INACTIVE, DRIVER_ANONYMIZED, FILE_CATEGORY_MISMATCH. The entry with the latest expiry becomes current, and the driver's `licenseExpiresOn` and `licenseStatus` follow it (BR-41). Audited as `driver_license.created`.
- Request:
```json
{
  "expiresOn": "2031-11-24",
  "frontFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "backFileId": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "expiresOn": "2031-11-24",
    "isCurrent": true,
    "front": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "license-front.jpg",
      "mimeType": "image/jpeg",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "back": {
      "id": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f",
      "category": "LICENSE_IMAGE",
      "originalName": "license-back.jpg",
      "mimeType": "image/jpeg",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z",
    "voidReason": null,
    "voidedAt": null,
    "voidedBy": null
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: US-47, AC-47.1, AC-47.2, BR-41

#### `PATCH /driver-licenses/{licenseId}`: Correct a license entry
- Permission: `update Driver`
- Notes: Every field is optional. Send `frontFileId` or `backFileId` only to replace that image; the replaced image is kept, stays downloadable through `GET /files/{fileId}` for roles that can read license images, and the audit trail records the change. 400 when the front and back would be the same file. 422 LICENSE_BEFORE_ISSUE when the license that would be current doesn't expire after the driver's `licenseIssuedOn` (AC-25.3); an older entry's expiry may predate it. 422 LICENSE_VOIDED ("A voided license can't be changed."), DRIVER_ANONYMIZED, FILE_CATEGORY_MISMATCH. Recalculates the current license (BR-41). Audited as `driver_license.updated`.
- Request:
```json
{
  "expiresOn": "2031-11-24",
  "frontFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "backFileId": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "expiresOn": "2031-11-24",
    "isCurrent": true,
    "front": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "license-front.jpg",
      "mimeType": "image/jpeg",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "back": {
      "id": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f",
      "category": "LICENSE_IMAGE",
      "originalName": "license-back.jpg",
      "mimeType": "image/jpeg",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z",
    "voidReason": null,
    "voidedAt": null,
    "voidedBy": null
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-47.4, BR-41

#### `POST /driver-licenses/{licenseId}/void`: Void a license entry
- Permission: `update Driver`
- Notes: 422 LICENSE_VOIDED when already voided; LAST_LICENSE ("A driver needs at least one license that isn't voided.") when it's the driver's only entry that isn't voided; LICENSE_BEFORE_ISSUE when the license it falls back to doesn't expire after the driver's `licenseIssuedOn` (AC-25.3); DRIVER_ANONYMIZED. A voided entry stays listed and stops counting; the current license falls back to the next latest expiry (BR-41). Audited as `driver_license.voided`.
- Request:
```json
{
  "reason": "Wrong expiry date entered"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "expiresOn": "2031-11-24",
    "isCurrent": false,
    "front": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "license-front.jpg",
      "mimeType": "image/jpeg",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "back": {
      "id": "0b7d3c1e-2f4a-4e6b-8c9d-1a2b3c4d5e6f",
      "category": "LICENSE_IMAGE",
      "originalName": "license-back.jpg",
      "mimeType": "image/jpeg",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z",
    "voidReason": "Wrong expiry date entered",
    "voidedAt": "2026-11-25T01:30:00.000Z",
    "voidedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    }
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-47.4, BR-41

#### `GET /drivers/{driverId}/history`: Change history
- Permission: `read Driver (office roles)`
- Query: `page`, `pageSize`
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "action": "vehicle.updated",
      "actor": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "description": "Changed model from L300 to L300 FB",
      "changes": [
        {
          "field": "model",
          "from": "L300",
          "to": "L300 FB"
        }
      ],
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 401, 403, 404
- Stories: AC-40.3

### Assignments
Driver–vehicle assignments (F7).

#### `GET /assignments`: Assignment history
- Permission: `read Assignment`
- Query: `driverId`, `vehicleId`, `current`, `page`, `pageSize`, `sort`, `from`, `to`
- Notes: Sort: startedAt:desc (default). from/to filter startedAt.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "driver": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "vehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "startedAt": "2026-11-24T01:30:00.000Z",
      "startedBy": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "endedAt": null,
      "endedBy": null,
      "endReason": null
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: AC-26.6

#### `POST /assignments`: Assign or transfer a driver
- Permission: `create Assignment`
- Notes: 409 ASSIGNMENT_CHANGED when the expected ids don't match. 422 DRIVER_INACTIVE, VEHICLE_ALREADY_ASSIGNED, VEHICLE_NOT_COMPANY, VEHICLE_DISPOSED, CONFIRMATION_REQUIRED (LICENSE_EXPIRED, from the current license, BR-41). Two requests racing for the same driver or vehicle: one wins, the other gets 409 ASSIGNMENT_CHANGED. On a transfer, the old assignment ends with reason "Transferred to {plate}" followed by the `note`; on a plain assign, the `note` is kept in the audit entry.
- Request:
```json
{
  "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "expectedDriverAssignmentId": null,
  "expectedVehicleAssignmentId": null,
  "note": "Full tank before the Bongabong trip",
  "confirmWarnings": [
    "ODOMETER_JUMP"
  ]
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "startedAt": "2026-11-24T01:30:00.000Z",
    "startedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "endedAt": null,
    "endedBy": null,
    "endReason": null
  }
}
```
- Errors: 400, 401, 403, 409, 422
- Stories: AC-26.1, AC-26.2, AC-26.4, AC-26.5

#### `POST /assignments/{assignmentId}/end`: Release a driver
- Permission: `update Assignment`
- Notes: 409 ASSIGNMENT_CHANGED when already ended. The `note` becomes the assignment's `endReason`.
- Request:
```json
{
  "note": "Full tank before the Bongabong trip"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "startedAt": "2026-11-24T01:30:00.000Z",
    "startedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "endedAt": null,
    "endedBy": null,
    "endReason": null
  }
}
```
- Errors: 400, 401, 403, 404, 409
- Stories: AC-26.3

### Fuel
Fuel usage (F5).

#### `GET /fuel-entries`: List fuel entries with totals
- Permission: `read FuelEntry`
- Query: `consumerType`, `vehicleId`, `containerId`, `departmentId`, `siteAreaId`, `fuelStationId`, `driverId`, `missingInvoice`, `page`, `pageSize`, `sort`, `from`, `to`, `q`
- Notes: Default range: current month. q searches PO number and sales invoice. Sort: purchaseDate:desc (default), actualAmount, liters.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "purchaseDate": "2026-11-24",
      "consumerType": "VEHICLE",
      "vehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "container": null,
      "odometer": "48231.5",
      "poNumber": "PO-26-1182",
      "poAmount": {
        "amount": "1250.00",
        "currency": "PHP"
      },
      "actualAmount": {
        "amount": "1250.00",
        "currency": "PHP"
      },
      "liters": "38.250",
      "pricePerLiter": {
        "amount": "1250.00",
        "currency": "PHP"
      },
      "salesInvoice": "…",
      "fuelStation": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "department": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "siteArea": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "driver": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "note": "Full tank before the Bongabong trip",
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7,
    "totals": {
      "liters": "1820.500",
      "poAmount": {
        "amount": "1250.00",
        "currency": "PHP"
      },
      "actualAmount": {
        "amount": "1250.00",
        "currency": "PHP"
      }
    }
  }
}
```
- Errors: 400, 401, 403
- Stories: US-16, AC-06.2

#### `POST /fuel-entries`: Record a fuel purchase
- Permission: `create FuelEntry` · Headers: `Idempotency-Key` (optional)
- Notes: 422 ODOMETER_BELOW_PREVIOUS (shows previous reading and date), ODOMETER_ABOVE_NEXT (a back-dated reading above the next entry's; shows that reading and date), CONFIRMATION_REQUIRED (ODOMETER_JUMP over 2,000 km; FUEL_PRICE_UNUSUAL, FUEL_ABOVE_PO), VEHICLE_DISPOSED, INACTIVE_REFERENCE, LOOKUP_TYPE_MISMATCH.
- Request:
```json
{
  "purchaseDate": "2026-11-24",
  "consumerType": "VEHICLE",
  "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "containerId": null,
  "odometer": "48231.5",
  "poNumber": "…",
  "poAmount": "2000.00",
  "actualAmount": "1985.40",
  "liters": "38.250",
  "salesInvoice": "…",
  "fuelStationId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "departmentId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "siteAreaId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "note": "Full tank before the Bongabong trip",
  "confirmWarnings": [
    "ODOMETER_JUMP"
  ]
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "purchaseDate": "2026-11-24",
    "consumerType": "VEHICLE",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "container": null,
    "odometer": "48231.5",
    "poNumber": "PO-26-1182",
    "poAmount": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "actualAmount": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "liters": "38.250",
    "pricePerLiter": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "salesInvoice": "…",
    "fuelStation": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "siteArea": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "note": "Full tank before the Bongabong trip",
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 422
- Stories: US-14

#### `GET /fuel-entries/{fuelEntryId}`: Get a fuel entry
- Permission: `read FuelEntry`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "purchaseDate": "2026-11-24",
    "consumerType": "VEHICLE",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "container": null,
    "odometer": "48231.5",
    "poNumber": "PO-26-1182",
    "poAmount": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "actualAmount": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "liters": "38.250",
    "pricePerLiter": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "salesInvoice": "…",
    "fuelStation": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "siteArea": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "note": "Full tank before the Bongabong trip",
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404
- Stories: US-15

#### `PATCH /fuel-entries/{fuelEntryId}`: Edit a fuel entry or add its invoice
- Permission: `update FuelEntry`
- Notes: Same odometer rules as create, against both neighbors. The amount confirmations of create (FUEL_PRICE_UNUSUAL, FUEL_ABOVE_PO) apply only when the edit changes those amounts. Neighbors are the same vehicle's other entries ordered by purchase date, then by when they were entered.
- Request:
```json
{
  "purchaseDate": "2026-11-24",
  "consumerType": "VEHICLE",
  "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "containerId": null,
  "odometer": "48231.5",
  "poNumber": "…",
  "poAmount": "2000.00",
  "actualAmount": "1985.40",
  "liters": "38.250",
  "salesInvoice": "…",
  "fuelStationId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "departmentId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "siteAreaId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "note": "Full tank before the Bongabong trip",
  "confirmWarnings": [
    "ODOMETER_JUMP"
  ]
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "purchaseDate": "2026-11-24",
    "consumerType": "VEHICLE",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "container": null,
    "odometer": "48231.5",
    "poNumber": "PO-26-1182",
    "poAmount": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "actualAmount": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "liters": "38.250",
    "pricePerLiter": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "salesInvoice": "…",
    "fuelStation": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "department": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "siteArea": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "note": "Full tank before the Bongabong trip",
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: US-15

### JobOrders
Job orders (F6).

#### `GET /job-orders`: List job orders
- Permission: `read JobOrder`
- Query: `status`, `serviceType`, `vehicleId`, `mechanicId`, `awaitingMyApproval`, `page`, `pageSize`, `sort`, `q`, `from`, `to`
- Notes: from/to filter dateRequested. q searches number and complaint. Sort: dateRequested:desc (default), number, totalCost, submittedAt.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "number": "JO-2026-0042",
      "serviceType": "REPAIR",
      "status": "DRAFT",
      "vehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "mechanic": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "dateRequested": "2026-11-24",
      "complaint": "Brakes squeal when stopping",
      "totalCost": {
        "amount": "1250.00",
        "currency": "PHP"
      },
      "submittedAt": "2026-11-24T01:30:00.000Z",
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-24, AC-19.2, AC-06.3

#### `POST /job-orders`: Create a job order (Draft)
- Permission: `create JobOrder` · Headers: `Idempotency-Key` (optional)
- Notes: Number assigned from the per-year counter (AC-17.2) unless `numberSeq` (1–9999) is given; the year is always the year of `dateRequested` (AC-17.1, AC-17.4). An entered `numberSeq` raises the counter so automatic numbers continue after it (AC-17.6). 409 CONFLICT with a `numberSeq` field detail, "This JO number is already in use.", when the number is already used that year. 422 JO_NUMBER_LIMIT (field `numberSeq`) when the next automatic number would pass 9999; enter a number instead. 422 VEHICLE_NOT_COMPANY, VEHICLE_DISPOSED, INACTIVE_REFERENCE, CONFIRMATION_REQUIRED (ODOMETER_BELOW_LATEST, JO_NUMBER_JUMP). sourceChecklistId links the job order to a trip checklist the caller can read, for the same vehicle (400 VALIDATION_FAILED otherwise); the checklist then lists it in jobOrderIds (AC-29.2). The link is set only on create.
- Request:
```json
{
  "serviceType": "REPAIR",
  "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "mechanicId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "sourceChecklistId": null,
  "numberSeq": 137,
  "dateRequested": "2026-11-24",
  "odometer": "48231.5",
  "complaint": "Brakes squeal when stopping",
  "diagnosis": "…",
  "workDescription": "…",
  "otherCost": "500.00",
  "remarks": "All good",
  "materials": [
    {
      "description": "Changed model",
      "quantity": "2.00",
      "unit": "…",
      "unitPrice": "850.00",
      "sparePartId": null,
      "remarks": "All good"
    }
  ],
  "confirmWarnings": [
    "ODOMETER_BELOW_LATEST"
  ]
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "DRAFT",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 409, 422
- Stories: US-17, US-18, AC-29.2, AC-17.4, AC-17.6, AC-17.7

#### `GET /job-orders/{jobOrderId}`: Get a job order
- Permission: `read JobOrder`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "DRAFT",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: US-18, US-24

#### `PATCH /job-orders/{jobOrderId}`: Edit a job order
- Permission: `update JobOrder`
- Notes: 422 JOB_ORDER_LOCKED (Completed or Cancelled), CONFIRMATION_REQUIRED (APPROVAL_WILL_RESET, ODOMETER_BELOW_LATEST). On reset: APPROVED→DRAFT, IN_PROGRESS/ON_HOLD→FOR_APPROVAL. Editing dateRequested preserves the allocated number.
- Request:
```json
{
  "serviceType": "REPAIR",
  "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "mechanicId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "dateRequested": "2026-11-24",
  "odometer": "48231.5",
  "complaint": "Brakes squeal when stopping",
  "diagnosis": "…",
  "workDescription": "…",
  "otherCost": "500.00",
  "remarks": "All good",
  "materials": [
    {
      "description": "Changed model",
      "quantity": "2.00",
      "unit": "…",
      "unitPrice": "850.00",
      "sparePartId": null,
      "remarks": "All good"
    }
  ],
  "confirmWarnings": [
    "ODOMETER_BELOW_LATEST"
  ],
  "dateStarted": null,
  "dateCompleted": null
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "DRAFT",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: US-18, AC-21.5, AC-21.6

#### `POST /job-orders/{jobOrderId}/submit`: Submit for approval
- Permission: `update JobOrder`
- Notes: DRAFT → FOR_APPROVAL. 422 JOB_ORDER_INCOMPLETE. 409 JOB_ORDER_STATE_CHANGED when the job order is no longer in the expected state; 422 INVALID_TRANSITION for a move the lifecycle doesn't allow.
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "FOR_APPROVAL",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: US-19

#### `POST /job-orders/{jobOrderId}/return`: Return to Draft with a note
- Permission: `return JobOrder`
- Notes: FOR_APPROVAL → DRAFT. 409 JOB_ORDER_STATE_CHANGED when the job order is no longer in the expected state; 422 INVALID_TRANSITION for a move the lifecycle doesn't allow.
- Request:
```json
{
  "note": "Full tank before the Bongabong trip"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "DRAFT",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: AC-20.2

#### `POST /job-orders/{jobOrderId}/approve`: Approve
- Permission: `approve JobOrder`
- Notes: FOR_APPROVAL → APPROVED. `expectedUpdatedAt` is required: the `updatedAt` of the version the approver saw. 403 FORBIDDEN "Another approver must approve this job order" on own submission, or after changing its scope or cost while For approval (AC-20.7). 409 JOB_ORDER_STATE_CHANGED when the job order is no longer in the expected state, or changed since that version (AC-20.6); 422 INVALID_TRANSITION for a move the lifecycle doesn't allow.
- Request:
```json
{
  "expectedUpdatedAt": "2026-11-24T01:30:00.000Z"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "APPROVED",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: AC-20.1, AC-20.3, AC-20.4, AC-20.6, AC-20.7

#### `POST /job-orders/{jobOrderId}/start`: Start work
- Permission: `update JobOrder`
- Notes: APPROVED → IN_PROGRESS. 409 JOB_ORDER_STATE_CHANGED when the job order is no longer in the expected state; 422 INVALID_TRANSITION for a move the lifecycle doesn't allow.
- Request:
```json
{
  "dateStarted": "2026-11-24"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "IN_PROGRESS",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: AC-21.1

#### `POST /job-orders/{jobOrderId}/hold`: Put on hold
- Permission: `update JobOrder`
- Notes: IN_PROGRESS → ON_HOLD. 409 JOB_ORDER_STATE_CHANGED when the job order is no longer in the expected state; 422 INVALID_TRANSITION for a move the lifecycle doesn't allow.
- Request:
```json
{
  "reason": "Waiting for parts"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "ON_HOLD",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: AC-21.2

#### `POST /job-orders/{jobOrderId}/resume`: Resume work
- Permission: `update JobOrder`
- Notes: ON_HOLD → IN_PROGRESS. 409 JOB_ORDER_STATE_CHANGED when the job order is no longer in the expected state; 422 INVALID_TRANSITION for a move the lifecycle doesn't allow.
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "IN_PROGRESS",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: AC-21.2

#### `POST /job-orders/{jobOrderId}/complete`: Complete
- Permission: `update JobOrder`
- Notes: IN_PROGRESS → COMPLETED. Issues linked stock parts in the same transaction, less what was already issued to the job order by hand, net of returns; 422 INSUFFICIENT_STOCK lists the short parts. 409 JOB_ORDER_STATE_CHANGED when the job order is no longer in the expected state; 422 INVALID_TRANSITION for a move the lifecycle doesn't allow.
- Request:
```json
{
  "dateCompleted": "2026-11-24"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "COMPLETED",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: AC-21.3, BR-22

#### `POST /job-orders/{jobOrderId}/cancel`: Cancel
- Permission: `update JobOrder`
- Notes: Any state before COMPLETED → CANCELLED. 409 JOB_ORDER_STATE_CHANGED when the job order is no longer in the expected state; 422 INVALID_TRANSITION for a move the lifecycle doesn't allow.
- Request:
```json
{
  "reason": "Waiting for parts"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "number": "JO-2026-0042",
    "serviceType": "REPAIR",
    "status": "CANCELLED",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "mechanic": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "sourceChecklistId": null,
    "dateRequested": "2026-11-24",
    "dateStarted": null,
    "dateCompleted": null,
    "odometer": "48231.5",
    "complaint": "Brakes squeal when stopping",
    "diagnosis": "…",
    "workDescription": "…",
    "materials": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "lineNo": 1,
        "description": "Brake pad set",
        "quantity": "2.00",
        "unit": "set",
        "unitPrice": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "lineTotal": {
          "amount": "1250.00",
          "currency": "PHP"
        },
        "sparePart": null,
        "remarks": "All good"
      }
    ],
    "materialsCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "otherCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "totalCost": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "remarks": "All good",
    "returnNote": null,
    "holdReason": null,
    "cancelReason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "submittedAt": "2026-11-24T01:30:00.000Z",
    "approvedBy": null,
    "approvedAt": null,
    "completedBy": null,
    "completedAt": null,
    "receiptCount": 0,
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409, 422
- Stories: AC-21.7

#### `POST /job-orders/{jobOrderId}/number`: Change JO number
- Permission: `update JobOrder`
- Notes: Allowed in every status, including COMPLETED and CANCELLED (BR-21), and offered as `changeNumber` in `allowedActions`. Sets the number to `JO-{YYYY}-{NNNN}`, where `YYYY` is the year of the current `dateRequested` and `NNNN` is `numberSeq` (1–9999). Changes only the number, never the status or approval, and raises that year's counter so automatic numbers continue after it (AC-17.6). Audited as `job_order.number_changed` with the old and new number. 409 CONFLICT with a `numberSeq` field detail, "This JO number is already in use.", when the number is already used that year. A `numberSeq` more than 100 after the year's last JO number returns 422 CONFIRMATION_REQUIRED (JO_NUMBER_JUMP) first.
- Request:
```json
{
  "numberSeq": 137,
  "confirmWarnings": [
    "JO_NUMBER_JUMP"
  ]
}
```
- Response 200: the job order, as in `GET /job-orders/{jobOrderId}`, with the new `number`.
- Errors: 400, 401, 403, 404, 409, 422
- Stories: AC-17.5, AC-17.6, BR-19, BR-21

#### `GET /job-orders/{jobOrderId}/events`: Lifecycle timeline
- Permission: `read JobOrder`
- Notes: Not paginated: a job order has few events (oldest first).
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "action": "CREATE",
      "fromStatus": null,
      "toStatus": "DRAFT",
      "note": "Full tank before the Bongabong trip",
      "actor": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ]
}
```
- Errors: 401, 403, 404
- Stories: BR-23

#### `GET /job-orders/{jobOrderId}/history`: Change history
- Permission: `read JobOrder (office roles)`
- Query: `page`, `pageSize`
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "action": "vehicle.updated",
      "actor": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "description": "Changed model from L300 to L300 FB",
      "changes": [
        {
          "field": "model",
          "from": "L300",
          "to": "L300 FB"
        }
      ],
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 401, 403, 404
- Stories: AC-40.3

#### `GET /job-orders/{jobOrderId}/pdf`: Printable A4 job order
- Permission: `read JobOrder`
- Notes: The PDF fits one A4 page. Long details may be shortened, with an overflow note and totals for the full order.
- Response 200: file stream (`application/pdf`)
- Errors: 401, 403, 404
- Stories: US-23

#### `GET /job-orders/{jobOrderId}/receipts`: List receipts
- Permission: `read JobOrder`
- Notes: Not paginated: at most a few dozen per job order.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "file": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "category": "JOB_ORDER_RECEIPT",
        "originalName": "or-cr-2026.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "uploadedBy": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ]
}
```
- Errors: 401, 403, 404
- Stories: US-22

#### `POST /job-orders/{jobOrderId}/receipts`: Attach 1–10 uploaded receipts
- Permission: `update JobOrder`
- Notes: All or nothing. 422 JOB_ORDER_LOCKED (Cancelled), FILE_CATEGORY_MISMATCH.
- Request:
```json
{
  "fileIds": [
    "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
  ]
}
```
- Response 201:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "file": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "category": "JOB_ORDER_RECEIPT",
        "originalName": "or-cr-2026.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "uploadedBy": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ]
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-22.1

#### `DELETE /job-orders/{jobOrderId}/receipts/{receiptId}`: Remove a receipt
- Permission: `update JobOrder`
- Notes: 422 JOB_ORDER_LOCKED on Completed or Cancelled job orders.
- Response 204: no body
- Errors: 401, 403, 404, 422
- Stories: AC-22.3

### Checklists
Daily trip checklists (F8).

#### `GET /checklists/new-context`: Vehicle choices and blockers for a new checklist
- Permission: `create Checklist`
- Notes: Driver with an assigned vehicle: assignedVehicle set, availableVehicles empty (AC-27.1). Without an assignment, the Driver can choose any Company vehicle except those marked Disposed or Out of service (AC-27.1a). This includes vehicles Under repair and Under maintenance. Office roles get the same list. lastOdometerOut is the highest reading on the vehicle's checklists, the value a new odometer in may not go below (AC-27.4). openChecklist is the Driver's own Open checklist; null for office roles.
- Response 200:
```json
{
  "data": {
    "assignedVehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "…",
      "model": "…",
      "lastOdometerOut": "48231.5"
    },
    "availableVehicles": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "…",
        "model": "…",
        "lastOdometerOut": "48231.5"
      }
    ],
    "openChecklist": null
  }
}
```
- Errors: 401, 403
- Stories: AC-27.1, AC-27.1a, AC-27.3

#### `GET /checklists`: List checklists
- Permission: `read Checklist`
- Query: `vehicleId`, `driverId`, `status`, `hasIssues`, `overdue`, `page`, `pageSize`, `sort`, `from`, `to`
- Notes: Drivers see only their own. from/to filter startedAt. hasIssues filters flagged checklists (AC-29.1). overdue=true means Open and started more than 24 hours ago. Sort: startedAt:desc (default).
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "vehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "driver": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "startedAt": "2026-11-24T01:30:00.000Z",
      "status": "OPEN",
      "isOverdue": false,
      "hasIssues": false,
      "origin": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "destination": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "odometerIn": "48231.5",
      "odometerOut": "48302.0",
      "distance": "70.5"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: AC-29.1, AC-30.2

#### `POST /checklists`: File a pre-trip checklist
- Permission: `create Checklist` · Headers: `Idempotency-Key` (optional)
- Notes: 422 VEHICLE_NOT_COMPANY for a Personal vehicle (BR-07a), CHECKLIST_OPEN_EXISTS (the vehicle or the driver already has an open checklist; details[0].field is openChecklistId and its message the open checklist id, only when the caller can read that checklist; a Driver refused by another driver's open checklist gets no details and a message to ask the motorpool to complete it), ODOMETER_BELOW_PREVIOUS (below the highest checklist reading for the vehicle; the message shows it), VEHICLE_NOT_ALLOWED_FOR_DRIVER (a driver with a current assignment files only for that vehicle; otherwise only eligible vehicles), FILE_CATEGORY_MISMATCH. Office roles must send driverId (400 without it; 422 INACTIVE_REFERENCE for an inactive driver). capturedAt, when sent, is the trip start in place of startedAt; 422 CAPTURED_AT_OUT_OF_RANGE for one in the future (over 5 minutes) or more than 7 days old (BR-39).
- Request:
```json
{
  "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "startedAt": "2026-11-24T01:30:00.000Z",
  "originSiteId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "destinationSiteId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "odometerIn": "48231.5",
  "odometerInPhotoId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "inspection": {
    "brakes": "GOOD",
    "lights": "GOOD",
    "oil": "GOOD",
    "water": "GOOD",
    "battery": "GOOD",
    "air": "GOOD",
    "gas": "GOOD",
    "engine": "GOOD",
    "tires": "GOOD",
    "tools": "GOOD",
    "self": "GOOD"
  },
  "tools": [
    {
      "name": "Calapan",
      "quantity": 1,
      "condition": "GOOD",
      "notes": "…"
    }
  ],
  "remarks": "All good",
  "comments": null
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "startedAt": "2026-11-24T01:30:00.000Z",
    "origin": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "destination": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "status": "OPEN",
    "isOverdue": false,
    "odometerIn": "48231.5",
    "odometerInPhoto": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "odometerOut": "48302.0",
    "odometerOutPhoto": null,
    "distance": "70.5",
    "completedAt": null,
    "inspection": {
      "brakes": "GOOD",
      "lights": "GOOD",
      "oil": "GOOD",
      "water": "GOOD",
      "battery": "GOOD",
      "air": "GOOD",
      "gas": "GOOD",
      "engine": "GOOD",
      "tires": "GOOD",
      "tools": "GOOD",
      "self": "GOOD"
    },
    "hasIssues": false,
    "tools": [
      {
        "lineNo": 1,
        "name": "Tire wrench",
        "quantity": 1,
        "condition": "GOOD",
        "notes": "…"
      }
    ],
    "remarks": "All good",
    "comments": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "jobOrderIds": [
      "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
    ],
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 422
- Stories: US-27

#### `GET /checklists/{checklistId}`: Get a checklist
- Permission: `read Checklist`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "startedAt": "2026-11-24T01:30:00.000Z",
    "origin": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "destination": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "status": "OPEN",
    "isOverdue": false,
    "odometerIn": "48231.5",
    "odometerInPhoto": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "odometerOut": "48302.0",
    "odometerOutPhoto": null,
    "distance": "70.5",
    "completedAt": null,
    "inspection": {
      "brakes": "GOOD",
      "lights": "GOOD",
      "oil": "GOOD",
      "water": "GOOD",
      "battery": "GOOD",
      "air": "GOOD",
      "gas": "GOOD",
      "engine": "GOOD",
      "tires": "GOOD",
      "tools": "GOOD",
      "self": "GOOD"
    },
    "hasIssues": false,
    "tools": [
      {
        "lineNo": 1,
        "name": "Tire wrench",
        "quantity": 1,
        "condition": "GOOD",
        "notes": "…"
      }
    ],
    "remarks": "All good",
    "comments": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "jobOrderIds": [
      "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
    ],
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404
- Stories: US-27, US-30

#### `PATCH /checklists/{checklistId}`: Edit a checklist
- Permission: `update Checklist`
- Notes: 403 for a Driver on a Completed checklist. A changed reading keeps its photo unless a new odometer photo id is sent, which replaces it. 422 ODOMETER_BELOW_PREVIOUS (odometer in below the highest reading of the vehicle's checklists started earlier), ODOMETER_ABOVE_NEXT (a raised reading above the odometer in of a trip started later; shows that reading and trip), ODOMETER_OUT_BELOW_IN, TRIP_DISTANCE_TOO_HIGH (a changed reading makes the trip over 10,000 km; can't be confirmed), CONFIRMATION_REQUIRED (TRIP_DISTANCE_HIGH over 1,000 km), FILE_CATEGORY_MISMATCH (a new photo must be an unused odometer photo). odometerOut and odometerOutPhotoId change only on a Completed checklist; on an Open one they return 400 (use complete). inspection replaces all 11 items and recalculates hasIssues; tools replaces the list.
- Request:
```json
{
  "startedAt": "2026-11-24T01:30:00.000Z",
  "originSiteId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "destinationSiteId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "odometerIn": "48231.5",
  "odometerInPhotoId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "odometerOut": "48302.0",
  "odometerOutPhotoId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "inspection": {
    "brakes": "GOOD",
    "lights": "GOOD",
    "oil": "GOOD",
    "water": "GOOD",
    "battery": "GOOD",
    "air": "GOOD",
    "gas": "GOOD",
    "engine": "GOOD",
    "tires": "GOOD",
    "tools": "GOOD",
    "self": "GOOD"
  },
  "tools": [
    {
      "name": "Calapan",
      "quantity": 1,
      "condition": "GOOD",
      "notes": "…"
    }
  ],
  "remarks": "All good",
  "comments": null,
  "confirmWarnings": [
    "ODOMETER_JUMP"
  ]
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "startedAt": "2026-11-24T01:30:00.000Z",
    "origin": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "destination": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "status": "OPEN",
    "isOverdue": false,
    "odometerIn": "48231.5",
    "odometerInPhoto": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "odometerOut": "48302.0",
    "odometerOutPhoto": null,
    "distance": "70.5",
    "completedAt": null,
    "inspection": {
      "brakes": "GOOD",
      "lights": "GOOD",
      "oil": "GOOD",
      "water": "GOOD",
      "battery": "GOOD",
      "air": "GOOD",
      "gas": "GOOD",
      "engine": "GOOD",
      "tires": "GOOD",
      "tools": "GOOD",
      "self": "GOOD"
    },
    "hasIssues": false,
    "tools": [
      {
        "lineNo": 1,
        "name": "Tire wrench",
        "quantity": 1,
        "condition": "GOOD",
        "notes": "…"
      }
    ],
    "remarks": "All good",
    "comments": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "jobOrderIds": [
      "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
    ],
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-30.1, AC-30.3, AC-30.4

#### `POST /checklists/{checklistId}/complete`: Record odometer out
- Permission: `update Checklist` · Headers: `Idempotency-Key` (optional)
- Notes: 422 CHECKLIST_COMPLETED (Drivers too), ODOMETER_OUT_BELOW_IN, TRIP_DISTANCE_TOO_HIGH (over 10,000 km; can't be confirmed), CONFIRMATION_REQUIRED (TRIP_DISTANCE_HIGH when the distance is over 1,000 km), FILE_CATEGORY_MISMATCH. Sets distance = odometerOut − odometerIn (BR-29) and completedAt (capturedAt when sent). 422 CAPTURED_AT_OUT_OF_RANGE for a capturedAt in the future (over 5 minutes), more than 7 days old, or before startedAt (BR-39). Idempotency-Key: a repeat returns the first response (AC-42.5).
- Request:
```json
{
  "odometerOut": "48302.0",
  "odometerOutPhotoId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "confirmWarnings": [
    "ODOMETER_JUMP"
  ]
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "startedAt": "2026-11-24T01:30:00.000Z",
    "origin": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "destination": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "status": "OPEN",
    "isOverdue": false,
    "odometerIn": "48231.5",
    "odometerInPhoto": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "odometerOut": "48302.0",
    "odometerOutPhoto": null,
    "distance": "70.5",
    "completedAt": null,
    "inspection": {
      "brakes": "GOOD",
      "lights": "GOOD",
      "oil": "GOOD",
      "water": "GOOD",
      "battery": "GOOD",
      "air": "GOOD",
      "gas": "GOOD",
      "engine": "GOOD",
      "tires": "GOOD",
      "tools": "GOOD",
      "self": "GOOD"
    },
    "hasIssues": false,
    "tools": [
      {
        "lineNo": 1,
        "name": "Tire wrench",
        "quantity": 1,
        "condition": "GOOD",
        "notes": "…"
      }
    ],
    "remarks": "All good",
    "comments": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "jobOrderIds": [
      "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
    ],
    "allowedActions": [
      "update"
    ],
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: US-28

### CarWashes

#### `GET /car-washes/vehicle-options`

- Permission `create CarWash`
- Query parameters `q`, `page`, and `pageSize`. Search by plate, brand, or model. Results are ordered by plate number, then ID.
- Returns Company vehicles eligible for a wash, excluding Disposed vehicles. Each option contains only the vehicle ID, plate number, brand, and model.
- Response 200

```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 1, "totalPages": 1 }
}
```

- Errors 400, 401, 403
- Covers AC-31.1 and AC-32.1.
Car washes (F9).

#### `GET /car-washes`: List car washes
- Permission: `read CarWash`
- Query: `vehicleId`, `driverId`, `page`, `pageSize`, `sort`, `from`, `to`
- Notes: Drivers see only their own. Sort: washDate:desc (default).
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "vehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "driver": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "washDate": "2026-11-24",
      "location": "Calapan Shell",
      "notes": "…",
      "photo": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "category": "LICENSE_IMAGE",
        "originalName": "or-cr-2026.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 482133,
        "hasThumbnail": true
      },
      "createdBy": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: AC-31.2, AC-32.1

#### `POST /car-washes`: Record a car wash
- Permission: `create CarWash` · Headers: `Idempotency-Key` (optional)
- Notes: 422 VEHICLE_NOT_COMPANY, VEHICLE_DISPOSED, DRIVER_INACTIVE, FILE_CATEGORY_MISMATCH. Drivers always record for themselves (a sent driverId is ignored); office roles must send driverId (400 without it). The vehicle is any Company vehicle that is not Disposed. The photo is an unused CAR_WASH_PHOTO the caller uploaded. capturedAt, when sent, sets washDate to its Asia/Manila date; 422 CAPTURED_AT_OUT_OF_RANGE for one in the future (over 5 minutes) or more than 7 days old (BR-39).
- Request:
```json
{
  "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "washDate": "2026-11-24",
  "location": "Calapan Shell",
  "notes": "…",
  "photoFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "washDate": "2026-11-24",
    "location": "Calapan Shell",
    "notes": "…",
    "photo": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 422
- Stories: US-31, US-32

#### `GET /car-washes/{carWashId}`: Get a car wash
- Permission: `read CarWash`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "washDate": "2026-11-24",
    "location": "Calapan Shell",
    "notes": "…",
    "photo": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 401, 403, 404
- Stories: US-31

#### `PATCH /car-washes/{carWashId}`: Edit a car wash
- Permission: `update CarWash`
- Notes: The same rules as create apply to a changed vehicle, driver, or photo; the current driver may stay after being deactivated. Drivers edit only their own records, and a sent driverId is ignored for them. No delete (BR-30).
- Request:
```json
{
  "vehicleId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "driverId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "washDate": "2026-11-24",
  "location": "Calapan Shell",
  "notes": "…",
  "photoFileId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "driver": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "washDate": "2026-11-24",
    "location": "Calapan Shell",
    "notes": "…",
    "photo": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "category": "LICENSE_IMAGE",
      "originalName": "or-cr-2026.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 482133,
      "hasThumbnail": true
    },
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: AC-32.1, BR-30

### SpareParts
Spare parts and the stock ledger (F10).

#### `GET /spare-parts`: List spare parts
- Permission: `read SparePart`
- Query: `lowStock`, `isActive`, `defaultVendorId`, `page`, `pageSize`, `sort`, `q`
- Notes: q searches code and name. Sort: name (default), code, currentStock.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "code": "SP-00012",
      "name": "Brake pad set (L300)",
      "unit": "PIECES",
      "source": "IN_HOUSE",
      "condition": "NEW",
      "minimumStock": "4.00",
      "currentStock": "10.00",
      "isLowStock": false,
      "lastUnitPrice": {
        "amount": "1250.00",
        "currency": "PHP"
      },
      "defaultVendor": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Motorpool"
      },
      "remarks": "All good",
      "isActive": true,
      "createdAt": "2026-11-24T01:30:00.000Z",
      "updatedAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: AC-35.1

#### `POST /spare-parts`: Add a part
- Permission: `create SparePart`
- Request:
```json
{
  "name": "Calapan",
  "unit": "PIECES",
  "source": "IN_HOUSE",
  "condition": "NEW",
  "minimumStock": "4.00",
  "defaultVendorId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "remarks": "All good"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "code": "SP-00012",
    "name": "Brake pad set (L300)",
    "unit": "PIECES",
    "source": "IN_HOUSE",
    "condition": "NEW",
    "minimumStock": "4.00",
    "currentStock": "10.00",
    "isLowStock": false,
    "lastUnitPrice": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "defaultVendor": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "remarks": "All good",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 422
- Stories: US-33

#### `GET /spare-parts/{sparePartId}`: Get a part
- Permission: `read SparePart`
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "code": "SP-00012",
    "name": "Brake pad set (L300)",
    "unit": "PIECES",
    "source": "IN_HOUSE",
    "condition": "NEW",
    "minimumStock": "4.00",
    "currentStock": "10.00",
    "isLowStock": false,
    "lastUnitPrice": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "defaultVendor": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "remarks": "All good",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: US-33, US-35

#### `PATCH /spare-parts/{sparePartId}`: Edit a part
- Permission: `update SparePart`
- Request:
```json
{
  "name": "Calapan",
  "unit": "PIECES",
  "source": "IN_HOUSE",
  "condition": "NEW",
  "minimumStock": "4.00",
  "defaultVendorId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "remarks": "All good",
  "isActive": true
}
```
- Response 200:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "code": "SP-00012",
    "name": "Brake pad set (L300)",
    "unit": "PIECES",
    "source": "IN_HOUSE",
    "condition": "NEW",
    "minimumStock": "4.00",
    "currentStock": "10.00",
    "isLowStock": false,
    "lastUnitPrice": {
      "amount": "1250.00",
      "currency": "PHP"
    },
    "defaultVendor": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Motorpool"
    },
    "remarks": "All good",
    "isActive": true,
    "createdAt": "2026-11-24T01:30:00.000Z",
    "updatedAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 422
- Stories: US-33
- Notes: 422 PART_UNIT_LOCKED when the part has stock movements and `unit` changes (AC-33.3), INACTIVE_REFERENCE.

#### `GET /spare-parts/{sparePartId}/history`: Change history
- Permission: `read SparePart (office roles)`
- Query: `page`, `pageSize`
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "action": "vehicle.updated",
      "actor": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "description": "Changed model from L300 to L300 FB",
      "changes": [
        {
          "field": "model",
          "from": "L300",
          "to": "L300 FB"
        }
      ],
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403, 404
- Stories: AC-40.3

#### `GET /stock-movements`: Stock ledger
- Permission: `read StockMovement`
- Query: `sparePartId`, `vehicleId`, `jobOrderId`, `type`, `page`, `pageSize`, `sort`, `from`, `to`
- Notes: Sort: createdAt:desc (default), movementDate.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "sparePart": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "code": "SP-00012",
        "name": "Calapan"
      },
      "type": "RECEIVED",
      "quantityChange": "-2.00",
      "stockAfter": "8.00",
      "movementDate": "2026-11-24",
      "unitPrice": null,
      "vendor": null,
      "vehicle": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "plateNumber": "NBC 1234",
        "brand": "Mitsubishi",
        "model": "L300"
      },
      "jobOrder": null,
      "reference": "…",
      "reason": null,
      "createdBy": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: AC-35.2, AC-35.3

#### `POST /stock-movements`: Record stock received, issued, returned, or adjusted
- Permission: `create StockMovement` · Headers: `Idempotency-Key` (optional)
- Notes: 422 INSUFFICIENT_STOCK (shows available), RETURN_EXCEEDS_ISSUED, VEHICLE_NOT_COMPANY, VEHICLE_DISPOSED (issues only), PART_INACTIVE. Never drives stock below zero (AC-34.6). An optional job order must be open and match the selected vehicle.
- Request:
```json
{
  "type": "RECEIVED",
  "sparePartId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
  "quantity": "2.00",
  "unitPrice": "850.00",
  "vendorId": null,
  "movementDate": "2026-11-24",
  "reference": "…"
}
```
- Response 201:
```json
{
  "data": {
    "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
    "sparePart": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "code": "SP-00012",
      "name": "Calapan"
    },
    "type": "RECEIVED",
    "quantityChange": "-2.00",
    "stockAfter": "8.00",
    "movementDate": "2026-11-24",
    "unitPrice": null,
    "vendor": null,
    "vehicle": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "plateNumber": "NBC 1234",
      "brand": "Mitsubishi",
      "model": "L300"
    },
    "jobOrder": null,
    "reference": "…",
    "reason": null,
    "createdBy": {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "name": "Juan D. Cruz"
    },
    "createdAt": "2026-11-24T01:30:00.000Z"
  }
}
```
- Errors: 400, 401, 403, 404, 409 (idempotency request in progress), 422
- Stories: US-34

### Dashboard
Dashboard (F12).

#### `GET /dashboard`: Dashboard widgets
- Permission: `read Dashboard`
- Query: `from`, `to`
- Notes: Without dates, the range is the current Manila month. If one date is supplied, the other defaults to the corresponding boundary of that date's month. Fuel uses this date range. The other sections show current data.
- Partial failures: `sectionErrors` lists the keys for authorized sections that failed to load. Their values are null and the other sections remain available.
- Upcoming renewals and license expiries (each driver's current license, BR-41) are ordered by due date. Items beyond the configured reminder window have status `UPCOMING`. Recent activity for non-Admins includes only records their role can read.
- Response 200:
```json
{
  "data": {
    "from": "2026-11-24",
    "to": "2026-11-24",
    "fleet": {
      "byStatus": {
        "AVAILABLE": 0,
        "ASSIGNED": 0,
        "UNDER_REPAIR": 0,
        "UNDER_MAINTENANCE": 0,
        "OUT_OF_SERVICE": 0,
        "FOR_DISPOSAL": 0,
        "DISPOSED": 0
      },
      "total": 0
    },
    "compliance": {
      "counts": {
        "COMPLIANT": 0,
        "EXPIRING_SOON": 0,
        "EXPIRED": 0,
        "MISSING": 0
      },
      "upcoming": [
        {
          "kind": "REGISTRATION",
          "status": "EXPIRING_SOON",
          "dueDate": "2026-11-24",
          "daysLeft": 12,
          "vehicle": {
            "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
            "plateNumber": "NBC 1234",
            "brand": "Mitsubishi",
            "model": "L300"
          },
          "driver": {
            "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
            "name": "Juan D. Cruz"
          },
          "recordId": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10"
        }
      ]
    },
    "jobOrders": {
      "awaitingApproval": 0,
      "awaitingMyApproval": 0,
      "inProgress": 0,
      "onHold": 0
    },
    "checklists": {
      "flagged": 0,
      "overdue": 0
    },
    "fuel": {
      "vehicles": {
        "liters": "1820.500",
        "spend": {
          "amount": "1250.00",
          "currency": "PHP"
        }
      },
      "containers": {
        "liters": "240.000",
        "spend": {
          "amount": "1250.00",
          "currency": "PHP"
        }
      },
      "averagePricePerLiter": {
        "amount": "1250.00",
        "currency": "PHP"
      },
      "fleetKmPerLiter": "8.10",
      "topVehicles": [
        {
          "vehicle": {
            "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
            "plateNumber": "NBC 1234",
            "brand": "Mitsubishi",
            "model": "L300"
          },
          "liters": "210.000",
          "spend": {
            "amount": "1250.00",
            "currency": "PHP"
          }
        }
      ]
    },
    "lowStockParts": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "code": "…",
        "name": "Calapan",
        "currentStock": "1.00",
        "minimumStock": "4.00"
      }
    ],
    "recentActivity": [
      {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "action": "vehicle.updated",
        "actor": {
          "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
          "name": "Juan D. Cruz"
        },
        "description": "Changed model from L300 to L300 FB",
        "changes": [
          {
            "field": "model",
            "from": "L300",
            "to": "L300 FB"
          }
        ],
        "createdAt": "2026-11-24T01:30:00.000Z"
      }
    ]
  }
}
```
- Errors: 400, 401, 403
- Stories: US-38

### Reports
Excel exports (F13).

#### `GET /reports/{reportType}`: Export a report as .xlsx
- Permission: `export Report (Maintenance Officers: job-orders, job-orders-with-materials, spare-parts, stock-ledger, checklists, car-washes)`
- Query: `vehicleId`, `from`, `to`
- Notes: Streamed. Filters are printed at the top of every sheet. Personal fields are masked except for Admin and Fleet Officer. A vehicle is required for the vehicle summary.
- Dates are inclusive Manila days. Operational records use the date of the purchase, request, stock movement, wash, assignment start, or trip start. Master lists use creation date. The compliance report filters by the displayed registration, insurance, or top load expiry, and shows Top load status and Top load expires columns (US-46). The vehicle summary keeps the selected vehicle and its current compliance as context and applies dates to its activity sheets.
- Returns 422 `REPORT_TOO_LARGE` when the workbook would exceed 50,000 data rows across its sheets.
- Response 200: file stream (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`)
- Errors: 400, 401, 403, 404, 422
- Stories: US-39

#### `GET /reports/{reportType}/preview`

- Permission and query: same as `GET /reports/{reportType}`, including field masking and the vehicle requirement for a vehicle summary.
- Response 200: `{ "data": { "filters": { "from": null, "to": null, "vehicleId": null, "plateNumber": null }, "sheets": [{ "name": "Vehicles", "headers": ["Plate number"], "rows": [], "hasMore": false }] } }`. The sheet example illustrates the response shape.
- Worksheet order, headings, and row order follow Excel. Each worksheet includes up to 20 matching rows and sets `hasMore` if more rows match. Cell values are strings, numbers, booleans, or null.
- Cache: `Cache-Control: no-store`. Preview requests do not create export audit entries.
- Errors: 400, 401, 403, 404.
- Stories: US-39 (AC-39.5 and AC-39.6).

### Audit
Audit trail (F14).

#### `GET /audit-logs`: Audit log
- Permission: `read AuditLog`
- Query: `actorId`, `entityType`, `entityId`, `action`, `page`, `pageSize`, `sort`, `from`, `to`
- Notes: Sort: createdAt:desc (fixed). Date filters include the whole Manila day.
- Response 200:
```json
{
  "data": [
    {
      "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
      "action": "job_order.approved",
      "entityType": "JobOrder",
      "entityId": null,
      "actor": {
        "id": "6f1c2a7e-4b1d-4c8e-9a51-0d2f6b3c9e10",
        "name": "Juan D. Cruz"
      },
      "changes": {},
      "metadata": null,
      "requestId": "…",
      "createdAt": "2026-11-24T01:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 134,
    "totalPages": 7
  }
}
```
- Errors: 400, 401, 403
- Stories: US-40

### Health
Health checks.

The health routes use the `/api` base URL.

#### `GET /health/live`: Liveness
- Permission: `public`
- Response 200: `{ "status": "ok" }`
- Stories: NFR-05

#### `GET /health/ready`: Readiness (database and uploads volume)
- Permission: `public`
- Response 200: `{ "status": "ok" }`
- Errors: 503
- Stories: NFR-05

## 4. Error codes
| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_FAILED` | 400 | Invalid input; `details` lists fields (includes bad date ranges and password rule failures) |
| `UNAUTHENTICATED` | 401 | No valid session |
| `INVALID_CREDENTIALS` | 401 | Unknown username or wrong password (same message for both) |
| `ACCOUNT_INACTIVE` | 401 | The account is inactive |
| `FORBIDDEN` | 403 | Not allowed; CASL's reason in `message` (e.g. "Another approver must approve this job order") |
| `PASSWORD_CHANGE_REQUIRED` | 403 | Temporary password must be changed first (BR-03) |
| `CSRF_TOKEN_INVALID` | 403 | Missing or wrong `X-CSRF-Token` |
| `NOT_FOUND` | 404 | Not found or not visible to the caller |
| `CONFLICT` | 409 | Duplicate value (username, plate number, license number, vendor or lookup name, JO number) |
| `JOB_ORDER_STATE_CHANGED` | 409 | Someone else changed the job order's status first (AC-20.3), or it was edited after the approver opened it (AC-20.6) |
| `ASSIGNMENT_CHANGED` | 409 | The driver's or vehicle's assignment changed since the form opened (AC-26.4) |
| `CONFIRMATION_REQUIRED` | 422 | A warning needs the user's confirmation; resend with `confirmWarnings` |
| `WRONG_CURRENT_PASSWORD` | 422 | Current password doesn't match |
| `LAST_ADMIN` | 422 | Can't deactivate or demote the last active Admin (BR-01) |
| `DRIVER_LINK_REQUIRED` | 422 | A Driver user must link a driver record (AC-03.3) |
| `DRIVER_ALREADY_LINKED` | 422 | That driver record is linked to another user |
| `APPROVER_NOT_ALLOWED_FOR_DRIVER` | 422 | Drivers can't have the approval permission (BR-04) |
| `LOOKUP_TYPE_MISMATCH` | 422 | A referenced lookup value has the wrong type |
| `INACTIVE_REFERENCE` | 422 | A referenced lookup, vendor, mechanic, driver, or part is inactive |
| `FILE_TOO_LARGE` | 422 | Over the category's size limit |
| `FILE_TYPE_NOT_ALLOWED` | 422 | The file's real type isn't allowed for the category |
| `FILE_CATEGORY_MISMATCH` | 422 | The file is unavailable for attachment, has the wrong category, or lacks the matching compliance type |
| `VEHICLE_NOT_COMPANY` | 422 | The action needs a Company vehicle (BR-07a, BR-11, BR-18) |
| `VEHICLE_DISPOSED` | 422 | The vehicle is Disposed (AC-07.5) |
| `VEHICLE_HAS_OPEN_WORK` | 422 | Can't dispose a vehicle with a current driver, open job order, or open trip |
| `PERIOD_OVERLAP` | 422 | The period overlaps another active period (AC-09.3) |
| `PERIOD_VOIDED` | 422 | The period is voided and can't change |
| `TOP_LOAD_NOT_APPLICABLE` | 422 | A new top load period for a vehicle without Has top load (BR-40) |
| `DRIVER_INACTIVE` | 422 | The driver is inactive |
| `DRIVER_ACTIVE` | 422 | Only inactive drivers can be anonymized |
| `DRIVER_ANONYMIZED` | 422 | An anonymized driver can't be reactivated or have license entries changed |
| `LICENSE_NOT_LATER` | 422 | A renewal's expiry isn't after the current license's expiry, which the message shows (AC-47.2) |
| `LICENSE_VOIDED` | 422 | The license entry is voided and can't change |
| `LAST_LICENSE` | 422 | Can't void a driver's only license entry that isn't voided (BR-41) |
| `LICENSE_BEFORE_ISSUE` | 422 | The license that would be current doesn't expire after the driver's issue date (AC-25.3) |
| `VEHICLE_ALREADY_ASSIGNED` | 422 | The vehicle has another current driver |
| `ODOMETER_BELOW_PREVIOUS` | 422 | Reading is below the previous reading for that vehicle (AC-14.3, AC-27.4) |
| `ODOMETER_ABOVE_NEXT` | 422 | A back-dated fuel reading is above the next entry's reading for that vehicle, or a corrected trip reading is above a later trip's odometer in (AC-30.4) |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | A request with the same Idempotency-Key is still running, or was cut off less than 2 minutes ago |
| `IDEMPOTENCY_KEY_REUSED` | 422 | The Idempotency-Key was already used for another endpoint or for different data |
| `ODOMETER_OUT_BELOW_IN` | 422 | Odometer out is below odometer in (AC-28.2) |
| `TRIP_DISTANCE_TOO_HIGH` | 422 | The trip is over 10,000 km; it can't be confirmed (AC-28.4, BR-42) |
| `PHOTO_REQUIRED_FOR_READING` | 422 | Removed (#338): a changed odometer reading no longer needs a new photo |
| `INVALID_TRANSITION` | 422 | The lifecycle doesn't allow that move (AC-21.4) |
| `JOB_ORDER_INCOMPLETE` | 422 | Missing fields needed to submit |
| `JOB_ORDER_LOCKED` | 422 | Completed or Cancelled job orders can't change (BR-21) |
| `JO_NUMBER_LIMIT` | 422 | The next automatic JO number would pass 9999 for the year; enter a JO number instead (BR-19) |
| `INSUFFICIENT_STOCK` | 422 | Not enough stock; `details` lists parts and available quantity |
| `RETURN_EXCEEDS_ISSUED` | 422 | Returning more than was issued to that vehicle (AC-34.4) |
| `PART_INACTIVE` | 422 | The part is inactive |
| `PART_UNIT_LOCKED` | 422 | The part has stock movements, so its unit can't change (AC-33.3) |
| `CHECKLIST_OPEN_EXISTS` | 422 | The vehicle (BR-27) or the driver (BR-45) already has an open checklist |
| `CHECKLIST_COMPLETED` | 422 | The checklist is already completed |
| `CAPTURED_AT_OUT_OF_RANGE` | 422 | capturedAt is in the future (over 5 minutes), more than 7 days old, or before the trip start (BR-39) |
| `VEHICLE_NOT_ALLOWED_FOR_DRIVER` | 422 | The driver may not file for that vehicle (AC-27.1, AC-27.1a) |
| `REPORT_TOO_LARGE` | 422 | Over 50,000 rows; narrow the date range (AC-39.3) |
| `RATE_LIMITED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unexpected error |
| `NOT_READY` | 503 | Readiness check failed |

## 5. Webhooks and callbacks
None. The only outbound integration is SMTP email (tech design §6).

## 6. Open questions
None.

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-26 | First draft |
| 0.2 | 2026-12-11 | Health endpoints use the /api base path (#3). |
| 0.2 | 2026-12-11 | Record the login Origin check, session cookie rotation on password change, and trusted proxy setting (#9). |
| 0.2 | 2026-12-11 | Document user validation, password reset limits, and the Users module and its dependencies (#16). |
| 0.2 | 2026-12-11 | Document lookup uniqueness, ordering, settings validation, and shared lookup reference checks (#18). |
| 0.2 | 2026-12-11 | Document vehicle list filters, ownership, plate conflicts, history permission, and database constraints (#20). |
| 0.2 | 2026-12-11 | Define compliance status priority, period overlap and constraints, list behavior, and initial periods (#22). |
| 0.2 | 2026-12-11 | Document user email and eligibility for the reminder digest, with the reminder API, mail module, and schedule (#24). |
| 0.2 | 2026-12-11 | Document driver search and masking, license anonymization, and the driver link constraints (#26). |
| 0.2 | 2026-12-11 | Document assignment concurrency, transfer and release notes, and database constraints (#28). |
| 0.2 | 2026-12-11 | Document fuel odometer rules, idempotency and retry responses, and fuel entry constraints (#30). |
| 0.2 | 2026-12-11 | Document the office vehicle summary, Manila date range defaults, and monthly fuel chart (#32). |
| 0.2 | 2026-12-11 | Document malformed UUID responses for vendor and mechanic details (#33). |
| 0.2 | 2026-12-11 | Document stock movement validation and the job order reference (#35). |
| 0.2 | 2026-12-11 | Document job order draft rules, checklist and stock links, odometer warnings, and linked issuance coverage (#37). |
| 0.2 | 2026-12-11 | Document job order transitions, approver counts, timeline, and paginated audit history (#38). |
| 0.2 | 2026-12-11 | Document receipt relations and actions, print overflow, and maintenance totals and coverage (#39). |
| 0.2 | 2026-12-11 | Document driver-link validation and the database constraint, plus the seeded sign-in and office redirect journey (#42). |
| 0.2 | 2026-12-11 | Document the checklist creation context, eligible vehicles, odometer comparison, and duplicate open trips (#43). |
| 0.2 | 2026-12-11 | Document checklist corrections, end trip validation, and flagged and overdue filters (#44). |
| 0.2 | 2026-12-11 | Document the checklist link on a job order, its foreign key and validation, and office checklist filters and actions (#46). |
| 0.2 | 2026-12-11 | Document car wash driver and photo rules and the Company vehicle rule for checklists (#47). |
| 0.2 | 2026-12-11 | Document searchable car wash vehicle options, My vehicle, and the driver car wash journey (#48). |
| 0.2 | 2026-12-11 | Document role-aware dashboard results, partial failures, Manila fuel dates, and upcoming expiries (#49). |
| 0.2 | 2026-12-11 | Document fleet workbook exports, date and vehicle filters, masking, and row limits (#51). |
| 0.2 | 2026-12-11 | Deliver six maintenance workbook exports with the permissions defined in the contract (#52). |
| 0.2 | 2026-12-11 | Document inclusive Manila audit log dates and the driver and spare part History tabs (#54). |
| 0.2 | 2026-12-11 | Document the report worksheet preview endpoint and test its samples and permissions (#159). |
| 0.2 | 2026-12-11 | Document capture-time validation and clock drift, end trip idempotency, the eight-day replay window, and coverage (#198). |
| 0.2 | 2026-12-11 | Allow an unknown driver license issue date and keep expiry required. |
| 0.3 | 2026-12-17 | Send the `CHECKLIST_OPEN_EXISTS` id only when the caller can read that checklist (#243). |
| 0.3 | 2026-12-17 | Add the optional JO number on create, `changeJobOrderNumber`, `JO_NUMBER_JUMP`, and `JO_NUMBER_LIMIT` (#254). |
| 0.3 | 2026-12-17 | Add `crDocumentFileId` and `crDocument` to compliance periods, with the OR and CR rules (#255). |
| 0.3 | 2026-12-17 | Require `complianceType` on compliance document uploads and match it to the period (#257). |
| 0.3 | 2026-12-18 | Include Company vehicles Under repair and Under maintenance in the checklist picker and eligibility rule for unassigned drivers (AC-27.1a, #270). |
| 0.4 | 2026-12-23 | Add top load compliance: `TOP_LOAD`, `NOT_APPLICABLE`, `topLoad` on compliance views and reminders, and `TOP_LOAD_NOT_APPLICABLE` (#292). |
| 0.4 | 2026-12-23 | Add the driver license endpoints and schemas, `LICENSE_NOT_LATER`, `LICENSE_VOIDED`, `LAST_LICENSE`, and `LICENSE_BEFORE_ISSUE`; `updateDriver` drops the license expiry and images (#298). |
| 0.5 | 2026-12-23 | Describe `GET /job-orders/{jobOrderId}/pdf` as a multi-page printout with the receipts appended; no contract change (#332). |
| 0.6 | 2026-12-28 | `updateChecklist` keeps the photo of a corrected reading; `PHOTO_REQUIRED_FOR_READING` is marked removed (#338). |
| 0.6 | 2026-12-28 | Add `TRIP_DISTANCE_TOO_HIGH` when a trip is completed or corrected to over 10,000 km (#359). |
| 0.6 | 2026-12-28 | Limit `reminderSendTime` to 00:00 through 18:00 (#363). |
| 0.6 | 2026-12-28 | Require `expectedUpdatedAt` on `POST /job-orders/{jobOrderId}/approve` and add `updatedAt` to job order list items (#364). |
| 0.6 | 2026-12-28 | The 403 on approve also covers a job order whose scope or cost the caller changed (#365). |
| 0.6 | 2026-12-28 | `updateChecklist` can return `ODOMETER_ABOVE_NEXT` (#367). |
| 0.6 | 2026-12-28 | `createJobOrder` accepts `Idempotency-Key` (#368). |
| 0.6 | 2026-12-28 | Describe when `IDEMPOTENCY_IN_PROGRESS` ends (#371). |
| 0.6 | 2026-12-28 | `GET /vehicles` with `compliance` leaves out Disposed vehicles (#374). |
| 0.6 | 2026-12-28 | Refuse a saved `Idempotency-Key` sent with different data, and add `PART_UNIT_LOCKED` (#380). |
| 0.6 | 2026-12-28 | Add the `FUEL_PRICE_UNUSUAL` and `FUEL_ABOVE_PO` confirmations (#381). |
| 0.6 | 2026-12-28 | `POST /job-orders/{jobOrderId}/complete` issues only the parts not already issued by hand (#382). |
| 0.6 | 2026-12-28 | Update the manual dates note for BR-43 and BR-44 (#383). |
| 0.6 | 2026-12-28 | `VEHICLE_HAS_OPEN_WORK` also covers an open trip (#384). |
| 0.6 | 2026-12-28 | `CHECKLIST_OPEN_EXISTS` also covers the driver's open checklist (#385). |
