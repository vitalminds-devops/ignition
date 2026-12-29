# Test plan: Ignition (Vehicle Management System)

> Status: Approved · Version 0.8 · Updated 2026-12-28 · Based on PRD v1.1, API spec v0.3 (contract 1.1.0), UI flows v0.5

## 1. Strategy
| Level | Tool | Scope | When it runs |
|---|---|---|---|
| Backend unit | Vitest | Pure rules and services with Prisma mocked: compliance status (BR-08), derived vehicle status (BR-07), km/L (BR-15), job order transition table, approval-reset fields, money and stock math, odometer rules, audit diff masking, digest builder, `AbilityFactory` permission matrix per role | Every commit, CI |
| Backend API | Vitest + Supertest + test PostgreSQL (`docker-compose.test.yml`) | Every endpoint in `openapi.yaml`: success, 400, 401, 403, 404, each business rule and domain error code; database constraints (partial unique indexes, exclusion constraint, CHECKs); concurrency cases | Before push, CI |
| Frontend unit | Vitest + Testing Library + MSW | Components and hooks with logic: forms (validation, API error mapping, confirm-warnings dialog, upload field), permission-aware navigation, badges, filter bars, money and date formatting | Every commit, CI |
| E2E | Playwright | 9 critical journeys (§5) on desktop Chromium, with driver journeys also on Pixel 7 (Chromium) and iPhone 14 (WebKit) viewports; axe accessibility checks on key flows | Before push when a flow changes, CI on PRs to `development`, staging after deploy |
| Full browser run | Playwright | The E2E suite on Chromium, Firefox, and WebKit | Weekly on `development`, and before each release |
| Load | k6 (Docker image, nothing installed in the apps) | NFR-01 targets on staging with seeded volume data | Once before go-live, then before releases that touch heavy queries |
| UAT | Manual script (§8) | Acceptance on staging by the dev plus one user per role (fleet office, motorpool, one or two drivers on their own phones); the dev signs off | Before `staging` → `main` |

Rules from `.claude/rules/testing.md` apply: factories and fake data, deterministic time (fake timers fixed to Asia/Manila dates), no real network or email (Mailpit in tests), and no `.skip` or `.only`.

## 2. Coverage matrix
Every acceptance criterion maps to a test case with the same number (AC-14.3 → TC-14.3). Levels list every level that covers it.

| AC | Story | Summary | Test case | Level |
|---|---|---|---|---|
| AC-01.1 | US-01 | they land on their role's home page: the dashboard for office roles, "My trips" for Drivers | TC-01.1 | API, E2E |
| AC-01.2 | US-01 | they see the same "Invalid username or password" message in both cases | TC-01.2 | API |
| AC-01.3 | US-01 | sign-in is refused with "Your account is inactive. Contact the administrator." | TC-01.3 | API |
| AC-01.4 | US-01 | their next action uses the new state, and a deactivated user is signed out | TC-01.4 | API |
| AC-01.5 | US-01 | further attempts are blocked for a while and the user is told to wait | TC-01.5 | API |
| AC-02.1 | US-02 | the changes are saved | TC-02.1 | API |
| AC-02.2 | US-02 | the change is refused with the reason | TC-02.2 | Unit, API |
| AC-02.3 | US-02 | they must set a new password before doing anything else | TC-02.3 | API, E2E |
| AC-03.1 | US-03 | the user is created as Active | TC-03.1 | API |
| AC-03.2 | US-03 | the save is refused with "Username already taken" | TC-03.2 | API |
| AC-03.3 | US-03 | they must be linked to exactly one driver record that isn't linked to another user | TC-03.3 | API, E2E |
| AC-03.4 | US-03 | they can't sign in, and their past records still show their name | TC-03.4 | API |
| AC-03.5 | US-03 | the change takes effect on that user's next action | TC-03.5 | Unit, API |
| AC-03.6 | US-03 | a new temporary password is set and BR-03 applies | TC-03.6 | API |
| AC-03.7 | US-03 | drivers linked to another user show as having a login and can't be picked; an empty list says to add the driver under Drivers first | TC-03.7 | Component |
| AC-03.8 | US-03 | the names are filled in from the picked driver record and stay editable | TC-03.8 | Component, E2E |
| AC-04.1 | US-04 | the vehicle is created with status Available | TC-04.1 | API |
| AC-04.2 | US-04 | it's created and appears only under Personal vehicles | TC-04.2 | API |
| AC-04.3 | US-04 | the save is refused with "Plate number already registered to {vehicle}" | TC-04.3 | API |
| AC-04.4 | US-04 | they're saved together with the vehicle, or nothing is saved | TC-04.4 | API, E2E |
| AC-05.1 | US-05 | the change is saved and recorded in the audit trail with before and after values | TC-05.1 | API |
| AC-05.2 | US-05 | the option isn't offered | TC-05.2 | FE unit |
| AC-06.1 | US-06 | it shows its details, current status, current driver, registration and insurance status with days left,… | TC-06.1 | API |
| AC-06.2 | US-06 | it shows liters, spend, distance, and km per liter for that range (BR-15) | TC-06.2 | Unit, API |
| AC-06.3 | US-06 | it shows each job order's number, type, status, and total cost, plus the vehicle's total maintenance cost… | TC-06.3 | API |
| AC-06.4 | US-06 | they see its details, compliance status, and their own recent trips, and nothing else | TC-06.4 | FE unit, API |
| AC-07.1 | US-07 | it reads "Under repair" or "Under maintenance", depending on the job order's service type | TC-07.1 | Unit, API |
| AC-07.2 | US-07 | it reads "Assigned" | TC-07.2 | Unit, API |
| AC-07.3 | US-07 | it reads "Available" | TC-07.3 | Unit, API |
| AC-07.4 | US-07 | that status overrides the derived one until they clear it | TC-07.4 | Unit, API |
| AC-07.5 | US-07 | it isn't offered | TC-07.5 | API |
| AC-07.6 | US-07 | it's refused until the trip ends | TC-07.6 | API |
| AC-08.1 | US-08 | the list updates and stays paginated | TC-08.1 | FE unit, API |
| AC-08.2 | US-08 | it shows a compliance badge: Compliant, Expiring soon, Expired, or Missing (BR-08) | TC-08.2 | FE unit |
| AC-08.3 | US-08 | up to 10 matching vehicles are listed and choosing one opens its profile | TC-08.3 | FE unit |
| AC-09.1 | US-09 | the period is saved and the vehicle's compliance updates | TC-09.1 | API, E2E |
| AC-09.2 | US-09 | the save is refused with "End date must be after the start date" | TC-09.2 | API |
| AC-09.3 | US-09 | the save is refused with the conflicting dates shown | TC-09.3 | API |
| AC-09.4 | US-09 | the save is refused with the reason | TC-09.4 | API |
| AC-09.5 | US-09 | a registration period needs the OR and the CR as two separate files; insurance keeps one document | TC-09.5 | API, FE unit, E2E |
| AC-10.1 | US-10 | it's saved and shown as Upcoming until it starts | TC-10.1 | API |
| AC-10.2 | US-10 | the vehicle isn't flagged as Expiring | TC-10.2 | Unit, API, E2E |
| AC-11.1 | US-11 | the change is saved, the old document is kept in the history, and the audit trail records the change | TC-11.1 | API |
| AC-11.2 | US-11 | it no longer counts toward compliance, stays visible in the history as Voided, and can't be edited | TC-11.2 | API |
| AC-12.1 | US-12 | it lists every active Company vehicle with registration, insurance, and top load status and days left, sorted by most… | TC-12.1 | Unit, API |
| AC-12.2 | US-12 | preview and download both enforce the owning record's access rules | TC-12.2 | API |
| AC-12.3 | US-12 | a PDF, JPG, or PNG previews in the Compliance dialog without starting a download | TC-12.3 | E2E |
| AC-12.4 | US-12 | the separate Download action saves the original using its original filename | TC-12.4 | E2E |
| AC-12.5 | US-12 | the OR and the CR each have their own labeled View and Download actions | TC-12.5 | FE unit |
| AC-13.1 | US-13 | a reminder count shows in the header and links to the "Expiring" page | TC-13.1 | FE unit, API |
| AC-13.2 | US-13 | every active Admin and Fleet Officer receives one email digest grouped by type, with days left and links… | TC-13.2 | Unit, API (job run against Mailpit) |
| AC-13.3 | US-13 | no email is sent | TC-13.3 | Unit, API (job run against Mailpit) |
| AC-13.4 | US-13 | the failure is logged and retried, and the in-app reminders still work | TC-13.4 | Unit, API (job run against Mailpit) |
| AC-13.5 | US-13 | only half-hour times from 00:00 to 18:00 are accepted | TC-13.5 | Unit, API, FE unit |
| AC-13.6 | US-13 | the next half-hour attempt takes over the interrupted run and sends the digest | TC-13.6 | API |
| AC-14.1 | US-14 | the entry is saved | TC-14.1 | API, E2E |
| AC-14.2 | US-14 | the odometer reading at fill-up is required | TC-14.2 | API |
| AC-14.3 | US-14 | the save is refused, and the previous reading and date are shown | TC-14.3 | API |
| AC-14.4 | US-14 | they're asked to confirm the reading before it's saved | TC-14.4 | Unit, API, E2E |
| AC-14.5 | US-14 | the save is refused | TC-14.5 | API |
| AC-14.6 | US-14 | its price per liter (actual amount ÷ liters) is shown | TC-14.6 | Unit, API |
| AC-14.7 | US-14 | they're asked to confirm a price below ₱30.00 or above ₱150.00 per liter | TC-14.7 | Unit, API |
| AC-14.8 | US-14 | they're asked to confirm an actual amount more than 10% above the PO amount | TC-14.8 | Unit, API |
| AC-15.1 | US-15 | it's saved, and the entry leaves the "Missing invoice" filter | TC-15.1 | API |
| AC-15.2 | US-15 | the change is saved and the audit trail records before and after values | TC-15.2 | API |
| AC-16.1 | US-16 | matching entries show with totals for liters and actual amount | TC-16.1 | API |
| AC-17.1 | US-17 | a Draft job order is created with the number `JO-{YYYY}-{NNNN}` for the year requested: the next one unless a sequence is entered | TC-17.1 | API |
| AC-17.2 | US-17 | each gets a different number without the user having to resubmit | TC-17.2 | API |
| AC-17.3 | US-17 | they're warned and asked to confirm | TC-17.3 | API |
| AC-17.4 | US-17 | an entered sequence numbers the job order for the year requested; blank assigns the next; a used sequence is refused | TC-17.4 | API, FE unit |
| AC-17.5 | US-17 | the sequence changes on any status for the year of the date requested, status and approval unchanged, audited; a used sequence is refused | TC-17.5 | API, FE unit |
| AC-17.6 | US-17 | automatic numbers continue after the highest number used that year | TC-17.6 | API |
| AC-17.7 | US-17 | one job order exists, and the user lands on it | TC-17.7b, TC-IDEM-01 | API, FE unit |
| AC-18.1 | US-18 | each line's total and the materials subtotal are computed. The total cost is materials plus other cost | TC-18.1 | Unit, FE unit, API |
| AC-18.2 | US-18 | the line takes the part's name, unit, and current unit price, and the line is linked to that part | TC-18.2 | FE unit, API |
| AC-18.3 | US-18 | all changes are saved together, or none are | TC-18.3 | API |
| AC-19.1 | US-19 | its status becomes For approval and the submitter and time are recorded | TC-19.1 | API, E2E |
| AC-19.2 | US-19 | users with the approval permission see it in their "Awaiting my approval" list and as a count in the header | TC-19.2 | FE unit, API |
| AC-20.1 | US-20 | it becomes Approved, the approver and time are recorded, and the vehicle shows Under repair or Under… | TC-20.1 | API, E2E |
| AC-20.2 | US-20 | it goes back to Draft and the note is shown on it | TC-20.2 | API |
| AC-20.3 | US-20 | only the first action takes effect, and the second approver sees "This job order was already… | TC-20.3 | API |
| AC-20.4 | US-20 | approval is refused with "Another approver must approve this job order" (BR-20) | TC-20.4 | Unit, API |
| AC-20.5 | US-20 | approve and return aren't available and are refused on the server | TC-20.5 | Unit, API |
| AC-20.6 | US-20 | approval is refused, it stays For approval, and they are asked to review the latest version | TC-20.6 | API, Component |
| AC-20.7 | US-20 | whoever changed the scope or cost while For approval, and the submitter, can't approve; someone else can | TC-20.7 | Unit, API |
| AC-21.1 | US-21 | it becomes In progress and the start date is recorded (default today) | TC-21.1 | API, E2E |
| AC-21.2 | US-21 | it becomes On hold. When they resume, it returns to In progress | TC-21.2 | API |
| AC-21.3 | US-21 | it becomes Completed, the completing user is recorded, and it's locked against edits | TC-21.3 | API, E2E |
| AC-21.4 | US-21 | it's refused | TC-21.4 | Unit, API |
| AC-21.5 | US-21 | it returns to approval: Approved goes to Draft, and In progress or On hold goes to For approval. The user… | TC-21.5 | Unit, API |
| AC-21.6 | US-21 | the approval stays | TC-21.6 | Unit, API |
| AC-21.7 | US-21 | it becomes Cancelled and is locked | TC-21.7 | API |
| AC-22.1 | US-22 | all of them are attached, or none are if any file fails | TC-22.1 | API, E2E |
| AC-22.2 | US-22 | authorized users can preview and download receipts separately | TC-22.2 | API, Component, E2E |
| AC-22.3 | US-22 | it's removed and the removal is audited. Receipts on Completed job orders can't be removed | TC-22.3 | API |
| AC-23.1 | US-23 | they get an A4 job order form in titled sections with the details, materials, totals, approval, and a status stamp | TC-23.1 | API |
| AC-23.2 | US-23 | every page has the header and the Page X of Y footer; the first page has the QR code | TC-23.2 | Unit, API |
| AC-23.3 | US-23 | long job orders continue onto more pages with nothing cut off and page subtotals | TC-23.3 | Unit, API |
| AC-23.4 | US-23 | vehicle details, form-matching materials, cost summary with amount in words, and notes | TC-23.4 | Unit |
| AC-23.5 | US-23 | five signature lines with dates and designations | TC-23.5 | Unit |
| AC-23.6 | US-23 | receipts follow the form in upload order, one per page | TC-23.6 | API |
| AC-24.1 | US-24 | matching job orders show with their total cost | TC-24.1 | FE unit, API |
| AC-25.1 | US-25 | the driver is created as Active | TC-25.1 | API |
| AC-25.2 | US-25 | the save is refused | TC-25.2 | API |
| AC-25.3 | US-25 | the save is refused | TC-25.3 | API |
| AC-25.4 | US-25 | Admins and Fleet Officers can preview and download each side separately | TC-25.4 | Unit, API, Component, E2E |
| AC-25.5 | US-25 | their current assignment ends automatically, recorded as ended by the officer with reason "Driver… | TC-25.5 | API |
| AC-25.6 | US-25 | Admins and Fleet Officers see whether the driver has a login; Admins can Create login with the driver picked | TC-25.6 | Component, E2E |
| AC-26.1 | US-26 | the assignment starts now and records who made it | TC-26.1 | API, E2E |
| AC-26.2 | US-26 | the old assignment ends and the new one starts in one step | TC-26.2 | API, E2E |
| AC-26.3 | US-26 | it ends and records who ended it and when | TC-26.3 | API, E2E |
| AC-26.4 | US-26 | the save is refused with "This assignment changed. Refresh and try again." | TC-26.4 | API |
| AC-26.5 | US-26 | they're warned and must confirm | TC-26.5 | API |
| AC-26.6 | US-26 | it lists every assignment with driver, vehicle, start, end, and who assigned and ended it, filterable by… | TC-26.6 | API |
| AC-27.1 | US-27 | that vehicle and the current date and time are filled in, and the vehicle can't be changed | TC-27.1 | API |
| AC-27.1a | US-27 | they pick from Company vehicles that aren't Disposed or Out of service, including vehicles Under repair or Under maintenance | TC-27.1a | API |
| AC-27.2 | US-27 | the checklist is saved as Open | TC-27.2 | API, E2E |
| AC-27.3 | US-27 | it's refused with a link to complete the open one; another driver's open checklist gives a Driver no link | TC-27.3 | API, FE unit |
| AC-27.4 | US-27 | the save is refused, and the last reading is shown | TC-27.4 | API |
| AC-27.5 | US-27 | it's refused with the open trip's plate and a link to it, also for trips the motorpool files | TC-27.5 | API, FE unit |
| AC-28.1 | US-28 | the checklist becomes Completed and the distance (out minus in) is shown | TC-28.1 | API, E2E |
| AC-28.2 | US-28 | the save is refused | TC-28.2 | API |
| AC-28.3 | US-28 | I'm asked to confirm the reading | TC-28.3 | Unit, API |
| AC-28.4 | US-28 | the save is refused and can't be confirmed | TC-28.4 | Unit, API, FE unit |
| AC-29.1 | US-29 | it's flagged in the checklist list, on the vehicle profile, and on the dashboard | TC-29.1 | Unit, API |
| AC-29.2 | US-29 | the job order starts as a Draft with the vehicle, driver, odometer, and the flagged items as the… | TC-29.2 | API |
| AC-30.1 | US-30 | the change is saved and audited. A changed odometer reading keeps its photo unless a new one is added | TC-30.1 | API, FE unit |
| AC-30.2 | US-30 | they see only checklists where they are the driver | TC-30.2 | Unit, API |
| AC-30.3 | US-30 | it's refused. They can edit their own Open checklist | TC-30.3 | Unit, API |
| AC-30.4 | US-30 | the save is refused, and the later trip's start and reading are shown | TC-30.4 | API |
| AC-31.1 | US-31 | the record is saved with the driver set to them | TC-31.1, TC-31.1a | API, E2E |
| AC-31.2 | US-31 | they see only their own | TC-31.2 | API |
| AC-32.1 | US-32 | matching records show, and they can create or edit records for any active driver | TC-32.1, TC-31.1a | API |
| AC-33.1 | US-33 | the part is created with a generated code `SP-{NNNNN}` and zero stock | TC-33.1 | API |
| AC-33.2 | US-33 | their codes never collide | TC-33.2 | API |
| AC-33.3 | US-33 | changing the unit of a part with stock movements is refused | TC-33.3 | API |
| AC-34.1 | US-34 | stock goes up and a ledger entry is added | TC-34.1 | API |
| AC-34.2 | US-34 | stock goes down and a ledger entry records the vehicle, job order, user, and date | TC-34.2 | API |
| AC-34.3 | US-34 | it's refused, and the available stock is shown | TC-34.3 | API |
| AC-34.4 | US-34 | stock goes up, up to the quantity issued to that vehicle and not yet returned | TC-34.4 | API |
| AC-34.5 | US-34 | stock is corrected and the adjustment shows in the ledger | TC-34.5 | API |
| AC-34.6 | US-34 | stock never goes below zero | TC-34.6 | API |
| AC-35.1 | US-35 | each part shows current stock, and parts at or below minimum stock are flagged "Low stock" | TC-35.1 | API |
| AC-35.2 | US-35 | every movement shows type, quantity, stock after the movement, vehicle or vendor, job order, user, and date | TC-35.2 | API |
| AC-35.3 | US-35 | its parts tab lists every issue and return for that vehicle | TC-35.3 | API |
| AC-36.1 | US-36 | the vendor is created with a generated code. Saving an unchanged vendor never fails the uniqueness check | TC-36.1 | API |
| AC-36.2 | US-36 | the mechanic is created | TC-36.2 | API |
| AC-36.3 | US-36 | they're no longer offered on forms but stay on past records | TC-36.3 | API |
| AC-37.1 | US-37 | forms offer only active entries and past records keep their values | TC-37.1 | API |
| AC-37.2 | US-37 | it's refused | TC-37.2 | API |
| AC-38.1 | US-38 | it shows Company vehicle counts by status (Available, Assigned, Under repair, Under maintenance, Out of… | TC-38.1 | API |
| AC-38.2 | US-38 | it shows compliance counts (Compliant, Expiring soon, Expired, Missing) and the next 10 renewals and… | TC-38.2 | API |
| AC-38.3 | US-38 | it shows job orders awaiting approval, In progress, and On hold, and checklists flagged with problems or… | TC-38.3 | API |
| AC-38.4 | US-38 | it shows fuel liters and spend for vehicles and for containers, average price per liter, the top 10… | TC-38.4 | API |
| AC-38.5 | US-38 | it shows parts at low stock and the 10 latest audit entries in plain words | TC-38.5 | API |
| AC-38.6 | US-38 | "Awaiting my approval" appears at the top | TC-38.6 | FE unit, API |
| AC-39.1 | US-39 | an `.xlsx` file downloads with the filters applied and printed at the top | TC-39.1 | API, E2E |
| AC-39.2 | US-39 | The reports are: Vehicles master list (with latest registration, insurance, and current driver);… | TC-39.2 | API |
| AC-39.3 | US-39 | it still completes, or the user is asked to narrow the date range | TC-39.3 | API |
| AC-39.4 | US-39 | they can export Job orders list, Job orders with materials, Spare parts, Stock ledger, Daily checklists, and Car washes only | TC-39.4 | Unit, API |
| AC-39.5 | US-39 | Report preview matches the workbook and samples each worksheet | TC-RPT-02, J8 | API, E2E |
| AC-39.6 | US-39 | Preview applies the same permissions and field masking as Excel | TC-RPT-03 | API |
| AC-39.7 | US-39 | Date presets and custom dates apply to the preview and export | J8 | E2E |
| AC-40.1 | US-40 | an audit entry records the user, time, action, record type and id, and changed fields with before and… | TC-40.1 | API |
| AC-40.2 | US-40 | matching entries show, newest first | TC-40.2 | API |
| AC-40.3 | US-40 | it shows that record's audit entries in plain words | TC-40.3 | API |
| AC-40.4 | US-40 | audit entries mask them except for the last 4 characters | TC-40.4 | Unit, API |
| AC-40.5 | US-40 | no user can edit or delete them | TC-40.5 | API |
| AC-41.1 | US-41 | they can install Ignition, and the installed app opens full screen on `/m` with the Ignition name and icon | TC-41.1, J10 | E2E, manual |
| AC-41.2 | US-41 | they see short steps to add Ignition to the home screen, and once added it opens full screen on `/m` | TC-41.2 | FE unit, manual |
| AC-41.3 | US-41 | the driver gets a new version the next time they open the app with signal, without reinstalling | TC-41.3 | E2E, manual |
| AC-41.4 | US-41 | the driver pages load without signal; sign-in and office pages need signal and say so | TC-41.4, J10 | E2E |
| AC-42.1 | US-42 | the same checks run on the phone, and the entry and its photos are kept as Waiting to send | TC-42.1, J11 | FE unit, E2E |
| AC-42.2 | US-42 | they're sent in the order they were filed without the driver doing anything; Send now also sends | TC-42.2 | FE unit |
| AC-42.3 | US-42 | it keeps the capture time from the phone; a future or over-7-day-old capture time is refused | TC-42.3 | API |
| AC-42.4 | US-42 | both are sent in order and become one Completed checklist | TC-42.4 | FE unit |
| AC-42.5 | US-42 | it's saved only once | TC-42.5, TC-42.5b | API, FE unit |
| AC-42.6 | US-42 | the vehicle, site areas, and last odometer out come from the last online visit; no assigned vehicle → the saved list | TC-42.6, J11 | FE unit, E2E |
| AC-42.7 | US-42 | entries that don't depend on a stuck one are still sent; an interrupted save is retried within minutes and saved once; 5 server errors → Needs attention with Retry | TC-42.7, TC-42.7b | API, FE unit |
| AC-43.1 | US-43 | it moves to Needs attention with the reason; nothing is dropped without the driver's action | TC-43.1, TC-43.1b, J11 | FE unit, E2E |
| AC-43.2 | US-43 | they're warned with the count; the entries stay and are sent only after the same user signs in | TC-43.2 | FE unit |
| AC-43.3 | US-43 | sending pauses, the driver is asked to sign in, and the entries are kept | TC-43.3 | FE unit |
| AC-43.4 | US-43 | the home shows how many are Waiting to send and Need attention, each opening the Outbox | TC-43.4 | FE unit |
| AC-44.1 | US-44 | the first cue appears and can be dismissed; revisiting the page type leaves it dismissed or completed | TC-44.1 | FE unit |
| AC-44.2 | US-44 | office page cues cover that page's controls and follow the user's permissions | TC-44.2 | FE unit, E2E |
| AC-44.4 | US-44 | replay starts at the first cue in the current context | TC-44.4 | FE unit |
| AC-44.5 | US-44 | the current control and instruction stay sharp over blurred surroundings; subtle motion, none with reduced motion | TC-44.5 | FE unit, manual |
| AC-44.3 | US-44 | driver page cues show the controls available on that screen | TC-44.3 | FE unit, E2E |
| AC-44.6 | US-44 | Profile and Change password tutorials explain their controls and can be dismissed to continue the account action | TC-44.6 | FE unit, E2E |
| AC-45.1 | US-45 | guidance appears in the action's own context; page and action histories are independent; one tutorial at a time | TC-45.1 | FE unit |
| AC-45.2 | US-45 | the workflow stays open with its values; only its own controls execute it | TC-45.2 | FE unit |
| AC-45.3 | US-45 | the workflow proceeds normally and offers replay that preserves its state | TC-45.3 | FE unit |
| AC-45.4 | US-45 | the tutorial explains the action first; it runs only on an explicit Continue, also on replay | TC-45.4 | FE unit |
| AC-46.1 | US-46 | a top load period is saved with one document and the vehicle's compliance updates | TC-46.1 | Unit, API |
| AC-46.2 | US-46 | top load is Not applicable, left out of the overall status and reminders, and a new top load period is refused | TC-46.2 | Unit, API |
| AC-46.3 | US-46 | the periods stay; top load stops counting until the flag is turned back on | TC-46.3 | Unit, API |
| AC-46.4 | US-46 | top load status shows wherever registration and insurance status show | TC-46.4 | API |
| AC-47.1 | US-47 | it becomes the current license; status, reminders, the Expiring page, the dashboard, and the assignment warning use its expiry | TC-47.1 | Unit, API |
| AC-47.2 | US-47 | the save is refused with the current expiry shown | TC-47.2 | API |
| AC-47.3 | US-47 | the License history shows every entry with its images and who added it and when; voided entries are marked | TC-47.3 | FE unit, API |
| AC-47.4 | US-47 | the edit is saved, the replaced image is kept, and the change is audited; a voided entry stays visible and stops counting | TC-47.4 | Unit, API |
| AC-47.5 | US-47 | the expiry and images change only through the License history | TC-47.5 | FE unit, API |

169 acceptance criteria, 169 covered.

## 3. Test cases

### Create and edit validation boundaries

- Verify assignments at 500 and 501 characters, including a transfer with a 20-character destination plate and rollback on a failed transfer. Check that both dialogs announce the limit and keep the note on a rejected save.
- Verify normalized key widths with case expansion, unchanged imported identities, and migration preflight. Exercise lookup overflow, rollback, large or stale bulk reorder snapshots, permissions, and individual audit history.
- Pin the server clock across a Manila/UTC date boundary for manual dates. Exercise omitted and cleared dates, corrected historical records, trip timestamp ties and repeated wall times, and compliance renewal near year 9999.
- Verify that decimal limits and warning confirmations retain the form draft. Compare fuel prices returned by the API, shown in the preview, and read back from the workbook at the spreadsheet precision boundary.
- Exercise mobile replay across midnight, a network interruption during submission, and concurrent Retry, Discard, and edit. Verify the original key and capture, the photo reference, and the linkage between queued trip starts and ends.
### 3.1 Acceptance test cases
Each test case follows its AC's Given/When/Then. Preconditions are created with factories (§7). API cases assert the HTTP status, the response body, and the database state; error cases assert the error `code`.


#### F1. Sign-in, users, and roles
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-01.1 | AC-01.1 | API, E2E | an active user with the right password | they land on their role's home page: the dashboard for office roles, "My trips" for Drivers |
| TC-01.2 | AC-01.2 | API | an unknown username or a wrong password | they see the same "Invalid username or password" message in both cases |
| TC-01.3 | AC-01.3 | API | an inactive user | sign-in is refused with "Your account is inactive. Contact the administrator." |
| TC-01.4 | AC-01.4 | API | a signed-in user | their next action uses the new state, and a deactivated user is signed out |
| TC-01.5 | AC-01.5 | API | repeated failed sign-ins for one username or address | further attempts are blocked for a while and the user is told to wait |
| TC-02.1 | AC-02.1 | API | a signed-in user of any role | the changes are saved |
| TC-02.2 | AC-02.2 | Unit, API | a user changing their password | the change is refused with the reason (unit: Password rule (BR-02)) |
| TC-02.3 | AC-02.3 | API, E2E | a user whose password was reset by an Admin | they must set a new password before doing anything else |
| TC-02.4 | AC-02.4 | FE unit, E2E | a signed-in user opens Account settings from any page | profile changes are saved, access matches their permissions, the theme changes, and unsaved changes ask first |
| TC-03.1 | AC-03.1 | API | the new-user form | the user is created as Active |
| TC-03.2 | AC-03.2 | API | an existing username (compared case-insensitively) | the save is refused with "Username already taken" |
| TC-03.3 | AC-03.3 | API, E2E | a user with the Driver role | they must be linked to exactly one driver record that isn't linked to another user |
| TC-03.4 | AC-03.4 | API | a user | they can't sign in, and their past records still show their name |
| TC-03.5 | AC-03.5 | Unit, API | a user other than a Driver | the change takes effect on that user's next action (unit: AbilityFactory approval flag) |
| TC-03.6 | AC-03.6 | API | the user list | a new temporary password is set and BR-03 applies |
| TC-03.7 | AC-03.7 | Component | the user form with the Driver role | a driver linked to another user shows "Has login" and is disabled; an existing Driver user's own driver stays selectable; with no free driver the hint says to add the driver under Drivers first; after a save the driver list is refreshed |
| TC-03.8 | AC-03.8 | Component, E2E | a new Driver user | picking the driver record fills first, middle, and last name, and the fields stay editable (E2E: J9) |

#### F2. Vehicles
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-04.1 | AC-04.1 | API | the new-vehicle form | the vehicle is created with status Available |
| TC-04.2 | AC-04.2 | API | a Personal vehicle | it's created and appears only under Personal vehicles; Has top load is refused (BR-40) |
| TC-04.3 | AC-04.3 | API | a plate number already in use (ignoring case, spaces, and dashes) | the save is refused with "Plate number already registered to {vehicle}" |
| TC-04.4 | AC-04.4 | API, E2E | a Company vehicle being created | they're saved together with the vehicle, or nothing is saved |
| TC-05.1 | AC-05.1 | API | an existing vehicle | the change is saved and recorded in the audit trail with before and after values |
| TC-05.2 | AC-05.2 | FE unit | an existing vehicle | the option isn't offered |
| TC-06.1 | AC-06.1 | API | a Company vehicle | it shows its details, current status, current driver, registration and insurance status with days left, latest known odometer, and tabs for job orders, fuel, trips, car washes, parts issued, assignment history, and change history |
| TC-06.2 | AC-06.2 | Unit, API | the profile's fuel tab | it shows liters, spend, distance, and km per liter for that range (BR-15) (unit: BR-15 km/L calculator) |
| TC-06.3 | AC-06.3 | API | the profile's job orders tab | it shows each job order's number, type, status, and total cost, plus the vehicle's total maintenance cost for non-cancelled orders requested within the selected range |
| TC-06.4 | AC-06.4 | FE unit, API | a Driver assigned to the vehicle | they see its details, compliance status, and their own recent trips, and nothing else |
| TC-07.1 | AC-07.1 | Unit, API | a vehicle with a job order that is Approved, In progress, or On hold | it reads "Under repair" or "Under maintenance", depending on the job order's service type (unit: Derived status calculator) |
| TC-07.2 | AC-07.2 | Unit, API | a vehicle with no open job order and a current driver | it reads "Assigned" (unit: Derived status calculator) |
| TC-07.3 | AC-07.3 | Unit, API | a vehicle with no open job order and no driver | it reads "Available" (unit: Derived status calculator) |
| TC-07.4 | AC-07.4 | Unit, API | a Fleet Officer | that status overrides the derived one until they clear it (unit: Effective status (manual beats derived)) |
| TC-07.5 | AC-07.5 | API | a Disposed vehicle | it isn't offered |
| TC-07.6 | AC-07.6 | API | a vehicle with an open trip set to For disposal, then Disposed, then Disposed again after the trip ends | For disposal saves; Disposed returns 422 VEHICLE_HAS_OPEN_WORK until the trip ends |
| TC-08.1 | AC-08.1 | FE unit, API | the vehicle list | the list updates and stays paginated |
| TC-08.2 | AC-08.2 | FE unit | any Company vehicle in the list | it shows a compliance badge: Compliant, Expiring soon, Expired, or Missing (BR-08) |
| TC-08.3 | AC-08.3 | FE unit | an office user with the header search open | matching vehicles are listed with plate, brand, and model; choosing one opens `/vehicles/{id}`; loading, empty, and error states show |

#### F3. Registration and insurance
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-09.1 | AC-09.1 | API, E2E | a Company vehicle | the period is saved and the vehicle's compliance updates |
| TC-09.2 | AC-09.2 | API | an end date on or before the start date | the save is refused with "End date must be after the start date" |
| TC-09.3 | AC-09.3 | API | a period that would overlap an existing period of the same type for the vehicle | the save is refused with the conflicting dates shown |
| TC-09.4 | AC-09.4 | API | a missing document, a file over 5 MB, or a file that isn't really a PDF, JPG, or PNG, for the OR, the CR, or the insurance document | the save is refused with the reason |
| TC-09.5 | AC-09.5 | API, FE unit, E2E | a registration period without a CR, with the same file as the OR and the CR, or an insurance period with a CR; and a registration period saved before the OR and CR split | the save is refused on `crDocumentFileId`; with two different files it's saved; an insurance period saves with one document; the old period reads back with its file as the OR and `crDocument` null, and an edit is refused until a CR is attached |
| TC-10.1 | AC-10.1 | API | a current period that hasn't ended yet | it's saved and shown as Upcoming until it starts |
| TC-10.2 | AC-10.2 | Unit, API, E2E | a vehicle whose current period expires within the reminder window but which has an Upcoming period covering the day after the current end date | the vehicle isn't flagged as Expiring (unit: BR-08 continuous coverage) |
| TC-11.1 | AC-11.1 | API | a period, including a replaced OR and a replaced CR | the change is saved, each replaced document is kept in the history and still served, and the audit trail records the change |
| TC-11.2 | AC-11.2 | API | a period entered by mistake | it no longer counts toward compliance, stays visible in the history as Voided, and can't be edited |
| TC-12.1 | AC-12.1 | Unit, API | the compliance page | it lists every active Company vehicle with registration, insurance, and top load status and days left (top load Not applicable without Has top load), sorted by most urgent, and can be filtered by status and type, including Top load (unit: BR-08 compliance status calculator) |
| TC-12.2 | AC-12.2 | API | a period's document, the OR or the CR, is requested through the original-file or image preview route | both routes enforce authentication and owning-record access |
| TC-12.3 | AC-12.3 | E2E | View document is chosen on a registration or insurance period, including a voided period | the PDF, JPG, or PNG displays in the dialog without initiating a download |
| TC-12.4 | AC-12.4 | E2E | Download is chosen independently of View document | the original file downloads with its original filename |
| TC-12.5 | AC-12.5 | FE unit | a registration period with an OR and a CR, one without a CR, and an insurance period | View OR, Download OR, View CR, and Download CR point at their own files; each is one split button labelled OR or CR; a period without a CR shows "CR not uploaded"; insurance shows View policy and Download policy |
| TC-46.1 | AC-46.1 | Unit, API | a Company vehicle with Has top load on | a top load period with one document is saved, edited, and voided like insurance; a CR is refused; overlap and document checks apply; the vehicle is Compliant only with all three types Active (unit: BR-08 with three types) |
| TC-46.2 | AC-46.2 | Unit, API, FE unit | a Company vehicle with Has top load off | `topLoad.status` is NOT_APPLICABLE and doesn't affect `overall`; a new top load period is refused with 422 TOP_LOAD_NOT_APPLICABLE; no top load reminder; FE unit: the Top load section and board cells show Not applicable and offer no Add |
| TC-46.3 | AC-46.3 | Unit, API | a vehicle with top load periods, then Has top load turned off and on | the periods stay listed and can be corrected or voided; top load is Not applicable while off and counts again once on |
| TC-46.4 | AC-46.4 | Unit, API, FE unit, E2E | a vehicle with an Expiring soon top load | it shows in the vehicle response, the compliance board (type filter TOP_LOAD), `GET /reminders` (kind TOP_LOAD), and the digest's Top load group (unit: digest groups); FE unit: the board's Top load column and Type filter, the Expiring page's Top load tab, and the New vehicle form's Top load tab; E2E: J5 adds a top load period |

#### F4. Expiry reminders
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-13.1 | AC-13.1 | FE unit, API | periods or licenses that are Expiring soon or Expired | a reminder count shows in the header and links to the "Expiring" page |
| TC-13.2 | AC-13.2 | Unit, API (job run against Mailpit) | at least one item Expiring soon or Expired, including a top load | every active Admin and Fleet Officer receives one email digest grouped by type (Registration, Insurance, Top load, Driver licenses), with days left and links to the records (unit: Digest builder groups items) |
| TC-13.3 | AC-13.3 | Unit, API (job run against Mailpit) | nothing Expiring soon or Expired | no email is sent (unit: Digest skips when nothing is due) |
| TC-13.4 | AC-13.4 | Unit, API (job run against Mailpit) | the email service is down | the failure is logged and retried, and the in-app reminders still work (unit: Digest retry and run log) |
| TC-13.5 | AC-13.5 | Unit, API, FE unit | an Admin sets the send time, or a time after 18:00 is already saved | 18:00 is accepted, and 18:30 and 23:30 are refused; every accepted time falls in the send window; a saved 20:00 reads as 18:00 and the digest sends at 18:00; the form offers only the accepted times |
| TC-13.6 | AC-13.6 | API | today's reminder run was interrupted by a restart 30 minutes ago | the next tick sends one digest and records it as SENT on attempt 2 |

#### F5. Fuel usage
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-14.1 | AC-14.1 | API, E2E | the fuel form | the entry is saved |
| TC-14.2 | AC-14.2 | API | a vehicle consumer | the odometer reading at fill-up is required |
| TC-14.3 | AC-14.3 | API | a vehicle odometer lower than that vehicle's previous fuel entry by date | the save is refused, and the previous reading and date are shown |
| TC-14.4 | AC-14.4 | Unit, API, E2E | a vehicle odometer more than 2,000 km above the previous fuel entry | they're asked to confirm the reading before it's saved (unit: Odometer jump threshold) |
| TC-14.5 | AC-14.5 | API | liters or an amount that is zero or negative | the save is refused |
| TC-14.6 | AC-14.6 | Unit, API | a saved entry | its price per liter (actual amount ÷ liters) is shown (unit: Price per liter) |
| TC-14.7 | AC-14.7 | Unit, API | entries at exactly ₱30.00 and ₱150.00 per liter, and a centavo beyond each | the exact limits save; past them returns CONFIRMATION_REQUIRED with FUEL_PRICE_UNUSUAL, together with any other warning, and saves once confirmed |
| TC-14.8 | AC-14.8 | Unit, API | an actual amount exactly 10% above the PO amount, then a centavo more | the first saves; the second returns CONFIRMATION_REQUIRED with FUEL_ABOVE_PO; an edit that doesn't change the amounts isn't asked |
| TC-15.1 | AC-15.1 | API | an entry without a sales invoice | it's saved, and the entry leaves the "Missing invoice" filter; an invoice of only spaces is stored as missing |
| TC-15.2 | AC-15.2 | API | any entry | the change is saved and the audit trail records before and after values |
| TC-16.1 | AC-16.1 | API | the fuel list | matching entries show with totals for liters and actual amount |

#### F6. Job orders
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-17.1 | AC-17.1 | API | the job order form | a Draft job order is created with the number `JO-{YYYY}-{NNNN}` for the year requested: the next one without `numberSeq`, the entered one with it |
| TC-17.2 | AC-17.2 | API | two job orders saved at the same moment | each gets a different number without the user having to resubmit |
| TC-17.3 | AC-17.3 | API | an odometer reading lower than the vehicle's latest known odometer | they're warned and asked to confirm |
| TC-17.4 | AC-17.4 | API, FE unit | a create with `numberSeq` 137, then with a sequence already used that year, then with 0, 10000, "12", or 1.5 | the first is `JO-{YYYY}-0137`; the duplicate returns 409 CONFLICT with a `numberSeq` detail "This JO number is already in use." and consumes no number; invalid values return 400. The form sends a filled JO number as `numberSeq`, omits a blank one, hides the field on edit, and shows the duplicate message on the field |
| TC-17.5 | AC-17.5 | API, FE unit | Change JO number on Draft, Completed, and Cancelled job orders, after the date requested moved to another year, with a used sequence, and as Fleet Officer or Viewer | the number changes for the year of the current date requested; status, approval, and events don't change; the audit log has `job_order.number_changed` with the old and new number; a used sequence returns 409 and leaves the number unchanged; other roles get 403. `allowedActions` includes `changeNumber` on every status only for users who can edit. The Dialog sends `numberSeq`, shows the duplicate message under the field, and stays open |
| TC-17.6 | AC-17.6 | API | a job order numbered 0137 by hand (on create or by change) above the counter, then one below it | the next automatic number is 0138, and stays after the highest after the lower one |
| TC-17.7b | AC-17.7 | FE unit | the job order form, whose first save lost its reply | saving again sends the same `Idempotency-Key` and opens the saved job order |
| TC-17.7 | BR-19 | API, FE unit | a JO number more than 100 after the year's last one, on create and on change; then the counter at 9999 and a create with a blank JO number | the first request returns 422 CONFIRMATION_REQUIRED (JO_NUMBER_JUMP) and succeeds when resent with it; the Change JO number Dialog shows the warning and resends on Confirm. The blank create returns 422 JO_NUMBER_LIMIT on `numberSeq` and leaves the counter at 9999 |
| TC-18.1 | AC-18.1 | Unit, FE unit, API | a job order in Draft | each line's total and the materials subtotal are computed. The total cost is materials plus other cost (unit: Material and total cost math (Decimal); FE unit: MaterialsEditor live totals rounded like the server) |
| TC-18.2 | AC-18.2 | FE unit, API | a material line | the line takes the part's name, unit, and current unit price, and the line is linked to that part |
| TC-18.3 | AC-18.3 | API | the materials list | all changes are saved together, or none are |
| TC-19.1 | AC-19.1 | API, E2E | a Draft with at least a complaint and a service type | its status becomes For approval and the submitter and time are recorded |
| TC-19.2 | AC-19.2 | FE unit, API | a job order For approval | users with the approval permission see it in their "Awaiting my approval" list and as a count in the header |
| TC-20.1 | AC-20.1 | API, E2E | a job order For approval and a user with the approval permission | it becomes Approved, the approver and time are recorded, and the vehicle shows Under repair or Under maintenance |
| TC-20.2 | AC-20.2 | API | a job order For approval | it goes back to Draft and the note is shown on it |
| TC-20.3 | AC-20.3 | API | two approvers acting on the same job order at once | only the first action takes effect, and the second approver sees "This job order was already {approved/returned/cancelled}" |
| TC-20.4 | AC-20.4 | Unit, API | a job order the approver submitted themselves | approval is refused with "Another approver must approve this job order" (BR-20) (unit: AbilityFactory self-approval rule) |
| TC-20.5 | AC-20.5 | Unit, API | a user without the approval permission | approve and return aren't available and are refused on the server (unit: AbilityFactory: no approval flag) |
| TC-20.6 | AC-20.6 | API, Component | a job order that was edited after the approver opened it | approving the version they saw returns 409 JOB_ORDER_STATE_CHANGED and it stays For approval; approving the latest version works; the detail page and the list send the version first shown, and the latest one only after the approver was told |
| TC-20.7 | AC-20.7 | Unit, API | an approver who changes the other cost of a job order For approval | they and the submitter get 403 on approve, also after a return and a resubmission by someone else, and it leaves their approval queue and count; changing only remarks doesn't block them; another approver can approve, which clears the block |
| TC-21.1 | AC-21.1 | API, E2E | an Approved job order | it becomes In progress and the start date is recorded (default today) |
| TC-21.2 | AC-21.2 | API | a job order In progress | it becomes On hold. When they resume, it returns to In progress |
| TC-21.3 | AC-21.3 | API, E2E | a job order In progress | it becomes Completed, the completing user is recorded, and it's locked against edits |
| TC-21.4 | AC-21.4 | Unit, API | a status change not shown in the lifecycle diagram (e.g. Draft to In progress) | it's refused (unit: Job order transition table) |
| TC-21.5 | AC-21.5 | Unit, API | an Approved, In progress, or On hold job order | it returns to approval: Approved goes to Draft, and In progress or On hold goes to For approval. The user is warned before saving (unit: Approval-reset field list) |
| TC-21.6 | AC-21.6 | Unit, API | changes to only the mechanic, diagnosis, remarks, or dates on an approved job order | the approval stays (unit: Approval-reset field list) |
| TC-21.7 | AC-21.7 | API | any job order before Completed | it becomes Cancelled and is locked |
| TC-22.1 | AC-22.1 | API, E2E | a job order that isn't Cancelled | all of them are attached, or none are if any file fails |
| TC-22.2 | AC-22.2 | API, Component, E2E | an attached receipt | View receipt opens the in-app preview, Download saves the original, and both requests enforce access to the receipt |
| TC-22.3 | AC-22.3 | API | a job order that isn't Completed | it's removed and the removal is audited. Receipts on Completed job orders can't be removed |
| TC-23.1 | AC-23.1 | API | any job order | the PDF is A4, its sections hold the job order and vehicle details, work text, materials, totals, approval status, and approver, and the stamp shows the status with its date |
| TC-23.2 | AC-23.2 | Unit, API | a printed job order | page 1 has the company header, title, JO number, and a QR code for the job order's page; every page's footer shows Page X of Y, the Manila print time, and the printer's name |
| TC-23.3 | AC-23.3 | Unit, API | a job order with 100 materials and a long complaint | the PDF has more than one page, every material line is present, and each page the table continues from shows its subtotal |
| TC-23.4 | AC-23.4 | Unit | a job order with linked and typed material lines and a cancel reason | typed lines show a dash for part code and remarks, the cost summary writes the total in words, and the cancel reason appears |
| TC-23.5 | AC-23.5 | Unit | a job order with no approver or completer | all five signature labels and date lines print; approver and completer names are blank; designations use the job title, else the role |
| TC-23.6 | AC-23.6 | API | a job order with a JPG, a 3-page PDF, and a PNG receipt | the receipts add 5 pages after the form in upload order |
| TC-24.1 | AC-24.1 | FE unit, API | the job order list | matching job orders show with their total cost |

#### F7. Drivers and assignments
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-25.1 | AC-25.1 | API | the driver form | the driver is created as Active |
| TC-25.2 | AC-25.2 | API | a license number already used by another driver (ignoring case and spaces), or taken by another save at the same moment | the save is refused with the message on the license number |
| TC-25.3 | AC-25.3 | API | save an expiry on or before a known issue date, create without an issue date, or clear a stored issue date | an invalid order is refused. An unknown issue date is saved and returned as null. |
| TC-25.4 | AC-25.4 | Unit, API, Component, E2E | license images | Only Admins and Fleet Officers can preview and download each side separately, and both requests enforce the license access rules (unit: AbilityFactory field rules (Driver)) |
| TC-25.5 | AC-25.5 | API | a driver | their current assignment ends automatically, recorded as ended by the officer with reason "Driver deactivated", and their linked user can't sign in |
| TC-25.6 | AC-25.6 | Component, E2E | a driver record | Admins and Fleet Officers see "Has login" or "No login"; only Admins see **Open user** and, for an active driver without a login, **Create login**, which opens Add user with the Driver role and the driver picked (E2E: J9) |
| TC-26.1 | AC-26.1 | API, E2E | an active driver with no vehicle and a Company vehicle with no driver that isn't Disposed | the assignment starts now and records who made it |
| TC-26.2 | AC-26.2 | API, E2E | a driver with a current vehicle | the old assignment ends and the new one starts in one step |
| TC-26.3 | AC-26.3 | API, E2E | a current assignment | it ends and records who ended it and when |
| TC-26.4 | AC-26.4 | API | someone else changed the driver's or vehicle's assignment after the form was opened | the save is refused with "This assignment changed. Refresh and try again." |
| TC-26.5 | AC-26.5 | API | a driver whose license has expired | they're warned and must confirm |
| TC-26.6 | AC-26.6 | API | the assignment history page | it lists every assignment with driver, vehicle, start, end, and who assigned and ended it, filterable by driver, vehicle, and date |
| TC-47.1 | AC-47.1 | Unit, API | an active driver with one license entry | `POST /drivers/{id}/licenses` with a later expiry and two unused LICENSE_IMAGE files returns 201 with `isCurrent` true; the driver's `licenseExpiresOn` and `licenseStatus` follow it, and the reminder, dashboard, and assignment warning (TC-26.5) read the new expiry. Same file for front and back returns 400 on `backFileId`; an inactive driver returns 422 DRIVER_INACTIVE; an anonymized one 422 DRIVER_ANONYMIZED; a used or wrong-category file 422 FILE_CATEGORY_MISMATCH (unit: `pickCurrentLicense`) |
| TC-47.2 | AC-47.2 | API | a driver whose current license expires on a known date | an expiry on or before it returns 422 LICENSE_NOT_LATER with the current expiry in the message and a detail on `expiresOn`; a current license that wouldn't expire after the driver's issue date returns 422 LICENSE_BEFORE_ISSUE, also when a void falls back to it, while an older entry may predate the issue date (AC-25.3) |
| TC-47.3 | AC-47.3 | FE unit, API | a driver with a current, an older, and a voided entry | `GET /drivers/{id}/licenses` returns all three, voided included, sorted by expiry descending then creation descending, each with its front and back images, `createdBy`, and `createdAt`; only the current one has `isCurrent` true; 404 for an unknown driver. The driver record lists them with a Current badge, voided entries struck through with their reason, and Add renewed license, Edit, and Void only for Admin and Fleet Officer on a non-anonymized driver; a LICENSE_NOT_LATER answer shows on Expires on |
| TC-47.4 | AC-47.4 | Unit, API | a license entry entered by mistake | `PATCH /driver-licenses/{id}` changes the expiry or an image; the replaced image still downloads through `GET /files/{id}` for Admin and Fleet Officer, and the audit log has `driver_license.updated` with the change. Void with a reason returns 200, the entry stays listed with `voidReason`, `voidedAt`, and `voidedBy`, and the current license falls back to the next latest (`driver_license.voided`). A voided entry refuses edit and void (422 LICENSE_VOIDED); voiding the only non-voided entry returns 422 LAST_LICENSE (unit: void fallback and ties in `pickCurrentLicense`) |
| TC-47.5 | AC-47.5 | FE unit, API | the driver edit endpoint | `PATCH /drivers/{id}` still changes license number, type, and issue date, and returns 400 VALIDATION_FAILED for `licenseExpiresOn`, `licenseFrontFileId`, or `licenseBackFileId`. The Edit driver form shows and sends none of them; New driver still does |

#### F8. Daily checklists
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-27.1 | AC-27.1 | API | a signed-in Driver with an assigned vehicle | that vehicle and the current date and time are filled in, and the vehicle can't be changed |
| TC-27.1a | AC-27.1a | API | a signed-in Driver with no assigned vehicle | the picker includes Company vehicles Under repair and Under maintenance, and filing for either succeeds. Disposed and Out of service vehicles are omitted, and filing for either returns 422 VEHICLE_NOT_ALLOWED_FOR_DRIVER |
| TC-27.2 | AC-27.2 | API, E2E | the checklist | the checklist is saved as Open |
| TC-27.3 | AC-27.3 | API, FE unit | a vehicle whose latest checklist is still Open; then the vehicle reassigned to a second driver while the first driver's trip is Open | it's refused with a link to complete the open one. The second driver is refused with no details and a message to ask the motorpool. FE unit: the trip form shows that message with no link, and an Outbox entry refused for the driver's own open trip shows Open that trip instead of the id |
| TC-27.4 | AC-27.4 | API | an odometer in lower than the vehicle's last odometer out | the save is refused, and the last reading is shown |
| TC-27.5 | AC-27.5 | API, FE unit | a driver whose trip was filed by the motorpool; then the driver and the motorpool each start one on another vehicle; then the first trip ends | both are refused with 422 CHECKLIST_OPEN_EXISTS, the plate, and the open trip's id; after it ends, the next trip saves. FE unit: the trip form shows the message with **Open that trip** |
| TC-28.1 | AC-28.1 | API, E2E | my Open checklist | the checklist becomes Completed and the distance (out minus in) is shown |
| TC-28.2 | AC-28.2 | API | an odometer out lower than the odometer in | the save is refused |
| TC-28.3 | AC-28.3 | Unit, API | a trip distance over 1,000 km, up to 10,000 km | I'm asked to confirm the reading (unit: Trip distance warning threshold) |
| TC-28.4 | AC-28.4 | Unit, API, FE unit | a trip distance over 10,000 km, on End trip or a corrected reading | 422 `TRIP_DISTANCE_TOO_HIGH`, with or without `confirmWarnings`; exactly 10,000.0 km still asks for confirmation; both forms show the error on the odometer out with nothing to confirm and keep the typed reading |
| TC-29.1 | AC-29.1 | Unit, API | a checklist with any item marked Bad or For repair | it's flagged in the checklist list, on the vehicle profile, and on the dashboard (unit: hasIssues from inspection items) |
| TC-29.2 | AC-29.2 | API | a flagged checklist | the job order starts as a Draft with the vehicle, driver, odometer, and the flagged items as the complaint, and it links back to the checklist |
| TC-30.1 | AC-30.1 | API, FE unit | any checklist | the change is saved and audited. A changed odometer reading without a new photo saves and keeps the existing photo; a new photo replaces it; the Edit dialog updates the trip distance as either reading is typed; a correction that makes the trip over 1,000 km is confirmed first and one over 10,000 km is refused; a trip already saved over the limit can be corrected, and its other fields edited; the other odometer rules still apply |
| TC-30.2 | AC-30.2 | Unit, API | a Driver | they see only checklists where they are the driver (unit: AbilityFactory Driver ownership) |
| TC-30.3 | AC-30.3 | Unit, API | a Driver | it's refused. They can edit their own Open checklist (unit: AbilityFactory Driver open-only update) |
| TC-30.4 | AC-30.4 | API | two completed trips of one vehicle | raising the first trip's odometer out above the second's odometer in returns 422 ODOMETER_ABOVE_NEXT with the later reading; the same reading, the latest trip, an unrelated edit, and lowering a reading that is already too high all save |

#### F9. Car wash
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-31.1 | AC-31.1 | API, E2E | the car wash form | the record is saved with the driver set to them |
| TC-31.1a | AC-31.1, AC-32.1 | API | a user who can create a car wash | the vehicle picker searches and pages through Company vehicles eligible for a wash, returning only ID, plate, brand, and model. A Driver's normal vehicle reads remain assignment-scoped |
| TC-31.2 | AC-31.2 | API | a Driver | they see only their own |
| TC-32.1 | AC-32.1 | API | the car wash list | matching records show, and they can create or edit records for any active driver |

#### F10. Spare parts and stock
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-33.1 | AC-33.1 | API | the part form | the part is created with a generated code `SP-{NNNNN}` and zero stock |
| TC-33.2 | AC-33.2 | API | two parts created at the same moment | their codes never collide |
| TC-33.3 | AC-33.3 | API | a part with a stock movement, given another unit | 422 `PART_UNIT_LOCKED`; other edits still save |
| TC-34.1 | AC-34.1 | API | a part | stock goes up and a ledger entry is added |
| TC-34.2 | AC-34.2 | API | a part | stock goes down and a ledger entry records the vehicle, job order, user, and date; an issue to a Disposed vehicle returns 422 `VEHICLE_DISPOSED`, and a return from it still saves |
| TC-34.3 | AC-34.3 | API | an issue of more than the current stock | it's refused, and the available stock is shown |
| TC-34.4 | AC-34.4 | API | a part previously issued to a vehicle | stock goes up, up to the quantity issued to that vehicle and not yet returned |
| TC-34.5 | AC-34.5 | API | a stock count that doesn't match | stock is corrected and the adjustment shows in the ledger |
| TC-34.6 | AC-34.6 | API | two issues of the same part at once | stock never goes below zero |
| TC-35.1 | AC-35.1 | API | the parts list | each part shows current stock, and parts at or below minimum stock are flagged "Low stock" |
| TC-35.2 | AC-35.2 | API | a part | every movement shows type, quantity, stock after the movement, vehicle or vendor, job order, user, and date |
| TC-35.3 | AC-35.3 | API | a vehicle profile | its parts tab lists every issue and return for that vehicle |

#### F11. Master data
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-36.1 | AC-36.1 | API | the vendor form | the vendor is created with a generated code. Saving an unchanged vendor never fails the uniqueness check |
| TC-36.2 | AC-36.2 | API | the mechanic form | the mechanic is created |
| TC-36.3 | AC-36.3 | API | a vendor or mechanic no longer used | they're no longer offered on forms but stay on past records |
| TC-37.1 | AC-37.1 | API | the lookups page | forms offer only active entries and past records keep their values |
| TC-37.2 | AC-37.2 | API | a duplicate name within a list (ignoring case) | it's refused |

#### F12. Dashboard
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-38.1 | AC-38.1 | API | the dashboard | it shows Company vehicle counts by status (Available, Assigned, Under repair, Under maintenance, Out of service), each count opening the filtered vehicle list |
| TC-38.2 | AC-38.2 | API | the dashboard, with a Disposed vehicle | it shows compliance counts (Compliant, Expiring soon, Expired, Missing) without the Disposed vehicle, and the next 10 renewals and license expiries; the vehicle list filtered by compliance leaves it out too |
| TC-38.3 | AC-38.3 | API | the dashboard | it shows job orders awaiting approval, In progress, and On hold, and checklists flagged with problems or Overdue |
| TC-38.4 | AC-38.4 | API | a date range (default: current month) | it shows fuel liters and spend for vehicles and for containers, average price per liter, the top 10 vehicles by spend, and fleet km per liter |
| TC-38.5 | AC-38.5 | API | the dashboard | it shows parts at low stock and the 10 latest audit entries in plain words |
| TC-38.6 | AC-38.6 | FE unit, API | a user with the approval permission | "Awaiting my approval" appears at the top |

#### F13. Reports
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-39.1 | AC-39.1 | API, E2E | the reports page | an `.xlsx` file downloads with the filters applied and printed at the top |
| TC-39.2 | AC-39.2 | API | – | The reports are: Vehicles master list (with latest registration, insurance, and current driver); Compliance status; Drivers master list (no license images, license numbers masked except for Admins and Fleet Officers); Driver assignments; Fuel usage (with price per liter and km per liter per vehicle); Job orders list (with approval status, approver, and receipt count); Job orders with materials; Spare parts inventory and stock ledger; Daily checklists; Car washes; and Vehicle summary (all of the above for one vehicle) |
| TC-39.3 | AC-39.3 | API | a report with more than 10,000 rows | it still completes, or the user is asked to narrow the date range; during a 50,000-row export the API's longest event loop stall stays under 10% of the export's duration, and every row appears exactly once (#171) |
| TC-39.4 | AC-39.4 | Unit, API | a Maintenance Officer | they can export Job orders list, Job orders with materials, Spare parts, Stock ledger, Daily checklists, and Car washes only (unit: AbilityFactory report types) |

#### F14. Audit trail
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-40.1 | AC-40.1 | API | any create, edit, status change, void, deactivation, approval, stock movement, permission change, or report export | an audit entry records the user, time, action, record type and id, and changed fields with before and after values |
| TC-40.2 | AC-40.2 | API | the audit log page | matching entries show, newest first |
| TC-40.3 | AC-40.3 | API | a vehicle, job order, driver, or part | it shows that record's audit entries in plain words |
| TC-40.4 | AC-40.4 | Unit, API | personal data fields (birthdate, contact number, license number) | audit entries mask them except for the last 4 characters (unit: Audit diff masking) |
| TC-40.5 | AC-40.5 | API | audit entries | no user can edit or delete them |

#### F15. Offline driver app
| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-41.1 | AC-41.1 | E2E, manual | no session cookie; then Chrome on an Android phone on staging | `/manifest.webmanifest` loads without signing in, with name Ignition, both icons, `start_url` `/m`, and `display` `standalone`. Manual: Chrome offers Install, and the installed app opens full screen on `/m` |
| TC-41.2 | AC-41.2 | FE unit, manual | a Driver on iOS Safari, not added to the home screen; then the same phone after Add to Home Screen | the driver home shows the Add to Home Screen steps, which can be dismissed; they're hidden in the installed app and on other browsers. Manual: the added app opens full screen on `/m` |
| TC-41.3 | AC-41.3 | E2E, manual | an installed app, then a new deploy | the service worker is registered with the build's version; on the next online open the new worker takes over and older caches are deleted |
| TC-41.4 | AC-41.4 | E2E | a Driver who opened `/m` online, then the network off | the driver home `/m` reloads from the cache; `/login` and office pages show the offline page saying signal is needed |
| TC-42.3 | AC-42.3 | API | a checklist create, end trip, and car wash create sent with `capturedAt` | startedAt, completedAt, and washDate (its Manila date) come from `capturedAt`; one over 5 minutes in the future, more than 7 days old, or (end trip) before the start gets 422 CAPTURED_AT_OUT_OF_RANGE; without it, behavior is unchanged |
| TC-42.1 | AC-42.1 | FE unit | a Driver offline on new trip, end trip, and new car wash | each save runs the same Zod checks and keeps the entry, its photo files, capture time, and Idempotency-Key in the outbox as Waiting to send; an end trip over 1,000 km asks for confirmation first and queues `confirmWarnings: ['TRIP_DISTANCE_HIGH']`; odometer out below odometer in, or a trip over 10,000 km, is refused on the phone; new trip is blocked while a trip is open on the server or waiting; while the driver has waiting entries, an online save also goes to the outbox |
| TC-42.6 | AC-42.6 | FE unit | the trip context, site areas, and wash vehicles loaded once online, then offline | the forms render from the saved copy (assigned vehicle with its last odometer out, or the available list when none is assigned); with no saved copy they say signal is needed, and load when signal returns; another user's copy is never used |
| TC-42.2 | AC-42.2 | FE unit | three waiting entries of the signed-in driver | `sendOutbox()` sends them oldest first (by queue order, not capture time), each with its `capturedAt`, `confirmWarnings`, and `Idempotency-Key`, and removes each once saved; it runs on app open and on the `online` event, and calls made while a send runs join it |
| TC-42.4 | AC-42.4 | FE unit | an offline start trip and its end trip waiting | the end trip is sent after the start, to `/checklists/{server id}/complete` with the start's server id; while the start is waiting or Needs attention, the end trip isn't sent and later entries still are |
| TC-42.5 | AC-42.5 | API | a checklist create, end trip, or car wash create saved with an Idempotency-Key | the same request sent 25 hours later returns the stored response and creates no second record; the nightly cleanup at that time keeps the key |
| TC-42.5b | AC-42.5 | FE unit | a waiting entry whose record request fails with a network error after its photo uploaded | the retry sends the same `Idempotency-Key` and the same photo id, with one photo upload in total |
| TC-42.7 | AC-42.7 | API | an `Idempotency-Key` claimed by a request that never finished | a repeat gets 409 while the claim is under 2 minutes old, then saves one record; if the old request is still running, it's refused and only the repeat's record exists; if the old request commits during the takeover, the repeat replays its result |
| TC-42.7b | AC-42.7 | FE unit | one waiting entry that gets 409 `IDEMPOTENCY_IN_PROGRESS` or a 500, with other entries behind it | the others are sent in the same run, except later trips behind a stuck trip; after 5 server errors the entry needs attention, Retry keeps its key, and later trips still wait; a 503 stops the send and counts nothing |
| TC-43.1 | AC-43.1 | FE unit | a waiting entry the server refuses with 422 (or 400, 403, 404) | the entry moves to Needs attention with the error code and details, stays in the outbox, isn't retried automatically, and the next entry is still sent |
| TC-43.1b | AC-43.1 | FE unit, E2E | a Needs attention entry on `/m/outbox` | it shows the reason and opens the saved draft. A corrected End Trip or wash keeps the original capture, key and available photo upload. A corrected Start Trip gets a new key and uploads its photos again. Discard asks first and removes the entry and any dependent End Trip. |
| TC-43.2 | AC-43.2 | FE unit | a Driver with 2 waiting and 1 Needs attention entry (and another user's entry) | the unsent count is 3 (this driver only); the warning says "3 entries on this phone haven't been sent" and that they stay; Sign out confirms, Stay signed in cancels; sign-out never deletes outbox entries (it clears only cached pages and the saved context); without signal it shows "Unable to sign out." and doesn't sign out later |
| TC-43.4 | AC-43.4 | FE unit | a Driver with waiting and Needs attention entries (and another user's entries) | the driver home shows both counts for this driver only, each linking to `/m/outbox`; hidden when both are zero |
| TC-43.3 | AC-43.3 | FE unit | waiting entries and `GET /auth/me` (or a later request) returns 401, or 403 `CSRF_TOKEN_INVALID` | sending pauses with the sign-in status; every entry is kept as it was |

#### F16. Guided tutorials
Shared controls (T-7.1) are tested with sample page, form, confirmation, and immediate-action fixtures. The coverage tasks add cases for real pages and actions.

| Test case | Covers | Level | Preconditions | Expected |
|---|---|---|---|---|
| TC-44.1 | AC-44.1 | FE unit | account u1 has not seen `page:demo` in this browser | the first tip appears on mount and the tutorial is marked shown; after a remount it doesn't start; account u2 and the installed-app context still get it; with `localStorage` throwing it shows once for the visit and the page keeps working |
| TC-44.2 | AC-44.2 | FE unit, E2E | seeded Fleet Officer and Maintenance Officer sessions that haven't seen the office fleet and overview tutorials | the first visit to Dashboard, Expiring, Vehicles, a vehicle profile, Compliance, Drivers, a driver, Assignments, and Reports shows step 1 of that page's tutorial; a revisit shows none; Take a tour replays it from step 1. The Dashboard navigation step points at the sidebar at 1280 px and at the menu button at 390 px. Steps for controls the role lacks (Add vehicle for the Maintenance Officer) are skipped. The same holds for the office activity and maintenance tutorials (T-7.5): Fuel, a fuel entry, Job orders, New job order, a job order, Edit job order, Checklists, a checklist, Car washes, and a car wash. A second record of a detail page type doesn't start its tutorial again. New entry is skipped without fuel create, and the approval tabs without `canApproveJobOrders`. The same holds for the office stock and contacts tutorials (T-7.6): Spare parts, a spare part, Vendors, and Mechanics. With an empty list the filters step still shows; New spare part, Edit details, Record movement, and New vendor or mechanic are skipped for roles that can only read them. The same holds for the administration tutorials (T-7.7) with an Admin session: Users, a user, Lookups, Settings, and Audit log. Sort A–Z is skipped on an empty lookup list, and other roles get the forbidden state and no tutorial |
| TC-44.4 | AC-44.4 | FE unit | a seen page tutorial; then an open form with its own tutorial | Take a tour starts the page tutorial at step 1; with the form open it replays the form's tutorial; with immediate actions registered it opens a menu of "This page" and each action; focus returns to Take a tour on close |
| TC-44.3 | AC-44.3 | FE unit, E2E | a driver who hasn't seen the driver form and Outbox tutorials (T-7.8), with the trip context and Outbox read from the phone and no network | the first visit to New trip, Edit trip, End trip, New wash, and Outbox shows step 1 of that page's tutorial; seeing one leaves the others unseen; a revisit shows none. Next, Back, Close, and replay on any trip step keep the entered values and the current step. New wash starts its tip inside the open sheet once the form loads, in both the page and sheet presentations, and its Take a tour button replays it. An empty Outbox still gets its entries step. E2E: a new driver's New trip shows the tip; after picking an Origin, a full replay keeps the choice and step 1; a reload shows no tip. For the driver record pages (T-7.3): Home shows its Start trip step with no open trip and its End trip step with one, plus the navigation step; the first visit to Trips, a trip, Wash, and My vehicle shows step 1, a revisit or a second trip shows none, and Take a tour replays from step 1; empty lists and no assigned vehicle still get their tutorial; the installed-app context gets Home's tutorial again after the browser has seen it. E2E (phone): a new driver's Home shows the tip, Next and Close work by tap and keyboard, and a reload shows no tip |
| TC-44.6 | AC-44.6 | FE unit, E2E | a seeded driver with a temporary password; an Admin session that hasn't seen Profile | the forced Change password page shows step 1 of its tutorial; Close dismisses it, and the driver fills the form, saves, and lands on `/m`. Take a tour under the form replays it from step 1, in both forced and normal modes. Profile shows step 1 on first visit and none on a revisit |
| TC-44.5 | AC-44.5 | FE unit, manual | an active tutorial whose second target is not rendered | the tip is a labelled dialog with "Step 1 of N", Back, Next or Done, and Close; missing targets are skipped and none left means no tutorial; blur panels surround the target, absorb clicks, and follow scroll; Esc closes only the tip. Manual: 1440 and 390 px, light and dark, and reduced motion show the same states without animation |
| TC-45.1 | AC-45.1 | FE unit | a page tutorial active, then a form with `action:demo.create` opens | the action tutorial replaces the page tutorial; a page registering during an action never replaces it; `page:demo` and `action:demo.create` keep separate shown flags |
| TC-45.2 | AC-45.2 | FE unit | a form Dialog with "ABC 1234" typed, and an AlertDialog | Next, Back, Close, and Done leave the Dialog and AlertDialog open with their values; submit and confirm run only from their own buttons. The same holds for the compliance, driver, and assignment tutorials (T-7.9): the first opening of Add period, New driver, and Assign shows step 1, typed values survive Next, Back, Close, and the header Take a tour replay, and only Add period, Save, or Assign driver saves; Void period, Deactivate driver, and Release driver confirm only from their own buttons; Anonymize driver stays disabled after Done until the last name is typed; a second opening shows no tip; a first Transfer includes its transfer step; a deactivation that updates the open dialog's driver leaves the Activate tutorial unseen. For job orders (T-7.10), the first Return, Start, Hold, Complete, and Cancel dialogs show step 1, keep their typed note or reason through Next, Back, and replay, and confirm only from their own button; Remove receipt removes only from its own button. For T-7.11 to T-7.14, the first New entry, Add invoice, Complete for the driver, Edit checklist, New car wash, New and Edit spare part, Record movement, New vendor, Edit mechanic, Add user, Reset password, Deactivate, Rename, and Discard dialogs show step 1; New entry, Complete for the driver, Record movement, New vendor, and Rename keep their typed values through Close and the Take a tour replay; Add invoice, Add vendor, Reset and generate password, Deactivate user, and Discard save or confirm only from their own button; switching the movement type starts that type's tutorial once; the photo tip shows only where the office opts in; Add user starts its own tutorial and Create login keeps its own; a shown temporary password starts its tutorial and leaves Copy available; the iPhone install card starts its tutorial. For vehicles (T-7.4): the first New vehicle opening shows step 1 even after `page:vehicles` was seen; a plate typed and Company switched to Personal survive Next, Back, Close, Done, and the header Take a tour replay, the Dialog stays open, and only Register vehicle sends `POST /vehicles`; Edit vehicle and Set manual status start their own tutorials and save or confirm only from Save changes or Set status; the first Clear manual status shows its tip and sends `DELETE` only on Continue, and a Take a tour menu replay on Vehicles ends with Done and sends nothing |
| TC-45.3 | AC-45.3 | FE unit | a seen form tutorial | opening the form again shows no tip; the dialog's Take a tour link replays it from step 1 and keeps typed values |
| TC-45.4 | AC-45.4 | FE unit | an unseen guarded immediate action (Download PDF) | the first click shows the tutorial and doesn't run; Cancel never runs; a double-clicked Continue runs it once; later clicks run directly; a replay from the Take a tour menu runs it only on Continue. With several Download buttons on screen (T-7.9), a first click on any of them shows the tip on that button and Continue downloads its own file, also after another copy has unmounted; the menu replay ends with Done and downloads nothing. For job orders (T-7.10), a first Submit, Approve, Resume, Print, or Attach receipts shows the tip and doesn't run, Continue runs it once (Print opens the PDF in a new tab, Attach opens the file chooser), and clicking the highlighted button again while the tip is open doesn't run it twice; from a Job orders row menu the tip points at that row's ⋯ button and Continue runs that row's action. For T-7.12 to T-7.14, a first Download .xlsx, Send now, Sign out, or lookup Active switch shows the tip and doesn't run; Continue downloads, sends, signs out, or switches that value once; after a Cancel, the next Download .xlsx runs directly |

### 3.2 Business-rule and constraint test cases
| Test case | Covers | Level | Expected |
|---|---|---|---|
| TC-BR-01 | BR-01 | API | Deactivating or demoting the last active Admin returns 422 LAST_ADMIN; users have no delete endpoint |
| TC-BR-04 | BR-04 | API, DB | Granting approval to a Driver returns 422; the CHECK constraint rejects it at the database too |
| TC-BR-05 | BR-05 | Unit, API | `plateKey` normalization: "nbc-1234", "NBC 1234", "NBC1234" collide; check runs on create and edit |
| TC-BR-07 | BR-07 | Unit | Status priority table: manual > repair > maintenance > assigned > available; repair beats maintenance with two open job orders |
| TC-BR-07a | BR-07a | API | Personal vehicles are refused by assignments, job orders, checklists, car washes, compliance, and stock issue (422 VEHICLE_NOT_COMPANY) |
| TC-BR-08 | BR-08, BR-09, BR-40 | Unit | Table-driven: Missing, Upcoming, Active, Expiring (30 days, and a changed window), Expired; end date today is still covered (Expiring soon, 0 days left) and tomorrow Expired; overall maps Upcoming to Missing; continuous coverage across an Upcoming period; overall counts top load only where BR-40 applies (NOT_APPLICABLE ignored) |
| TC-BR-10 | BR-10 | API, DB | Voided periods stay listed, can't be edited (422 PERIOD_VOIDED), and their document stays downloadable |
| TC-BR-15 | BR-15 | Unit | km/L with readings before and inside the range, with only in-range readings, and with fewer than two readings (null) |
| TC-BR-16 | BR-16, BR-25, BR-30, BR-33 | API | No delete endpoints exist for fuel entries, drivers, assignments, car washes, vendors, mechanics, lookups (405/404 on DELETE) |
| TC-BR-17 | BR-17 | API | Fuel for a Disposed vehicle, an inactive container, or a newly chosen inactive driver returns 422; an entry keeps its own inactive driver |
| TC-BR-19 | BR-19 | API | Numbers restart at 0001 per year of dateRequested; `number` isn't accepted in create or update bodies, `numberSeq` is accepted on create and by `POST /job-orders/{id}/number` but not in update bodies; changing dateRequested doesn't change the number |
| TC-BR-21 | BR-21 | API | Completed and Cancelled job orders reject PATCH and material changes (422 JOB_ORDER_LOCKED); receipts can still be attached to Completed, and the number can still be changed on both |
| TC-BR-22 | BR-22 | API | Completing issues every linked line in one transaction; one short part rolls back the status change and every issue; a part issued by hand, partly returned, is issued only for what's left; a part deactivated during the work is still issued |
| TC-BR-23 | BR-23 | API | Each transition writes one event with actor, from, to, and note |
| TC-BR-24 | BR-24 | API, DB | Partial unique indexes reject a second current assignment per driver and per vehicle even when two requests race |
| TC-BR-27 | BR-27 | API, DB | Two simultaneous checklist creates for one vehicle: one 201, one 422 CHECKLIST_OPEN_EXISTS |
| TC-BR-45 | BR-45 | API | Two simultaneous checklist creates for one driver on two vehicles: one 201, one 422 |
| TC-BR-31 | BR-31, AC-34.6 | API, DB | `currentStock` always equals the ledger sum; 10 parallel issues never take stock below zero (CHECK and row lock) |
| TC-BR-34 | BR-34, BR-35 | API | A lookup of the wrong type is refused (422 LOOKUP_TYPE_MISMATCH); deactivated values aren't accepted (422 INACTIVE_REFERENCE) but stay on past records |
| TC-BR-38 | BR-38 | FE unit | Waiting entries of another user on the same phone are neither sent nor changed while a different user is signed in; they're sent after their own user signs in |
| TC-BR-41 | BR-41 | Unit, API | The current license is the non-voided entry with the latest expiry, newest `createdAt` on a tie; an early renewal becomes current at once; entries have no delete endpoint; voiding needs a reason (400 without one) |
| TC-BR-43 | BR-43 | Unit, API | Job order, stock movement, trip, and car wash dates on 1 January 2000, the day before it, today, and tomorrow (Asia/Manila); then an edit that keeps an older stored date | dates from 2000 through today save; the others return 400 on their field; the unchanged stored date saves |
| TC-BR-44 | BR-44 | Unit, API | A driver turning 18 today and one turning 18 tomorrow; a license issued on the birthdate, tomorrow, and in between; then an edit that keeps older stored dates | the first driver and the date in between save; the others return 400 on their field; the unchanged stored dates save |
| TC-DB-01 | Data model §5 | DB | Exclusion constraint rejects overlapping ACTIVE periods per vehicle and type; voided periods don't block |
| TC-DB-02 | Data model §5 | DB | Vehicle ownership CHECKs reject company fields on personal vehicles and vice versa; fuel consumer CHECK rejects both or neither of vehicle and container |
| TC-DB-03 | BR-41, data model `DriverLicense` | DB, API | The `driver_licenses` migration, applied to a database holding a driver with an expiry and front and back images, leaves that driver with one non-voided entry holding the same expiry and images, `createdBy` null, and `createdAt` equal to the driver's; `GET /drivers/{id}/licenses` returns it as current |
| TC-NUM-01 | AC-17.2 | API | 20 parallel job order creates get 20 distinct consecutive numbers, with no retries |
| TC-IDEM-01 | API conventions | API | Repeating POST /fuel-entries, /job-orders, /checklists, /checklists/{id}/complete, /car-washes, /stock-movements with the same Idempotency-Key within 8 days returns the first response and creates one row |
| TC-IDEM-02 | API conventions | API | Repeating a saved create with the same Idempotency-Key and different data returns 422 `IDEMPOTENCY_KEY_REUSED`; an answered warning, an Outbox resend, and a key saved before the data was compared still return the first response |
| TC-CONF-01 | API conventions | API | Each warning code returns 422 CONFIRMATION_REQUIRED first and succeeds when resent with that code in `confirmWarnings`; an unrelated code doesn't satisfy it |
| TC-FILE-01 | ADR-0004 | API | Uploads: over-size and wrong real type (renamed .exe as .pdf, SVG, HTML) rejected; a file of another category or already used is refused by the record (422 FILE_CATEGORY_MISMATCH); unreferenced uploads are removed by the cleanup job after 24 h |
| TC-FILE-02 | NFR-03 | API | `GET /files/{id}` returns 404 when the caller can't read the owning record (another driver's odometer photo, license images for a Viewer) and sets Content-Disposition and nosniff |
| TC-FILE-03 | ADR-0011 | Unit, staging | The S3 adapter writes and reads existing storage keys, maps a missing object to 404, and reports unavailable storage to readiness. After verifying the copied objects, users can open migrated attachments and upload and retrieve a new attachment through the API. |
| TC-SESS-01 | ADR-0002 | API | Session cookie is HttpOnly, Secure, SameSite=Lax; office idle timeout after 12 h and absolute 7 days; driver session survives 12 h idle; logout, deactivation, and password change revoke sessions |
| TC-CSRF-01 | ADR-0002 | API | State-changing requests without or with a wrong `X-CSRF-Token` return 403 CSRF_TOKEN_INVALID; login checks Origin |
| TC-CSRF-02 | NFR-11, ADR-0002 | FE unit, E2E | After the session is replaced from another tab, an open form saves once when the same person signed in, and keeps its values and sends nothing more when someone else did; a form then opened by a link in the old tab follows the same rule, and so do uploads |
| TC-MUST-01 | BR-03 | API | With mustChangePassword, every endpoint except /auth/me, /auth/password, /auth/logout returns 403 PASSWORD_CHANGE_REQUIRED |
| TC-AUD-01 | AC-40.1, AC-40.5 | API, DB | Each audited action writes one entry in the same transaction (rolled-back actions write none); the app's database role can't UPDATE or DELETE audit rows |
| TC-JOB-01 | ADR-0006 | Unit, API | Reminder digest runs once per day even when triggered twice in parallel; FAILED runs retry on the next tick; the run log shows status and attempts |
| TC-JOB-02 | Tech design §8 | API, DB | The 02:00 Manila job repairs a drifted `derivedStatus`, logs `vehicle.status_drift`, and records before and after values in the audit trail |
| TC-JOB-03 | ADR-0006, AC-13.6 | API | A run left RUNNING for 15 minutes is taken over once, even when triggered twice in parallel; a newer one is skipped; an attempt that finishes late doesn't overwrite the one that took over |
| TC-RPT-01 | AC-39.2 | API | Every report type returns a valid .xlsx (opened with exceljs in the test) with the expected sheets and headers; personal fields masked for Viewer and Maintenance Officer |
| TC-RPT-02 | AC-39.5 | API | Check preview and workbook worksheet order, headers, ordered matching rows, applied filters, the 20-row cap, and empty results. |
| TC-RPT-03 | AC-39.6 | API | Verify report permissions, personal-field masking, required vehicle and invalid filters, no caching, and unchanged export audit counts. |
| TC-PDF-01 | AC-23.1, AC-23.3 | API | The job order PDF is valid A4 on every page. Long orders run to more pages with nothing shortened; 401 without a session, 403 for a Driver, 404 for an unknown job order |
| TC-PDF-02 | AC-23.6, ADR-0015 | Unit, API | An encrypted PDF receipt, a PDF with no pages, a PDF whose pages can't be embedded, and a damaged file each print one placeholder page and the request still returns 200; a rotated 4000×3000 photo and a receipt with a 255-character file name each take exactly one page |
| TC-PDF-03 | AC-23.4 | Unit | The amount in words covers zero, one peso, centavos, thousands, and millions from the decimal string |
| TC-UI-01 | AC-03.1, AC-03.2 | FE unit, E2E | Add user Dialog: a valid create shows the temporary password once with a copy button and adds the row; CONFLICT shows "Username already taken" on the field; a failed save keeps the entered values |
| TC-UI-02 | AC-03.4, AC-03.6 | FE unit | Row Actions menu: Edit, Reset password, Deactivate or Activate, and View details open the right Dialog or page; focus returns to the menu button when the Dialog closes |
| TC-UI-03 | AC-03.5, BR-01 | FE unit | Edit Dialog sends only changed fields; LAST_ADMIN shows as an Alert in the form and the Dialog stays open |
| TC-UI-04 | AC-03.1, AC-03.6 | FE unit, E2E | User detail page: shows Person (with the full name) and Access as read-only fields with "—" for empty values and the temporary-password status; Edit user opens the Edit Dialog and the page updates after saving; Deactivate is in the ⋯ menu |
| TC-UI-05 | US-17, US-21 | FE unit | Job order detail page: an empty Work section shows "No work recorded yet."; long text keeps its line breaks; People shows only when the timeline has no Created event or can't load |
| TC-UI-06 | US-06 | FE unit | Vehicle profile: the details card shows above the tabs for Company and Personal vehicles |
| TC-UI-07 | US-14, US-29, US-32, US-35 | FE unit | Fuel, spare part, car wash, and trip checklist detail pages: fields show in the shared cards with "—" for empty values; long text keeps its line breaks; the fuel card doesn't repeat the header |
| TC-UI-08 | NFR-11 | E2E | On a 320 px phone, the message about a trip that is still open and the message under a refused photo show in full |
| TC-UI-09 | AC-38.1, NFR-09 | E2E | At 768 and 820 px wide, the dashboard doesn't scroll sideways, the account menu is fully visible, and every fleet status label shows in full |
| TC-UI-10 | US-33, US-36 | FE unit | Edit Dialogs for spare parts, vendors, and mechanics send only the changed fields, with an emptied field as null, even when the part was updated while its Dialog was open; saving with no changes closes the Dialog without a request. Profile also sends only the changed fields, and nothing without a change |
| TC-UI-11 | NFR-10 | FE unit, E2E | The hidden fuel chart takes no keyboard focus; the job order tabs control the panel with the list; the scrolling materials table takes keyboard focus and has a name; New trip, End trip, a trip's page, and Edit trip keep their main heading while loading and when there is nothing to show or fill in; a taken username and a wrong current password take focus; New car wash has a main heading; a page has one main heading after a failed load |
| TC-UI-12 | NFR-11 | FE unit, E2E | With unsaved changes in an office or driver form, closing its Dialog or Sheet (Escape, Close, Cancel), a link, Back, plate search, and sign-out ask "Discard your changes?", and a reload shows the browser's own warning; Keep editing keeps the values. Nothing asks when nothing was changed, after a save, or after the entry went to the Outbox, and discarding completes the action. A failed background refresh keeps an open form and its values. Leaving the page while a save is running asks, and a rename on Lookups survives a change to another value |
| TC-UI-13 | US-28, NFR-11 | FE unit | The driver Home keeps the registration and insurance rows while the vehicle loads and when it fails, so the trip button stays in place |
| TC-UI-14 | AC-02.4, NFR-10, NFR-11 | FE unit, E2E | Account settings opens from the sidebar's account menu and Ctrl+Shift+, but never over another dialog; a draft survives switching sections; search moves focus to the chosen setting; focus returns to the account menu; `/profile` opens it for every role; going to another page closes it; the collapsed sidebar survives a reload; and on a phone it fills the screen without sideways scrolling, and Sign out works inside the navigation Sheet. Drivers open it from the phone header with only their own items; a trip form behind it keeps its choices; at 320 px it doesn't scroll sideways; and offline Home doesn't open with settings showing |
| TC-ANON-01 | NFR-08, BR-41 | API | Anonymizing an inactive driver with a current, a voided, and an edited entry deletes every entry's front and back images and the replaced ones; the entries stay with `front` and `back` null, and `GET /files/{id}` returns 404 for each deleted image |
| TC-LOG-01 | NFR-03 | API | Logs from a sign-in and a driver create contain no password, cookie, name, contact number, or license number (pino redact) |

## 4. Access control matrix
Expected status per role for a valid request. "own" means filtered to the user's own records by CASL conditions; a record outside the filter returns 404. Anonymous gets 401 everywhere except the public endpoints. Every row is an API test (TC-AC-*), and the `AbilityFactory` unit matrix covers the same rules per subject.

| Endpoint or page | Admin | Fleet Officer | Maintenance Officer | Viewer | Driver | Anonymous |
|---|---|---|---|---|---|---|
| `POST /auth/login`, `GET /health/*` | 200 | 200 | 200 | 200 | 200 | 200 |
| `GET /auth/me`, `PATCH /auth/profile`, `POST /auth/password`, `POST /auth/logout` | 200 | 200 | 200 | 200 | 200 | 401 |
| `/users*`, `/settings`, `POST`/`PATCH /lookups`, `GET /audit-logs`, `POST /drivers/{id}/anonymize` | 200 | 403 | 403 | 403 | 403 | 401 |
| `GET /lookups` | 200 | 200 | 200 | 200 | 200 | 401 |
| `GET /vehicles`, `GET /vehicles/{id}` | 200 | 200 | 200 | 200 | 200, assigned vehicle only (others 404) | 401 |
| `POST`/`PATCH /vehicles`, manual status | 200/201 | 200/201 | 403 | 403 | 403 | 401 |
| `GET /vehicles/{id}/summary`, `/history` | 200 | 200 | 200 | 200 | 403 | 401 |
| `GET /compliance`, periods list, `GET /reminders*` | 200 | 200 | 200 | 200 | 403 | 401 |
| Create, update, void period | 200/201 | 200/201 | 403 | 403 | 403 | 401 |
| `GET /drivers`, `GET /drivers/{id}` | 200, all fields | 200, all fields | 200, masked license, no birthdate, contact, images | 200, masked as Maintenance Officer | 403 | 401 |
| Create, update, deactivate, activate driver | 200/201 | 200/201 | 403 | 403 | 403 | 401 |
| `GET`/`POST /drivers/{id}/licenses`, `PATCH /driver-licenses/{id}`, void license | 200/201 | 200/201 | 403 | 403 | 403 | 401 |
| `GET /assignments` | 200 | 200 | 200 | 200 | 403 | 401 |
| `POST /assignments`, end assignment | 201/200 | 201/200 | 403 | 403 | 403 | 401 |
| `GET /fuel-entries*` | 200 | 200 | 403 | 200 | 403 | 401 |
| Create, update fuel entry | 201/200 | 201/200 | 403 | 403 | 403 | 401 |
| `GET /job-orders*` (list, detail, events, receipts, PDF) | 200 | 403, or 200 with the approval permission | 200 | 200 | 403 | 401 |
| Create, update job order; submit, start, hold, resume, complete, cancel; attach or remove receipts | 200/201 | 403 | 200/201 | 403 | 403 | 401 |
| Approve, return job order | 200 with the flag, else 403; 403 on own submission or change | same | same | same (only change a Viewer can make) | 403 | 401 |
| `GET /spare-parts*`, `GET /stock-movements` | 200 | 403 | 200 | 200 | 403 | 401 |
| Create, update part; create stock movement | 201/200 | 403 | 201/200 | 403 | 403 | 401 |
| `GET /vendors*`, `GET /mechanics*` | 200 | 403 | 200 | 200 | 403 | 401 |
| Create, update vendor or mechanic | 201/200 | 403 | 201/200 | 403 | 403 | 401 |
| `GET /checklists*`, `GET /car-washes*` | 200 | 200 | 200 | 200 | 200, own only (others 404) | 401 |
| `GET /checklists/new-context`, `POST /checklists` | 200/201 | 403 | 200/201 | 403 | 200/201 for self; `driverId` of someone else ignored | 401 |
| `PATCH /checklists/{id}`, complete | 200 | 403 | 200 | 403 | 200 own OPEN; 403 own COMPLETED; 404 others | 401 |
| `POST`/`PATCH /car-washes` | 201/200 | 403 | 201/200 | 403 | 201/200 own; 404 others | 401 |
| `GET /car-washes/vehicle-options` | 200 | 403 | 200 | 403 | 200, limited vehicle references | 401 |
| `POST /files` by category | all | LICENSE_IMAGE, COMPLIANCE_DOCUMENT | JOB_ORDER_RECEIPT, ODOMETER_PHOTO, CAR_WASH_PHOTO | 403 | ODOMETER_PHOTO, CAR_WASH_PHOTO | 401 |
| `GET /files/{id}` | owning record readable | same | same | same, never license images | own checklist and car wash files only | 401 |
| `GET /dashboard` | 200, all sections | 200, no job order or parts sections | 200, no fuel section | 200, all sections | 403 | 401 |
| `GET /reports/{type}` | 200 all | 200 all | 200 for the 6 maintenance types, 403 others | 200 all | 403 | 401 |
| `GET /reports/{type}/preview` | 200 all | 200 all | 200 for the 6 maintenance types, 403 others | 200 all | 403 | 401 |
| Pages: `/m/*` | redirect to /dashboard | same | same | same | 200 | redirect to /login |
| Pages: office routes | per the rows above | per rows | per rows | per rows | redirect to /m | redirect to /login |

**Ownership and field cases** (API, plus `AbilityFactory` units):
- Driver A can't read, update, or complete driver B's checklist or car wash (404), and can't download B's odometer photo (404).
- A Driver can't change the vehicle of a checklist when assigned (422 VEHICLE_NOT_ALLOWED_FOR_DRIVER), and without an assignment can only pick eligible vehicles.
- An approver can't approve their own submission or change (403 with the reason); a Fleet Officer approver can read the job order they approve.
- The approval permission adds nothing on license entries: a Maintenance Officer or Viewer approver gets 403 on all four license endpoints.
- Field writes: a Maintenance Officer sending driver fields gets 403; nobody can set `currentStock`, `number`, `derivedStatus`, or `status` directly (400 VALIDATION_FAILED for unknown fields).
- Role or flag changes apply on the next request (AC-01.4); deactivated users get 401 on their next request.
- Tenancy: single tenant, no tenant cases.

## 5. Critical journeys (Playwright)
| # | Journey | Stories | Spec file | Projects |
|---|---|---|---|---|
| J1 | Sign in, forced password change for an Admin-created user, role-based landing | US-01, US-02 | `e2e/auth.spec.ts` | desktop Chromium |
| J2 | Driver trip: start trip (vehicle, odometer photo, 11 items, tools, remarks), then end trip with odometer out. Sets up its own driver, vehicle, assignment, and Driver login through the API as `users.admin.test` | US-27, US-28 | `e2e/driver-trip.spec.ts` | Pixel 7, iPhone 14 |
| J3 | Job order: create with a stock part, submit, approve as a second user, start, complete (stock issued, vehicle status changes), attach receipt, print PDF | US-17 to US-23 | `e2e/job-order-lifecycle.spec.ts` | desktop Chromium |
| J4 | Fuel entry with an odometer jump confirmation, then add the sales invoice | US-14, US-15 | `e2e/fuel-entry.spec.ts` | desktop Chromium |
| J5 | Registration renewal: follow the dashboard's Expiring soon count, find the vehicle on the Compliance board, add the next period, and confirm the Compliant badge; then add a top load period to a top load vehicle and confirm it counts | US-09, US-10, US-12, US-38, US-46 | `e2e/compliance-renewal.spec.ts` | desktop Chromium |
| J6 | Driver car wash with a photo | US-31 | `e2e/driver-car-wash.spec.ts` | Pixel 7, iPhone 14 |
| J7 | Assign, transfer, and release a driver; vehicle status follows | US-26 | `e2e/assignments.spec.ts` | desktop Chromium |
| J8 | Preview a vehicle summary, switch worksheets by keyboard, refresh after changing dates, and verify its workbook. Download each report type the role may use and verify the files. | US-39 | `e2e/reports.spec.ts` | desktop Chromium |
| J9 | Admin opens a driver record without a login, adds a renewed license and sees the new expiry and two history entries (US-47), chooses Create login, checks the prefilled name, and creates the Driver login; the driver signs in, changes password, lands on /m | US-03, AC-25.6 | `e2e/admin-driver-login.spec.ts` | desktop Chromium, then Pixel 7 |
| J10 | Installable driver app: the manifest loads without a session; a Driver signs in, the service worker caches the `/m` they landed on, they go offline and reload `/m`; `/login` offline shows the offline page | US-41 | `e2e/driver-install.spec.ts` | Pixel 7, iPhone 14 (offline steps on Chromium only) |
| J11 | Offline driver entries: start and end a trip without signal, reconnect, and verify that both submissions settle on one checklist. Correct a refused start or wash, retry a future capture without replacing its upload, and verify recovery for uncertain requests, missing or attached uploads, and changes made in a second tab. | US-42, US-43 | `e2e/driver-offline.spec.ts` | Pixel 7 |
| J12 | Save an unrelated edit to an imported fuel entry, driver, office wash, checklist, or editable job order, then repair its historical date and verify attachments and other saved values. | US-14, US-18, US-25, US-30, US-31 | `e2e/legacy-validation.spec.ts` | desktop Chromium |

Each journey seeds its own data through the API (or uses the seeded role accounts) and doesn't depend on another journey. J1, J2, J4, J6, J7 run `@axe-core/playwright` on each step (NFR-10). The journeys attach photo fixtures with `setInputFiles`.

The project column describes the standard run. The full run executes J1–J11 against separate seeded stacks for Chromium, Firefox, and WebKit. Office journeys start on desktop. Driver journeys J2 and J6 use Pixel 7 (Chromium), a phone-sized Firefox viewport, and iPhone 14 (WebKit). J9 opens the driver login in a phone-sized context on the same browser engine as its office steps.

The vendor and mechanic directory workflow (US-36) is covered by `e2e/maintenance-directory.spec.ts` on desktop Chromium. It exercises creation, search, editing, deactivation, and reactivation.

The spare parts workflow (US-33–US-35) is covered by `e2e/spare-parts.spec.ts` on desktop Chromium. It covers catalog creation and editing, the four movement types, filtering, and the Company vehicle Parts tab.
The Issue step also verifies that a stock movement can link to an open job order for that vehicle.

The Milestone 0 J1 runner uses isolated PostgreSQL accounts for the seeded Admin and Driver. The Admin starts with a temporary password so J1 can exercise the forced-change flow before the Admin user-management API is built. The browser reaches both built apps at one HTTPS origin.

J1 also checks that the office sidebar keeps its links accessible in icon mode, and that the phone drawer opens and closes during navigation. Its Admin steps run as five serial tests (password change, navigation, tablet layout, edit an account, add an account) that share the session from the password change, so each stays well inside the 30 s test timeout and the suite stays within the 20 sign-ins per IP (AC-01.5).

Every Playwright stack uses the API's limits of 20 sign-ins per IP and 5 per username in 15 minutes (AC-01.5). The role setup project signs in the seeded Admin, Fleet Officer, and Maintenance Officer once. The standard CI suite runs desktop Chromium, Pixel 7, and iPhone 14 as separate parallel jobs with one worker each. Each job has its own database, API, and role sessions. J10 and J11 offline cases require the production build and Chromium. The legacy date fixtures use `DATABASE_URL` for the dedicated loopback Playwright database.

The validation journeys also cover the 500-character Assign and Release note cap, inline focus and draft retention, exact fuel and job-order amounts, and the submitted odometer and distance confirmation codes. The mobile trip and wash journeys verify required-field focus before saving a corrected draft.

## 6. Non-functional tests
| NFR | Method | Target | When |
|---|---|---|---|
| NFR-01 Performance | k6 on staging seeded with 300 vehicles, 100 users, and 5 years of fuel, job orders, checklists; 50 virtual users over a mixed scenario (lists, profiles, dashboard, creates) for 10 minutes, plus a one-year report export per type | p95 < 500 ms for API calls; each report < 10 s | Once before go-live; before releases touching heavy queries |
| NFR-02 Mobile performance | Built-app J2 on the Pixel 7 performance project. Apply Fast 3G (150 ms latency, 1.6 Mbps down, 750 Kbps up) and 4× CPU slowdown after sign-in. Time navigation to `/m/trips/new` through the first successful Origin selection. Check upload bytes and decode the saved JPEG. | Form interaction < 3 s; uploaded photo ≤ 1600 px on its longest side and ≤ 400,000 bytes | Weekly and each release |
| NFR-03 Privacy | API tests TC-FILE-02, TC-LOG-01, field-rule rows in §4; manual check that no upload path is reachable through Caddy | All pass; no file served without the API | CI; at each release on staging |
| NFR-04 Security | API tests TC-SESS-01, TC-CSRF-01, rate limit (TC-01.5), 401/403 matrix; `pnpm audit --prod` in CI; header check (helmet, HSTS) on staging with `curl -I` | No high or critical findings; headers present | CI; each release |
| NFR-05 Availability | Uptime Kuma monitors on the web URL and `/api/health/ready` with alerts | Alert reaches the team within 2 minutes of an outage; 99.5% monthly in business hours | Set up before go-live; reviewed monthly |
| NFR-06 Backup and recovery | Restore drill: restore the latest nightly database dump and uploads archive to a scratch server, run the smoke tests | Restore within 4 hours, data at most 24 hours old | Before go-live, then quarterly |
| NFR-07 Audit | TC-AUD-01 plus spot checks of the audit log after the UAT script | Every audited action present, append-only | CI; UAT |
| NFR-08 Retention | API test of anonymize (personal fields replaced, license files of every license entry deleted (TC-ANON-01), audit entry written) | Pass | CI |
| NFR-09 Compatibility | Weekly full Playwright run on Chromium, Firefox, WebKit; manual UAT on drivers' real Android and iPhone devices | All journeys pass | Weekly; UAT |
| NFR-10 Accessibility | axe in J1, J2, J4, J6 and on the job orders list, the job order detail, and the vehicle page; keyboard-only walk-through of the five key flows in UAT | No serious or critical axe violations; all key flows usable by keyboard | CI; UAT |
| NFR-11 Usability | UAT: a driver who hasn't seen the app files a checklist unaided, timed; failed-save cases keep form values (frontend unit tests) | Under 3 minutes; no data lost on failed saves | UAT; CI |
| NFR-12 Localization | Unit tests for date, money, and odometer formatting and for Asia/Manila "today" around midnight UTC+8 | "24 Nov 2026", "₱1,234.50"; compliance flips at Manila midnight | CI |
| NFR-13 Scale | Covered by the NFR-01 load test at 300 vehicles and 100 users | Same targets | Before go-live |

### 6.1 Load test run notes (NFR-01, NFR-13)
- **Dataset:** `pnpm run db:seed:volume` in `backend/` generates 300 vehicles, 100 users, and 5 years of fuel entries, job orders, checklists, and car washes. Every row is tagged (`load.` usernames, `LT` plates), and `pnpm run db:wipe:volume` deletes only tagged rows, so the UAT seed stays.
- **Scenario:** `loadtest/k6/mixed.js` (see `loadtest/README.md`). 50 virtual users for 10 minutes over lists, vehicle profiles, the dashboard, and fuel-entry creates, plus a one-year export of each report type. Thresholds: `p(95) < 500 ms` on API calls, each report `< 10 s`.
- **CI:** the `Load test` workflow runs the same seed and scenario on a GitHub runner weekly, on demand, and on PRs that change the load test. It's a regression check; the staging run signs off NFR-01.

| Run | Date | Environment | API p95 | Slowest report | Result | Notes |
|---|---|---|---|---|---|---|
| Local, before staging (#57) | 2026-12-06 | Windows dev machine, PostgreSQL 19, one API process | 26.6 ms (p99 44 ms) | 4.2 s (checklists) | Pass | 32,313 checks, 0 failures; API max 3.2 s while the checklist export ran. Added index `checklists (started_at, id)` first: default list 156 → 31 ms |
| CI, batched exports without index (#171) | 2026-12-08 | GitHub runner, [run 47969350261](https://github.com/vitalminds-devops/ignition/actions/runs/47969350261) | 73 ms | 9.5 s (checklists, 39,446 rows) | Pass | 32,012 requests, 0 failed, no 5xx in the API log (the run before the fix had 21 × 500 during the checklists export). Checklists export slowed from 5.8 s because each 2,500-row page re-sorted its rows |
| CI, batched exports with index (#171) | 2026-12-08 | GitHub runner, [run 47972988169](https://github.com/vitalminds-devops/ignition/actions/runs/47972988169) | 55 ms | 8.2 s (checklists, 39,446 rows) | Pass | 32,516 requests, 0 failed, no 5xx or errors in the API log. Added index `checklists (started_at DESC, id)` for the export's page order; other reports under 2 s |
| Staging, first release | – | staging | – | – | – | To be recorded by the dev after the staging run |

## 7. Test data
- **Factories** (`backend/test/factories/`, `@faker-js/faker` with a fixed seed): user (per role, with or without the approval flag), driver (with license dates relative to a fixed "today"), lookup value per type, company and personal vehicle, compliance period (by coverage state), assignment, fuel entry (with an odometer sequence helper), job order (by status, with materials, optionally linked to parts), checklist (open, completed, flagged, overdue), car wash, spare part with a stock helper that writes ledger rows, vendor, mechanic, uploaded file (small generated PNG and PDF fixtures).
- **Seeded test accounts** (development, CI, and staging only; passwords from the environment, never committed): `admin.test`, `users.admin.test` (a second Admin for J9, so J1 can change `admin.test`'s password in parallel), `fleet.test`, `maint.test`, `maint.approver.test`, `fleet.approver.test`, `viewer.test`, `viewer.approver.test`, `driver.assigned.test` (linked to a driver with a vehicle), `driver.pool.test` (linked to a driver without a vehicle), `inactive.test`.
- **Seed scenarios:** development seed (data model §7) covers every status. Staging for UAT gets the same seed; the load-test dataset (300 vehicles, 5 years) is generated by a separate script and wiped after the run.
- **Time:** unit and API tests fix "today" (fake timers and an injectable clock) so compliance and expiry tests don't depend on the run date.
- **Fake data only.** No production data in any environment below production. No real names, plate numbers, or license numbers in fixtures.

## 8. Environments and criteria
| Environment | Branch | Entry criteria | Exit criteria |
|---|---|---|---|
| Local and CI | task branch → `development` | Code complete; migrations reviewed | Typecheck, lint, unit and API tests green for changed apps; Playwright specs for changed flows green; coverage ≥ 80% on backend services and shared utils; `pnpm audit --prod` with no high or critical findings |
| Local Windows development | `development` | PR merged and CI green | Check all three health endpoints manually. For Milestone 0, verify seeded Admin sign-in, password change, and the empty dashboard. |
| Staging (UAT) | `staging` | Release candidate deployed with migrations; staging seeded; full Playwright run on three browsers green; load test done (first release) | UAT script passed by the dev and one user per role (fleet office, motorpool, one or two drivers on their own phones); no open blocker or major defect; the dev signs off |
| Production | `main` | UAT signed off; backup taken before migrations | Smoke tests pass: health endpoints, Admin sign-in, dashboard loads, one read per module, driver sign-in on a phone; Uptime Kuma green |

Review `Ignition CI` on PRs to `development`, `staging`, and `main` before merging. The developer waived GitHub branch protection for this private repository. The workflow reports backend, frontend, built-app Playwright, and Docker smoke results. The standard browser run uses desktop Chromium, Pixel 7, and iPhone 14, one job each. The weekly run on `development` and the manual `Playwright browsers` run use isolated jobs for Chromium, Firefox, WebKit, and the Pixel 7 performance check.

**UAT script** (run on staging, each step recorded pass or fail with notes):
1. Admin: create users for each role, including a Driver linked to a driver record and one approver per role; set the reminder window.
2. Fleet Officer: register company and personal vehicles with first papers; add drivers with license images; assign, transfer, release; record fuel for a vehicle and a container, trigger the odometer warning, add an invoice later; renew a registration early; open the expiring list and confirm the reminder email arrives at the staging inbox.
3. Driver (own phone): sign in, change password, start a trip with an odometer photo and one item marked For repair, end the trip; record a car wash.
4. Maintenance Officer: open the flagged checklist and create a job order; add materials with a stock part; submit; receive stock for the part.
5. Approver (a different user): return once with a note, then approve after resubmission; confirm self-approval is refused.
6. Maintenance Officer: start, hold, resume, complete (stock issued); attach receipts; print the PDF.
7. Viewer: browse the dashboard and vehicle profiles; confirm nothing can be changed and license details are masked.
8. Everyone: export the reports their role allows and open them in Excel; check the audit log as Admin.

## 9. Risks and open questions
- Risk: E2E flakiness on WebKit phone profiles with camera inputs. Mitigation: photo steps use `setInputFiles` with fixtures; real camera capture is checked in UAT on real phones.
- Risk: time-dependent rules (compliance, overdue trips, numbering per year) failing around midnight or year end. Mitigation: injectable clock and table tests at boundaries (Manila midnight, 31 Dec → 1 Jan).
- Risk: the load-test dataset differs from real usage. Mitigation: repeat the load test after the first month using real volumes as a guide.
- No open questions.

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-26 | First draft |
| 0.2 | 2026-11-27 | Record the Windows smoke checks and manual GitHub CI review. |
| 0.3 | 2026-12-11 | Document the Compose stack, image tags, Caddy routing, volumes, and Docker smoke checks (#6). |
| 0.3 | 2026-12-11 | Record required CI and standard and weekly browser coverage (#7). |
| 0.3 | 2026-12-11 | Document the authenticated shell test accounts and same-origin HTTPS runner (#13). |
| 0.3 | 2026-12-11 | Define compliance status priority, period overlap and constraints, list behavior, and initial periods (#22). |
| 0.3 | 2026-12-11 | Document the vehicle profile, compliance tab and board, and the renewal browser journey (#23). |
| 0.3 | 2026-12-11 | Add the assignment journey and accessibility coverage (#29). |
| 0.3 | 2026-12-11 | Document directory form redirects and vendor and mechanic workflow coverage (#34). |
| 0.3 | 2026-12-11 | Cover spare parts form redirects, the job order picker, and the stock movement journey (#36). |
| 0.3 | 2026-12-11 | Document job order draft rules, checklist and stock links, odometer warnings, and linked issuance coverage (#37). |
| 0.3 | 2026-12-11 | Document receipt relations and actions, print overflow, and maintenance totals and coverage (#39). |
| 0.3 | 2026-12-11 | Document the job order status filter, approvals link, and list and form tests (#40). |
| 0.3 | 2026-12-11 | Document job order actions, receipts, approval and completion workflows, and their browser and component coverage (#41). |
| 0.3 | 2026-12-11 | Document driver-link validation and the database constraint, plus the seeded sign-in and office redirect journey (#42). |
| 0.3 | 2026-12-11 | Document driver trips, trip forms and edits, and API setup for the trip browser journey (#45). |
| 0.3 | 2026-12-11 | Document searchable car wash vehicle options, My vehicle, and the driver car wash journey (#48). |
| 0.3 | 2026-12-11 | Document inline dashboard retries and the dashboard-to-renewal browser journey (#50). |
| 0.3 | 2026-12-11 | Deliver the Reports page and cover workbook downloads across office roles (#53). |
| 0.3 | 2026-12-11 | Document the nightly vehicle status repair, system audit entry, and drift verification (#55). |
| 0.3 | 2026-12-11 | Cover desktop and phone browsers, Pixel 7 performance, and the 400,000-byte client photo budget (#56). |
| 0.3 | 2026-12-11 | Document the checklist list-order index, volume dataset, and k6 load test and results (#57). |
| 0.3 | 2026-12-11 | Document the shared design system and Users redesign, including controls, dialogs, list styles, and UI coverage (#87). |
| 0.3 | 2026-12-11 | Document PDF.js (ADR-0008), compliance document previews and downloads, and their test coverage (#151). |
| 0.3 | 2026-12-11 | Document the report worksheet preview endpoint and test its samples and permissions (#159). |
| 0.3 | 2026-12-11 | Document report worksheet navigation, Manila date presets, and download coverage (#160). |
| 0.3 | 2026-12-11 | Document the checklist export-order index, batched export responsiveness and row integrity checks, and load test results (#171). |
| 0.3 | 2026-12-11 | Document driver-first login linking, login status on driver records, and the admin browser journey (#179). |
| 0.3 | 2026-12-11 | Add header plate search (AC-08.3) and document its keyboard shortcut, recent vehicles, and coverage (#184). |
| 0.3 | 2026-12-11 | Document the split of the Admin browser journey into serial tests (#188). |
| 0.3 | 2026-12-11 | Document Admin session reuse within the sign-in limit (#192). |
| 0.3 | 2026-12-11 | Document the Playwright sign-in budget and reuse of saved role sessions (#194). |
| 0.3 | 2026-12-11 | Document home-screen installation, offline page and shell caching, and the install browser journey (#197). |
| 0.3 | 2026-12-11 | Document capture-time validation and clock drift, end trip idempotency, the eight-day replay window, and coverage (#198). |
| 0.3 | 2026-12-11 | Document outbox send order, retry and sign-in behavior, retained photo IDs, and coverage (#199). |
| 0.3 | 2026-12-11 | Document offline forms and saved context, outbox review and sign-out behavior, and the offline driver journey (#200). |
| 0.3 | 2026-12-11 | Allow an unknown driver license issue date and keep expiry required. |
| 0.3 | 2026-12-11 | Add in-app driver license and job order receipt previews, original downloads, and coverage. |
| 0.3 | 2026-12-11 | Document the private MinIO driver, cutover, environment prefixes, and storage verification. See ADR-0011. |
| 0.3 | 2026-12-11 | Document the office navigation, phone drawer, shared shadcn conventions, and browser coverage. |
| 0.4 | 2026-12-17 | Add the shared tutorial controls and the F16 coverage TC-44.1, TC-44.4, TC-44.5, and TC-45.1 to TC-45.4 (#223). |
| 0.4 | 2026-12-17 | Add TC-44.2 for the office fleet and overview page tutorials (#224). |
| 0.4 | 2026-12-17 | Extend TC-44.3 to the driver record pages; AC-44.3 fully covered (#225). |
| 0.4 | 2026-12-17 | Extend TC-45.2 to the vehicle actions (#226). |
| 0.4 | 2026-12-17 | Extend TC-44.2 to the office activity and maintenance pages (#227). |
| 0.4 | 2026-12-17 | Extend TC-44.2 to the stock and contacts pages (#228). |
| 0.4 | 2026-12-17 | Add AC-44.6 and TC-44.6, and extend TC-44.2 to the administration pages (#229). |
| 0.4 | 2026-12-17 | Add TC-44.3 for the driver form and Outbox pages (#230). |
| 0.4 | 2026-12-17 | Extend TC-45.2 and TC-45.4 to the compliance, driver, and assignment actions (#231). |
| 0.4 | 2026-12-17 | Extend TC-45.2 and TC-45.4 to the job order actions (#232). |
| 0.4 | 2026-12-17 | Extend TC-45.2 to the fuel and office activity forms (#233). |
| 0.4 | 2026-12-17 | Extend TC-45.2 and TC-45.4 to the stock, contacts, and report actions (#234). |
| 0.4 | 2026-12-17 | Extend TC-45.2 and TC-45.4 to the administration and account actions (#235). |
| 0.4 | 2026-12-17 | Extend TC-45.2 and TC-45.4 to Discard and Send now (#236). |
| 0.4 | 2026-12-17 | Update AC-27.3 and TC-27.3 (#243). |
| 0.4 | 2026-12-17 | Update TC-17.1, TC-BR-19, and TC-BR-21, and add TC-17.4 to TC-17.7 (#254). |
| 0.4 | 2026-12-17 | Add AC-09.5, AC-12.5, TC-09.5, and TC-12.5, and update TC-09.4, TC-11.1, and TC-12.2 (#255). |
| 0.4 | 2026-12-18 | Update TC-27.1a to cover checklist filing for vehicles Under repair or Under maintenance and continued rejection of Disposed and Out of service vehicles (#270). |
| 0.5 | 2026-12-23 | Add AC-46.1 to AC-46.4 and TC-46.1 to TC-46.4, and update AC-12.1, TC-12.1, TC-13.2, and TC-BR-08 (#292). |
| 0.5 | 2026-12-23 | Add FE unit coverage to TC-46.2 and TC-46.4, E2E to TC-46.4, and a top load period to J5 (#293). |
| 0.5 | 2026-12-23 | Add TC-47.1 to TC-47.5, TC-BR-41, TC-DB-03, TC-ANON-01, and license endpoint access-control and approver cases (#298). |
| 0.5 | 2026-12-23 | Add FE unit coverage to TC-47.3 and TC-47.5 and a renewal step to J9 (#299). |
| 0.6 | 2026-12-23 | Update AC-23.1, TC-23.1, and TC-PDF-01, and add AC-23.2 to AC-23.6 traceability, TC-23.2 to TC-23.6, TC-PDF-02, and TC-PDF-03 for the multi-page printout with receipts (#332). |
| 0.7 | 2026-12-28 | Update AC-30.1 and TC-30.1 for corrections without a new photo (#338). |
| 0.7 | 2026-12-28 | Describe the standard Playwright devices as separate CI jobs; no test cases changed (#342). |
| 0.7 | 2026-12-28 | Extend TC-42.6 to loading when signal returns (#347). |
| 0.7 | 2026-12-28 | Update TC-UI-04 and add TC-UI-05 and TC-UI-06 (#352). |
| 0.7 | 2026-12-28 | Add TC-UI-07 (#354). |
| 0.7 | 2026-12-28 | Update TC-30.1 for the confirmation over 1,000 km (#356). |
| 0.7 | 2026-12-28 | Add TC-28.4 and update TC-28.3, TC-30.1, and TC-42.1 (#359). |
| 0.7 | 2026-12-28 | Add TC-13.5 (#363). |
| 0.7 | 2026-12-28 | Add TC-20.6 (#364). |
| 0.7 | 2026-12-28 | Add TC-20.7 (#365). |
| 0.7 | 2026-12-28 | Add TC-13.6 and TC-JOB-03 (#366). |
| 0.7 | 2026-12-28 | Add TC-30.4 (#367). |
| 0.7 | 2026-12-28 | Add TC-17.7b and extend TC-IDEM-01 (#368). |
| 0.7 | 2026-12-28 | Add TC-CSRF-02 (#369). |
| 0.7 | 2026-12-28 | Add TC-UI-12 (#370). |
| 0.7 | 2026-12-28 | Add TC-42.7 and TC-42.7b (#371). |
| 0.7 | 2026-12-28 | Update TC-BR-22 for a deactivated part (#372). |
| 0.7 | 2026-12-28 | Add TC-UI-10 (#373). |
| 0.7 | 2026-12-28 | Update TC-38.2 (#374). |
| 0.7 | 2026-12-28 | Add TC-UI-09 (#376). |
| 0.7 | 2026-12-28 | Add TC-UI-08 (#377). |
| 0.7 | 2026-12-28 | Add TC-UI-11, and list axe on the job orders list and the vehicle page under NFR-10 (#378). |
| 0.7 | 2026-12-28 | Update TC-25.2 for saves at the same moment (#379). |
| 0.7 | 2026-12-28 | Add TC-33.3 and TC-IDEM-02, and extend TC-15.1, TC-34.2, and TC-BR-17 (#380). |
| 0.7 | 2026-12-28 | Add TC-14.7 and TC-14.8 (#381). |
| 0.7 | 2026-12-28 | Extend TC-BR-22 for parts already issued by hand (#382). |
| 0.7 | 2026-12-28 | Add TC-BR-43 and TC-BR-44 (#383). |
| 0.7 | 2026-12-28 | Add TC-07.6 (#384). |
| 0.7 | 2026-12-28 | Add TC-27.5 and TC-BR-45 (#385). |
| 0.7 | 2026-12-28 | Update AC-39.4 and TC-39.4 for the stock ledger (#386). |
| 0.7 | 2026-12-28 | Extend TC-UI-10 and TC-UI-11 (#412). |
| 0.7 | 2026-12-28 | Extend TC-UI-12 for failed background refreshes (#414). |
| 0.7 | 2026-12-28 | Extend TC-UI-12 for the question around a save (#415). |
| 0.7 | 2026-12-28 | Update AC-39.4, TC-39.4, and TC-UI-11 (#418). |
| 0.8 | 2026-12-28 | Add TC-UI-13 (#423). |
