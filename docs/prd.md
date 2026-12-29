# PRD: Ignition (Vehicle Management System)

> Status: Approved · Version 3.10 · Updated 2026-12-28 · Owner: nodexmon

## 1. Overview
Ignition replaces the company's legacy fleet system in Oriental Mindoro. The fleet office uses it to keep every vehicle's registration and insurance current and to record fuel purchases, and the motorpool to run repairs and maintenance through approved job orders. Drivers use it on their phones to file trip checklists and car washes. The vehicle is the core record: each vehicle's profile brings together its compliance, driver, fuel, job orders, trips, washes, and parts. The status shown on the profile follows from those records instead of being set by hand. The legacy system ([inputs/2026-11-24-legacy-system-reference.md](inputs/2026-11-24-legacy-system-reference.md)) is the behavioral reference. Its known quirks are fixed, not copied. Nothing is migrated from it.

## 2. Goals and success metrics
| Goal | Metric | Target |
|---|---|---|
| No company vehicle runs with lapsed papers | Share of active company vehicles with current registration and insurance | 100% within 3 months of go-live |
| Renewals are handled before they lapse | Renewals recorded before the previous period's end date | ≥ 90% within 3 months of go-live |
| Fuel spend is complete and traceable | Vehicle fuel entries with a sales invoice within 7 days of the purchase | ≥ 95% |
| Repairs aren't held up by approval | Median time from "submitted" to "approved" on job orders | ≤ 1 business day |
| Trip records are reliable | Checklists with odometer out recorded within 24 hours of the trip | ≥ 95% |

## 3. Users and roles
| Role | Description | Needs to | Must not |
|---|---|---|---|
| Admin | System owner in the fleet office | Manage users, roles, the job-order approval permission, lookups, and settings; view the audit log; do anything other roles can | Approve job orders without the approval permission |
| Fleet Officer | Compliance and fleet records staff (the legacy "Registrar") | Manage vehicles, registration and insurance, drivers, assignments, fuel usage; view the dashboard; export reports | Manage users or lookups; edit job orders, spare parts, or stock |
| Maintenance Officer | Motorpool staff (the legacy "Operator") | Manage job orders and receipts, spare parts and stock, vendors, mechanics; view and correct all checklists and car washes; view vehicles and drivers | Edit vehicle, compliance, driver, or fuel records; manage users |
| Viewer | Management | View the dashboard, vehicle profiles, and every module read-only; export reports | Create, change, or approve anything; see license images |
| Driver | Company driver with a login linked to their driver record | File and complete their own trip checklists and car washes from a phone; see their assigned vehicle | See other drivers' records, any office module, the dashboard, or reports |

**Job-order approval permission:** an Admin grants it to individual users of any role except Driver. A Viewer with this permission can approve job orders, and that's all they can change.

## 4. Scope
### First release
- **F1. Sign-in, users, and roles:** secure sign-in, five roles, the approval permission, and user administration.
- **F2. Vehicles:** company and personal vehicles, a vehicle profile hub, and status derived from activity.
- **F3. Registration, insurance, and top load:** coverage periods with documents, compliance status, and renewal. (Top load added by CR 2026-12-22.)
- **F4. Expiry reminders:** in-app and email reminders for registration, insurance, and driver licenses.
- **F5. Fuel usage:** fuel purchases charged to vehicles or containers, with odometer-based efficiency.
- **F6. Job orders:** repair and maintenance requests with an enforced lifecycle, approval, materials, costs, receipts, and a printable form.
- **F7. Drivers and assignments:** driver records, licenses with their renewal history, and one current vehicle per driver, with history. (Renewals added by CR 2026-12-22.)
- **F8. Daily checklists:** pre-trip inspection and odometer in and out with photos, filed from a phone.
- **F9. Car wash:** wash records with a GPS photo, filed from a phone.
- **F10. Spare parts and stock:** parts inventory with a stock movement ledger, issued to vehicles and job orders.
- **F11. Master data:** vendors, mechanics, and lookups (departments, site areas, containers, vehicle companies, partners, vehicle categories, fuel stations).
- **F12. Dashboard:** fleet readiness, compliance, maintenance, fuel, and activity at a glance.
- **F13. Reports:** In-page previews and Excel exports per module, plus a full vehicle summary. (Changed by CR 2026-12-05.)
- **F14. Audit trail:** a structured record of who changed what and when.
- **F15. Installable driver app and offline filing:** drivers install Ignition on their phone's home screen and file trips and car washes without signal; entries are sent when signal returns. (Added by CR 2026-12-08.)

### Post-1.0 additions
- **F16. Guided tutorials:** help office users and Drivers learn every signed-in page type and every action workflow available to them. Tutorials appear at first use and can be replayed in context. (Added and expanded by CR 2026-12-15.)

### Later
- Preventive maintenance schedules (service every N km or N months) that draft job orders automatically.
- SMS reminders.
- Removed (CR 2026-12-08): offline mode for drivers in low-signal areas (installable app). It's in the first release as F15.
- Fuel cards or fuel station integration.
- English and Filipino interface.

### Out of scope
- Migrating data from the legacy MySQL database.
- The legacy repairs, preventive maintenance, tool inventory, and budget request features (see the reference §4.4).
- GPS tracking or telematics.
- Payments, accounting, or payroll.

## 5. Features and user stories

### F1. Sign-in, users, and roles
Everyone signs in with a username and password. Access is decided on the server for every request, from the user's current role and permissions.

**US-01** As any user, I want to sign in with my username and password so that I can use the features of my role.
- **AC-01.1** Given an active user with the right password, when they sign in, then they land on their role's home page: the dashboard for office roles, "My trips" for Drivers.
- **AC-01.2** Given an unknown username or a wrong password, when someone signs in, then they see the same "Invalid username or password" message in both cases.
- **AC-01.3** Given an inactive user, when they sign in, then sign-in is refused with "Your account is inactive. Contact the administrator."
- **AC-01.4** Given a signed-in user, when an Admin deactivates them or changes their role, then their next action uses the new state, and a deactivated user is signed out.
- **AC-01.5** Given repeated failed sign-ins for one username or address, when the limit is reached, then further attempts are blocked for a while and the user is told to wait.

**US-02** As any user, I want to edit my profile and change my password so that my account stays accurate and secure.
- **AC-02.1** Given a signed-in user of any role, when they save changes to their name or job title, then the changes are saved.
- **AC-02.2** Given a user changing their password, when the current password is wrong or the new one breaks the password rule (BR-02), then the change is refused with the reason.
- **AC-02.3** Given a user whose password was reset by an Admin, when they next sign in, then they must set a new password before doing anything else.
- **AC-02.4** Given a signed-in user on any page, when they open Account settings from the account menu, then they can edit their name and job title, see their role and what it lets them do, open Change password, and choose a theme without leaving the page. Drivers see their own trips, car washes, and assigned vehicle instead of the office areas, and a link to the Outbox. Closing it with unsaved changes asks first (NFR-11).

**US-03** As an Admin, I want to create, edit, and deactivate users so that only current staff have access.
- **AC-03.1** Given the new-user form, when the Admin saves a unique username, names, role, department, job title, an optional email address, and a temporary password, then the user is created as Active. An email address is unique and is where reminder digests go (AC-13.2).
- **AC-03.2** Given an existing username (compared case-insensitively), when the Admin creates or renames a user to it, then the save is refused with "Username already taken".
- **AC-03.3** Given a user with the Driver role, when the Admin saves them, then they must be linked to exactly one driver record that isn't linked to another user.
- **AC-03.4** Given a user, when the Admin deactivates them, then they can't sign in, and their past records still show their name.
- **AC-03.5** Given a user other than a Driver, when the Admin grants or revokes "Can approve job orders", then the change takes effect on that user's next action.
- **AC-03.6** Given the user list, when the Admin resets a user's password, then a new temporary password is set and BR-03 applies.
- **AC-03.7** Given the user form with the Driver role, when the Admin picks the driver record, then drivers already linked to another user are shown as having a login and can't be picked, and if no driver is free the form says to add the driver under Drivers first. (Added by CR 2026-12-08.)
- **AC-03.8** Given a new Driver user, when the Admin picks the driver record, then the first, middle, and last name are filled in from it and stay editable. (Added by CR 2026-12-08.)

Business rules
- **BR-01** Users are never deleted, only deactivated. The last active Admin can't be deactivated or demoted.
- **BR-02** Passwords are at least 10 characters and must not contain the username. There's no upper limit below 64 characters and no forced character mix.
- **BR-03** A password set by an Admin (on create or reset) is temporary: the user must change it at the next sign-in.
- **BR-04** The approval permission can't be granted to a Driver. Changing a user's role to Driver removes it.

Edge cases and errors
- A user opens a page their role can't access → "You don't have access to this page" and a link home. No data is shown.
- Session expires mid-form → the user is asked to sign in again. Unsaved form data is lost, and the user is warned before they leave.

### F2. Vehicles
Vehicles are Company or Personal. Company vehicles are the fleet. Personal vehicles are staff-owned vehicles the company fuels, and they're used only in fuel usage (BR-07a).

**US-04** As a Fleet Officer, I want to register a vehicle so that it can be tracked from day one.
- **AC-04.1** Given the new-vehicle form, when a Company vehicle is saved with plate number, brand, model, company, category, partner, and the optional MV number, OR number, and top-load flag, then the vehicle is created with status Available.
- **AC-04.2** Given a Personal vehicle, when it's saved with plate number, brand, model, owner name, and department, then it's created and appears only under Personal vehicles.
- **AC-04.3** Given a plate number already in use (ignoring case, spaces, and dashes), when a vehicle is created or edited to it, then the save is refused with "Plate number already registered to {vehicle}".
- **AC-04.4** Given a Company vehicle being created, when the officer also adds a first registration or insurance period, then they're saved together with the vehicle, or nothing is saved.

**US-05** As a Fleet Officer, I want to edit vehicle details so that records stay accurate.
- **AC-05.1** Given an existing vehicle, when details are changed and saved, then the change is saved and recorded in the audit trail with before and after values.
- **AC-05.2** Given an existing vehicle, when the officer tries to switch it between Company and Personal, then the option isn't offered.

**US-06** As any office role, I want a vehicle profile that shows everything about the vehicle so that I don't have to search several pages.
- **AC-06.1** Given a Company vehicle, when its profile is opened, then it shows its details, current status, current driver, registration, insurance, and (when it applies, BR-40) top load status with days left, latest known odometer, and tabs for job orders, fuel, trips, car washes, parts issued, assignment history, and change history. (Changed by CR 2026-12-22.)
- **AC-06.2** Given the profile's fuel tab, when a date range is chosen, then it shows liters, spend, distance, and km per liter for that range (BR-15).
- **AC-06.3** Given the profile's job orders tab, then it shows each job order's number, type, status, and total cost, plus the vehicle's total maintenance cost for the selected range.
- **AC-06.4** Given a Driver assigned to the vehicle, when they open "My vehicle", then they see its details, compliance status, and their own recent trips, and nothing else.

**US-07** As a Fleet Officer, I want vehicle status to update itself so that the fleet board is always true.
- **AC-07.1** Given a vehicle with a job order that is Approved, In progress, or On hold, when its status is shown, then it reads "Under repair" or "Under maintenance", depending on the job order's service type.
- **AC-07.2** Given a vehicle with no open job order and a current driver, when its status is shown, then it reads "Assigned".
- **AC-07.3** Given a vehicle with no open job order and no driver, when its status is shown, then it reads "Available".
- **AC-07.4** Given a Fleet Officer, when they set a manual status of Out of service, For disposal, or Disposed with a reason, then that status overrides the derived one until they clear it.
- **AC-07.5** Given a Disposed vehicle, when someone starts a new assignment, job order, fuel entry, checklist, or car wash for it, then it isn't offered.
- **AC-07.6** Given a vehicle with an open trip, when an officer sets it to Disposed, then it's refused until the trip ends. (Decided by the dev on 2026-12-28, #384.)

**US-08** As an office user, I want to find vehicles quickly so that I can get to the one I need.
- **AC-08.1** Given the vehicle list, when the user searches by plate, brand, or model, or filters by ownership, status, category, company, or compliance, then the list updates and stays paginated.
- **AC-08.2** Given any Company vehicle in the list, then it shows a compliance badge: Compliant, Expiring soon, Expired, or Missing (BR-08).
- **AC-08.3** Given any office page, when the user types part of a plate, brand, or model into the header search, then up to 10 matching vehicles are listed and choosing one opens its profile.

Business rules
- **BR-05** Plate numbers are unique across all vehicles, compared after uppercasing and removing spaces and dashes. The check runs on create and on edit.
- **BR-06** Vehicles are never deleted. A vehicle leaves the fleet by being set to Disposed.
- **BR-07** Status priority: manual status (Out of service, For disposal, Disposed) beats Under repair/Under maintenance, which beats Assigned, which beats Available. Compliance is shown separately and isn't a status. An expired vehicle can still be Assigned, but it's flagged.
- **BR-07a** Personal vehicles appear only in fuel usage and reports. They have no status, compliance, assignments, job orders, checklists, car washes, or parts.

Edge cases and errors
- Two open job orders of different types for one vehicle → status shows "Under repair" (repair beats maintenance).
- A vehicle is set to Disposed while it has a driver, an open job order, or an open trip → refused until the assignment is ended, the job order is closed or cancelled, and the trip is ended.

### F3. Registration and insurance
Each Company vehicle has a history of registration periods and a history of insurance periods. Each period has a start date, an end date, a reference number, and its documents: an insurance period has one document, and a registration period has two, the OR (Official Receipt) and the CR (Certificate of Registration). Otherwise the two behave the same way. (Changed by CR 2026-12-17.)

Company vehicles marked **Has top load** also have a history of top load periods, the third compliance type. A top load period works like an insurance period: start date, end date, a reference number, and one document (US-46). (Added by CR 2026-12-22.)

**US-09** As a Fleet Officer, I want to record a registration or insurance period with its document so that the vehicle's compliance is known.
- **AC-09.1** Given a Company vehicle, when the officer saves a period with start date, end date, the registration number or insurance policy number, and its documents (each a PDF, JPG, or PNG, at most 5 MB; AC-09.5 for registration), then the period is saved and the vehicle's compliance updates. (Changed by CR 2026-12-17.)
- **AC-09.2** Given an end date on or before the start date, when the officer saves, then the save is refused with "End date must be after the start date".
- **AC-09.3** Given a period that would overlap an existing period of the same type for the vehicle, when the officer saves, then the save is refused with the conflicting dates shown.
- **AC-09.4** Given a missing document, a file over 5 MB, or a file that isn't really a PDF, JPG, or PNG, when the officer saves, then the save is refused with the reason.
- **AC-09.5** Given a registration period, when the officer saves it, then they upload the OR and the CR as two separate files, and both are required. An insurance period keeps one policy document. (Added by CR 2026-12-17.)

**US-10** As a Fleet Officer, I want to renew early so that coverage never lapses.
- **AC-10.1** Given a current period that hasn't ended yet, when the officer adds the next period starting on or after the current end date, then it's saved and shown as Upcoming until it starts.
- **AC-10.2** Given a vehicle whose current period expires within the reminder window but which has an Upcoming period covering the day after the current end date, then the vehicle isn't flagged as Expiring.

**US-11** As a Fleet Officer, I want to correct or void a period entered by mistake so that compliance isn't based on bad data.
- **AC-11.1** Given a period, when the officer edits its dates, number, or any of its documents, then the change is saved, the replaced document is kept in the history, and the audit trail records the change.
- **AC-11.2** Given a period entered by mistake, when the officer voids it with a reason, then it no longer counts toward compliance, stays visible in the history as Voided, and can't be edited.

**US-12** As any office role, I want to see compliance at a glance so that I know which vehicles need action.
- **AC-12.1** Given the compliance page, then it lists every active Company vehicle with registration, insurance, and top load status and days left (top load shows Not applicable when BR-40 excludes it), sorted by most urgent, and can be filtered by status and type, including Top load. (Changed by CR 2026-12-22.)
- **AC-12.2** Given a period's document, when a user requests a preview or download, then the document is served only to signed-in office users allowed to see the vehicle. (Changed by CR 2026-12-05.)
- **AC-12.3** Given an authorized office user viewing a registration or insurance period in the vehicle's Compliance tab, when they select **View document**, then the PDF, JPG, or PNG opens in a preview within Ignition without triggering a download.
- **AC-12.4** Given an authorized office user viewing a registration or insurance period in the Compliance tab, when they select the separate **Download** button, then Ignition downloads the original document using its original filename.
- **AC-12.5** Given a registration period, then the OR and the CR each have their own labeled **View** and **Download** actions, so either can be looked up without opening the other. (Added by CR 2026-12-17.)

**US-46** As a Fleet Officer, I want to track top load periods for vehicles with a top load so that their top load papers never lapse. (Added by CR 2026-12-22.)
- **AC-46.1** Given a Company vehicle with **Has top load** on, when the officer saves a top load period with start date, end date, reference number, and one document (a PDF, JPG, or PNG, at most 5 MB), then the period is saved and the vehicle's compliance updates. The date, overlap, and document checks of AC-09.2 to AC-09.4, early renewal (US-10), corrections and voiding (US-11), and document preview and download (AC-12.2 to AC-12.4) apply as they do for insurance.
- **AC-46.2** Given a Company vehicle with **Has top load** off, then its top load status shows Not applicable, it doesn't affect the overall compliance or reminders, and a new top load period is refused.
- **AC-46.3** Given a vehicle with top load periods, when **Has top load** is turned off, then the periods stay visible in its history, and top load becomes Not applicable for status and reminders. Turning it back on makes the periods count again.
- **AC-46.4** Given a vehicle top load applies to, then its top load status shows wherever registration and insurance status show: the vehicle list badge, the profile, "My vehicle", the compliance page, the dashboard counts and renewals, the Expiring page, and the daily digest.

Business rules
- **BR-08** The status of each type, per vehicle and day, in Asia/Manila dates:
  - **Missing:** no non-voided period exists.
  - **Upcoming:** every period starts in the future.
  - **Active:** a period covers today and its end is more than 30 days away, or the next period continues the coverage.
  - **Expiring soon:** coverage ends within 30 days and no later period continues it.
  - **Expired:** no period covers today and an earlier one exists.
  The vehicle is Compliant only when every type that applies to it is Active: registration and insurance always, and top load when BR-40 applies. Otherwise the overall status is Expired if any applicable type is Expired, then Missing if any is Missing or Upcoming, then Expiring soon. (Changed by CR 2026-12-22.)
- **BR-09** One reminder window, 30 days, is used everywhere: lists, dashboard, reminders. An Admin can change it in settings.
- **BR-10** Periods are never hard-deleted, and their documents are never removed. Voiding needs a reason.
- **BR-11** Registration, insurance, and top load apply to Company vehicles only. (Changed by CR 2026-12-22.)
- **BR-40** Top load applies only to Company vehicles with **Has top load** on. For the others it's Not applicable: it's left out of the overall status, lists, counts, and reminders, and new top load periods are refused. Existing periods are kept (BR-10). **Has top load** can't be turned on for a Personal vehicle. (Added by CR 2026-12-22.)

Edge cases and errors
- A period's end date is today → it's still Active today and counts as Expired from tomorrow.
- A vehicle is Disposed → it drops out of compliance lists and reminders.
- A registration period saved before the OR and CR split has one document → it shows as the OR, and the CR is asked for when the period is next edited. (Decided by the dev, CR 2026-12-17.)
- **Has top load** is turned on for a vehicle with no top load periods → top load shows Missing, and the vehicle isn't Compliant until a period is added (BR-08). (CR 2026-12-22.)

### F4. Expiry reminders
**US-13** As a Fleet Officer, I want to be reminded before registrations, insurance, and driver licenses expire so that I renew them on time.
- **AC-13.1** Given periods or licenses that are Expiring soon or Expired, when an office user opens the app, then a reminder count shows in the header and links to the "Expiring" page.
- **AC-13.2** Given at least one item Expiring soon or Expired, when the daily reminder runs at 07:00 Asia/Manila, then every active Admin and Fleet Officer with an email address receives one email digest grouped by type, with days left and links to the records.
- **AC-13.3** Given nothing Expiring soon or Expired, when the daily reminder runs, then no email is sent.
- **AC-13.4** Given the email service is down, when the daily reminder runs, then the failure is logged and retried, and the in-app reminders still work.
- **AC-13.5** Given an Admin sets the daily reminder time, when they save it, then only half-hour times from 00:00 to 18:00 Asia/Manila are accepted, because the reminder stops sending after 18:00. A later time saved earlier counts as 18:00.
- **AC-13.6** Given the server restarts while the daily reminder is running, when the next half-hour attempt comes, then it takes over the interrupted run and sends the digest.

Business rules
- **BR-12** Reminders cover registration, insurance, and (where BR-40 applies) top load of active Company vehicles, and licenses of active drivers. They use the window from BR-09. (Changed by CR 2026-12-22.)
- **BR-13** Emails contain plate numbers, driver names, and dates only. No license numbers, documents, or other personal data.

### F5. Fuel usage
A fuel entry records one fuel purchase charged to a vehicle (Company or Personal) or to a container such as a generator tank.

**US-14** As a Fleet Officer, I want to record a fuel purchase so that fuel spend is tracked per vehicle and department.
- **AC-14.1** Given the fuel form, when the officer saves the date, consumer (vehicle or container), PO number, PO amount, liters, actual amount, fuel station, department, and site area, plus the optional driver, sales invoice, and note, then the entry is saved.
- **AC-14.2** Given a vehicle consumer, when the officer saves, then the odometer reading at fill-up is required.
- **AC-14.3** Given a vehicle odometer lower than that vehicle's previous fuel entry by date, when the officer saves, then the save is refused, and the previous reading and date are shown.
- **AC-14.4** Given a vehicle odometer more than 2,000 km above the previous fuel entry, when the officer saves, then they're asked to confirm the reading before it's saved.
- **AC-14.5** Given liters or an amount that is zero or negative, when the officer saves, then the save is refused.
- **AC-14.6** Given a saved entry, then its price per liter (actual amount ÷ liters) is shown.
- **AC-14.7** Given a price per liter, rounded to the centavo, below ₱30.00 or above ₱150.00, when the officer saves, then they're asked to confirm the liters and actual amount before it's saved. (Decided by the dev on 2026-12-28, #381.)
- **AC-14.8** Given an actual amount more than 10% above the PO amount, when the officer saves, then they're asked to confirm before it's saved. Edits ask again only when they change the amounts. A reused PO number isn't a warning. (Decided by the dev on 2026-12-28, #381.)

**US-15** As a Fleet Officer, I want to add the sales invoice later and fix mistakes so that records end up complete.
- **AC-15.1** Given an entry without a sales invoice, when the officer adds one, then it's saved, and the entry leaves the "Missing invoice" filter. An invoice of only spaces counts as missing.
- **AC-15.2** Given any entry, when the officer edits it, then the change is saved and the audit trail records before and after values.

**US-16** As an office user, I want to search and total fuel entries so that I can answer spend questions.
- **AC-16.1** Given the fuel list, when the user filters by date range (default: current month), consumer, department, site area, station, driver, or "Missing invoice", or searches PO number or invoice, then matching entries show with totals for liters and actual amount.

Business rules
- **BR-14** Money is stored exactly (decimal) in Philippine pesos. Liters keep up to 3 decimals.
- **BR-15** Distance for a vehicle over a range is the last fuel odometer in the range minus the last fuel odometer before the range (or the first in the range, if none earlier). Km per liter is that distance divided by the liters bought after the first reading. With fewer than two readings, km per liter shows "Not enough data".
- **BR-16** Fuel entries aren't deleted. Mistakes are corrected by editing, and the audit trail shows the change.
- **BR-17** Disposed vehicles and inactive containers can't receive new fuel entries, and an inactive driver can't be newly chosen for one. An existing entry keeps its driver.

Edge cases and errors
- Two fuel entries for the same vehicle on the same date → allowed. The odometer must not decrease in the order entered.
- A back-dated entry between two existing ones → its odometer must fall between its neighbors' readings.

### F6. Job orders
A job order is a request for repair or maintenance on a Company vehicle. It follows a fixed lifecycle, and the vehicle's status follows its job orders.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> ForApproval: Submit
    ForApproval --> Draft: Return with note
    ForApproval --> Approved: Approve
    Approved --> InProgress: Start work
    InProgress --> OnHold: Hold with reason
    OnHold --> InProgress: Resume
    InProgress --> Completed: Complete
    Approved --> Draft: Scope or cost changed
    InProgress --> ForApproval: Scope or cost changed
    OnHold --> ForApproval: Scope or cost changed
    Draft --> Cancelled
    ForApproval --> Cancelled
    Approved --> Cancelled
    InProgress --> Cancelled
    OnHold --> Cancelled
    Completed --> [*]
    Cancelled --> [*]
```

**US-17** As a Maintenance Officer, I want to create a job order so that a repair or maintenance request is on record.
- **AC-17.1** Given the job order form, when the officer saves the service type (Repair or Maintenance), Company vehicle, date requested, complaint, and the optional driver, mechanic, odometer reading, diagnosis, work description, other cost, and remarks, then a Draft job order is created with the number `JO-{YYYY}-{NNNN}` for the year requested. The number is the next one unless the officer enters a sequence (AC-17.4). (Changed by CR 2026-12-17.)
- **AC-17.2** Given two job orders saved at the same moment, then each gets a different number without the user having to resubmit.
- **AC-17.3** Given an odometer reading lower than the vehicle's latest known odometer, when the officer saves, then they're warned and asked to confirm.
- **AC-17.4** Given the job order form, when the officer enters a sequence such as 0137 (for example, from a paper job order), then the job order is numbered `JO-{YYYY}-0137` for the year requested. When the field is left blank, the next number is assigned. A sequence already used that year is refused with "This JO number is already in use." (Added by CR 2026-12-17.)
- **AC-17.5** Given a job order in any status, including Completed and Cancelled, when a user who can edit job orders changes its sequence, then the number becomes `JO-{YYYY}-{NNNN}` for the year of its date requested. The status and approval don't change, and the audit trail records the old and new number. A sequence already used that year is refused. (Added by CR 2026-12-17.)
- **AC-17.6** Given a job order numbered by hand above the last assigned number for its year, when the next job order gets an automatic number, then it continues after the highest number used that year (after 0137 comes 0138). (Added by CR 2026-12-17.)
- **AC-17.7** Given a new job order whose reply was lost, when the officer saves it again, then the first one is kept and opened, and no second job order is created.

**US-18** As a Maintenance Officer, I want to list materials and costs so that the job order shows what the work costs.
- **AC-18.1** Given a job order in Draft, when the officer adds material lines (description, quantity > 0, unit, unit price ≥ 0, remarks), then each line's total and the materials subtotal are computed. The total cost is materials plus other cost.
- **AC-18.2** Given a material line, when the officer picks a part from stock instead of typing a description, then the line takes the part's name, unit, and current unit price, and the line is linked to that part.
- **AC-18.3** Given the materials list, when lines are added, changed, or removed and saved, then all changes are saved together, or none are.

**US-19** As a Maintenance Officer, I want to submit a job order for approval so that work can be authorized.
- **AC-19.1** Given a Draft with at least a complaint and a service type, when the officer submits it, then its status becomes For approval and the submitter and time are recorded.
- **AC-19.2** Given a job order For approval, then users with the approval permission see it in their "Awaiting my approval" list and as a count in the header.

**US-20** As an approver, I want to approve or return a job order so that only justified work goes ahead.
- **AC-20.1** Given a job order For approval and a user with the approval permission, when they approve, then it becomes Approved, the approver and time are recorded, and the vehicle shows Under repair or Under maintenance.
- **AC-20.2** Given a job order For approval, when the approver returns it with a required note, then it goes back to Draft and the note is shown on it.
- **AC-20.3** Given two approvers acting on the same job order at once, when both act, then only the first action takes effect, and the second approver sees "This job order was already {approved/returned/cancelled}".
- **AC-20.4** Given a job order the approver submitted themselves, when they try to approve it, then approval is refused with "Another approver must approve this job order" (BR-20).
- **AC-20.5** Given a user without the approval permission, then approve and return aren't available and are refused on the server.
- **AC-20.6** Given a job order that was edited after the approver opened it (receipts don't count), when they approve it, then approval is refused, it stays For approval, and they are asked to review the latest version.
- **AC-20.7** Given a job order For approval whose scope or cost (the AC-21.5 fields) someone changed, when that person tries to approve it, then approval is refused with "Another approver must approve this job order", and it isn't in their Awaiting my approval list. The submitter still can't approve it either. For both, this lasts until someone else approves, even if the job order is returned and someone else submits it again (BR-20).

**US-21** As a Maintenance Officer, I want to move a job order through the work so that its status is always current.
- **AC-21.1** Given an Approved job order, when the officer starts work, then it becomes In progress and the start date is recorded (default today).
- **AC-21.2** Given a job order In progress, when the officer puts it on hold with a reason, then it becomes On hold. When they resume, it returns to In progress.
- **AC-21.3** Given a job order In progress, when the officer completes it with the completion date, then it becomes Completed, the completing user is recorded, and it's locked against edits.
- **AC-21.4** Given a status change not shown in the lifecycle diagram (e.g. Draft to In progress), when it's attempted, then it's refused.
- **AC-21.5** Given an Approved, In progress, or On hold job order, when the service type, vehicle, work description, materials, or other cost change, then it returns to approval: Approved goes to Draft, and In progress or On hold goes to For approval. The user is warned before saving.
- **AC-21.6** Given changes to only the mechanic, diagnosis, remarks, or dates on an approved job order, when saved, then the approval stays.
- **AC-21.7** Given any job order before Completed, when the officer cancels it with a reason, then it becomes Cancelled and is locked.

**US-22** As a Maintenance Officer, I want to attach receipts so that spending is backed by documents.
- **AC-22.1** Given a job order that isn't Cancelled, when the officer uploads 1 to 10 files (PDF, JPG, or PNG, at most 5 MB each), then all of them are attached, or none are if any file fails.
- **AC-22.2** Given an attached receipt, an authorized user can preview it inside the job order and use a separate **Download** action to save the original. Both actions enforce the receipt's existing access rules.
- **AC-22.3** Given a job order that isn't Completed, when the officer removes a receipt, then it's removed and the removal is audited. Receipts on Completed job orders can't be removed.

**US-23** As an office user, I want to print a job order so that it can be signed on paper.
- **AC-23.1** Given any job order, when the user prints it, then they get an A4 job order form in titled sections with the job order and vehicle details, the work text, materials, totals, approval status, and approver, and a status stamp showing the current status and its date. (Changed by CR 2026-12-23.)
- **AC-23.2** Given the printed form, then the first page's header has the company logo, company name and address, the title "Job order", the JO number, and a QR code that opens the job order in Ignition (sign-in and the usual access rules apply). Later pages repeat the company name, title, and JO number. Every page's footer shows "Page X of Y", the print date and time in Asia/Manila, and the name of the user who printed it. (Added by CR 2026-12-23.)
- **AC-23.3** Given a job order whose materials or text don't fit on one page, when it's printed, then it continues onto more pages with nothing cut off, the materials table's column headings repeat on each page, and each page the table continues from shows that page's subtotal. (Added by CR 2026-12-23.)
- **AC-23.4** Given the printed form, then it shows the vehicle's plate number, brand, model, ownership, category, and company; the materials table with the same fields as the job order form: line number, part code (a dash for lines not linked to a part), material, remarks, quantity, unit, unit price, and amount; a cost summary with the materials cost, other cost, total, and the total in words in pesos and centavos; and the return note, hold reason, and cancel reason when present. (Added by CR 2026-12-23.)
- **AC-23.5** Given the printed form, then the signature block has lines for Requested by, Approved by, Completed by, Noted by, and Received by, each with a date line. Requested by, Approved by, and Completed by show the recorded user's name with their job title as the designation, or their role when the job title is blank, and Received by shows the job order's driver with "Driver". A line with no recorded person, and Noted by always, is left blank to fill in by hand. (Added by CR 2026-12-23; designation changed by #332.)
- **AC-23.6** Given a job order with receipts, when it's printed, then every receipt follows the form in upload order, with no separate list on the form, each starting on a new page headed "Receipt N of M" with its file name, uploader, and upload date. JPG and PNG receipts print as an image scaled to fit the page, turned upright; PDF receipts print every page. A receipt that can't be read, such as a password-protected PDF, prints a page saying so with its file name, and the rest of the printout still prints. (Added by CR 2026-12-23; receipt list on the form removed by #332.)

**US-24** As an office user, I want to find job orders so that I can follow up on work.
- **AC-24.1** Given the job order list, when the user filters by status, service type, vehicle, mechanic, or date requested, or searches by number or complaint, then matching job orders show with their total cost.

Business rules
- **BR-18** Job orders are for Company vehicles that aren't Disposed.
- **BR-19** Job order numbers are unique and follow `JO-{YYYY}-{NNNN}`, where `YYYY` is the year of the date requested when the number is set and `NNNN` restarts at 0001 each year. The system assigns the next number unless the user enters a sequence. Users who can edit job orders can change the sequence later on any job order, and each change is audited. Changing the date requested doesn't change the number. (Changed by CR 2026-12-17.)
- **BR-20** Only active users with the approval permission can approve or return. No one can approve a job order they submitted, or whose scope or cost (the AC-21.5 fields) they changed while it was For approval, so the Admin should keep at least two approvers, or three if approvers also submit or edit job orders. (Extended by the dev on 2026-12-28, #365.)
- **BR-21** Completed and Cancelled job orders are read-only, except that receipts can still be added to Completed ones and the number can be changed on both (BR-19). (Changed by CR 2026-12-17.)
- **BR-22** When a job order is completed, every material line linked to a stock part issues its quantity from stock, recorded in the ledger against the vehicle and job order (F10). Only the quantity not already issued to the job order by hand is issued, net of returns; a return counts against the vehicle's latest issues of that part first. (Decided by the dev on 2026-12-28, #382.) A linked part that was deactivated after it was added is still issued. Completion is refused if any linked part doesn't have enough stock for what's left to issue, and the short parts are listed. Cancelled job orders never touch stock.
- **BR-23** Each lifecycle change records who did it, when, and any note or reason.
- **BR-43** No job order, stock movement, trip, or car wash can be dated before 1 January 2000. A job order's date requested and a stock movement's date can't be in the future (Asia/Manila), like the other work dates. The limits apply to new and changed dates only, so older records stay editable. (Decided by the dev on 2026-12-28, #383.)

Edge cases and errors
- The vehicle on an open job order is Disposed → refused (BR-07 edge case).
- A linked stock part's price changes after the line was added → the line keeps its price.
- A JO number entered on create or changed later is already used that year → refused, and nothing is saved (BR-19).
- A JO number entered more than 100 after the last one used that year (likely a typo, e.g. 9999 for 0999) → the user is warned and asked to confirm (BR-19). (#254)
- Automatic numbering for a year would pass 9999 → refused; the user enters a number instead (BR-19). (#254)

### F7. Drivers and assignments
**US-25** As a Fleet Officer, I want to keep driver records with their licenses so that only licensed drivers are assigned.
- **AC-25.1** Given the driver form, when the officer saves names, birthdate, contact number (09XXXXXXXXX or +639XXXXXXXXX), partner, license number, license type (Professional or Non-professional), license issue and expiry dates, and license images front and back (PDF, JPG, or PNG, at most 5 MB each), then the driver is created as Active. The expiry date and images become the driver's first license entry (US-47). (Changed by CR 2026-12-22.)
- **AC-25.2** Given a license number already used by another driver (ignoring case and spaces), when the officer creates or edits a driver with it, then the save is refused.
- **AC-25.3** The license issue date is optional. If supplied, the expiry date must be after it. The expiry date is required.
- **AC-25.4** Only Admins and Fleet Officers can preview the front and back of each license entry inside the driver record or download each original separately. Both actions enforce the license image's access rules. (Changed by CR 2026-12-22.)
- **AC-25.5** Given a driver, when the officer deactivates them, then their current assignment ends automatically, recorded as ended by the officer with reason "Driver deactivated", and their linked user can't sign in.
- **AC-25.6** Given a driver record, Admins and Fleet Officers see whether the driver has a login. When the driver has none, an Admin can choose **Create login**, which opens Add user with the Driver role and that driver already picked. (Added by CR 2026-12-08.)

**US-47** As a Fleet Officer, I want to add a driver's renewed license so that the new expiry counts and the old license stays on record. (Added by CR 2026-12-22.)
- **AC-47.1** Given an active driver, when an Admin or Fleet Officer adds a renewed license with a new expiry date and front and back images (PDF, JPG, or PNG, at most 5 MB each), then it becomes the current license (BR-41). License status, reminders, the Expiring page, the dashboard, and the assignment warning (AC-26.5) use its expiry.
- **AC-47.2** Given a renewal whose expiry date isn't after the current license's expiry, when the officer saves, then the save is refused with the current expiry shown.
- **AC-47.3** Given a driver record, then it shows a License history: every entry with its expiry date, front and back images (AC-25.4), and who added it and when. Voided entries are marked Voided.
- **AC-47.4** Given a license entry entered by mistake, when the officer edits its expiry date or images, then the change is saved, the replaced image is kept, and the audit trail records the change. When the officer voids it with a reason, it stays visible as Voided and stops counting.
- **AC-47.5** Given the driver edit form, then license number, license type, and issue date stay editable there. The expiry date and images change only through the License history.

**US-26** As a Fleet Officer, I want to assign, transfer, and release drivers so that each vehicle has a known driver.
- **AC-26.1** Given an active driver with no vehicle and a Company vehicle with no driver that isn't Disposed, when the officer assigns them, then the assignment starts now and records who made it.
- **AC-26.2** Given a driver with a current vehicle, when the officer transfers them to another free vehicle, then the old assignment ends and the new one starts in one step.
- **AC-26.3** Given a current assignment, when the officer releases it with an optional note, then it ends and records who ended it and when.
- **AC-26.4** Given someone else changed the driver's or vehicle's assignment after the form was opened, when the officer saves, then the save is refused with "This assignment changed. Refresh and try again."
- **AC-26.5** Given a driver whose license has expired, when the officer assigns them, then they're warned and must confirm.
- **AC-26.6** Given the assignment history page, then it lists every assignment with driver, vehicle, start, end, and who assigned and ended it, filterable by driver, vehicle, and date.

Business rules
- **BR-24** A driver has at most one current vehicle, and a vehicle has at most one current driver.
- **BR-25** Drivers aren't deleted, only deactivated. Assignment history is never deleted.
- **BR-26** A Driver user is linked to one driver record (AC-03.3). Their "own" records are those where they are the driver.
- **BR-44** A driver is at least 18 years old today (Asia/Manila). A license issue date is after the birthdate and not in the future. The limits apply to new and changed dates only, so older records stay editable. (Decided by the dev on 2026-12-28, #383.)
- **BR-41** A driver's current license is their non-voided license entry with the latest expiry date. License entries are never deleted, and voiding needs a reason. License number, type, and issue date belong to the driver, not to an entry. (Added by CR 2026-12-22.)

Edge cases and errors
- Voiding a driver's only non-voided license entry → refused, because a driver's expiry date is required (AC-25.3). (CR 2026-12-22.)
- Drivers recorded before license renewals existed → their current expiry date and images become their first license entry. (Decided by the dev, CR 2026-12-22.)

### F8. Daily checklists
One checklist per trip: the driver inspects the vehicle and records the odometer before leaving, then records the odometer when they return.

**US-27** As a Driver, I want to file a pre-trip checklist on my phone so that the vehicle is inspected before each trip.
- **AC-27.1** Given a signed-in Driver with an assigned vehicle, when they start a checklist, then that vehicle and the current date and time are filled in, and the vehicle can't be changed.
- **AC-27.1a** Given a signed-in Driver with no assigned vehicle, when they start a checklist, then they pick from Company vehicles that aren't Disposed or out of service, including vehicles Under repair or Under maintenance. (Changed by CR 2026-12-17.)
- **AC-27.2** Given the checklist, when the driver saves the origin and destination (site areas), the odometer in with a photo taken with the camera or picked from the gallery (JPG, PNG, or WEBP, at most 10 MB), all 11 inspection items (brakes, lights, oil, water, battery, air, gas, engine, tires, tools, self), each marked Good, Bad, or For repair, the tools carried (up to 20 lines: name, quantity, condition, notes), and remarks (required), plus optional comments, then the checklist is saved as Open.
- **AC-27.3** Given a vehicle whose latest checklist is still Open, when anyone starts a new checklist for it, then it's refused with a link to complete the open one. A Driver whose vehicle has another driver's open checklist gets no link; the refusal tells them to ask the motorpool to complete it.
- **AC-27.5** Given a driver with an open trip, when anyone starts another trip for that driver, on any vehicle, then it's refused with the open trip's plate and a link to it. This includes trips the motorpool files. An offline trip refused this way goes to Needs attention (AC-43.1). (Decided by the dev on 2026-12-28, #385.)
- **AC-27.4** Given an odometer in lower than the vehicle's last odometer out, when the driver saves, then the save is refused, and the last reading is shown.

**US-28** As a Driver, I want to record the odometer when I return so that the trip distance is known.
- **AC-28.1** Given my Open checklist, when I save the odometer out with a photo, then the checklist becomes Completed and the distance (out minus in) is shown.
- **AC-28.2** Given an odometer out lower than the odometer in, when I save, then the save is refused.
- **AC-28.3** Given a trip distance over 1,000 km, up to 10,000 km, when I save, then I'm asked to confirm the reading. (Changed by CR 2026-12-27.)
- **AC-28.4** Given a trip distance over 10,000 km, when I save, then the save is refused, can't be confirmed, and I'm told to check the odometer readings. (Added by CR 2026-12-27.)

**US-29** As a Maintenance Officer, I want to see inspection problems so that issues get fixed before they get worse.
- **AC-29.1** Given a checklist with any item marked Bad or For repair, then it's flagged in the checklist list, on the vehicle profile, and on the dashboard.
- **AC-29.2** Given a flagged checklist, when the officer creates a job order from it, then the job order starts as a Draft with the vehicle, driver, odometer, and the flagged items as the complaint, and it links back to the checklist.

**US-30** As a Maintenance Officer, I want to view and correct any checklist so that records stay accurate when drivers make mistakes.
- **AC-30.1** Given any checklist, when the officer edits it, then the change is saved and audited. A changed odometer reading keeps its photo unless a new one is added, which replaces it. It follows the same distance rules as ending a trip (AC-28.3, AC-28.4). (Changed by CR 2026-12-27.)
- **AC-30.2** Given a Driver, when they open the checklist list, then they see only checklists where they are the driver.
- **AC-30.3** Given a Driver, when they try to edit a Completed checklist, then it's refused. They can edit their own Open checklist.
- **AC-30.4** Given a vehicle with a later trip, when an odometer reading on an earlier trip is corrected to more than the later trip's odometer in, then the save is refused, and the later trip's start and reading are shown. Lowering a reading that is already too high isn't refused because of a later trip; the other odometer rules still apply.

Business rules
- **BR-27** One Open checklist per vehicle at a time.
- **BR-45** One Open checklist per driver at a time, whoever files it. (Decided by the dev on 2026-12-28, #385.)
- **BR-28** Each odometer reading has its own photo, required when the reading is first recorded. Correcting a reading doesn't need a new photo. Odometer photos are visible to the checklist's driver and to office roles. (Changed by CR 2026-12-27.)
- **BR-29** Distance = odometer out − odometer in, with one decimal place.
- **BR-42** A trip can't be longer than 10,000 km. It's checked when a trip ends and when a Completed checklist's reading is corrected. (Added by CR 2026-12-27.)

Edge cases and errors
- A driver loses signal while saving → the entry and its photo are kept on the phone and sent when signal returns (F15). Nothing is half-saved. (Changed by CR 2026-12-08.)
- An Open checklist left more than 24 hours → shown as Overdue to the driver and the Maintenance Officer.

### F9. Car wash
**US-31** As a Driver, I want to record a car wash with a GPS photo so that washes are proven.
- **AC-31.1** Given the car wash form, when the driver saves the vehicle (default: their assigned vehicle), wash date, location (up to 100 characters), optional notes (up to 2,000), and a photo (JPG or PNG, at most 5 MB), then the record is saved with the driver set to them.
- **AC-31.2** Given a Driver, when they open car wash records, then they see only their own.

**US-32** As a Maintenance Officer, I want to record and review car washes for any vehicle so that the fleet is kept clean.
- **AC-32.1** Given the car wash list, when the officer filters by vehicle, driver, or date, then matching records show, and they can create or edit records for any active driver.

Business rules
- **BR-30** Car wash records aren't deleted. Edits are audited. Photos are private to signed-in users allowed to see the record.

### F10. Spare parts and stock
Stock changes only through ledger movements, so the current stock always matches its history.

**US-33** As a Maintenance Officer, I want to add parts to the catalog so that they can be stocked and issued.
- **AC-33.1** Given the part form, when the officer saves the name, unit (Pieces, Set, or Liter), source (In house or Purchased), condition (New, Refurbished, Used, or Damaged), minimum stock, and an optional default vendor and remarks, then the part is created with a generated code `SP-{NNNNN}` and zero stock.
- **AC-33.2** Given two parts created at the same moment, then their codes never collide.
- **AC-33.3** Given a part that already has stock movements, when someone changes its unit, then it's refused, because the recorded quantities would change meaning.

**US-34** As a Maintenance Officer, I want to record stock coming in and going out so that stock levels are always right.
- **AC-34.1** Given a part, when the officer records stock received with quantity, unit price, vendor, date, and reference (e.g. a receipt number), then stock goes up and a ledger entry is added.
- **AC-34.2** Given a part, when the officer issues a quantity to a Company vehicle, optionally linked to a job order, then stock goes down and a ledger entry records the vehicle, job order, user, and date. A Disposed vehicle can't receive parts.
- **AC-34.3** Given an issue of more than the current stock, when the officer saves, then it's refused, and the available stock is shown.
- **AC-34.4** Given a part previously issued to a vehicle, when the officer records a return from that vehicle, then stock goes up, up to the quantity issued to that vehicle and not yet returned.
- **AC-34.5** Given a stock count that doesn't match, when an Admin or Maintenance Officer records an adjustment with a required reason, then stock is corrected and the adjustment shows in the ledger.
- **AC-34.6** Given two issues of the same part at once, then stock never goes below zero.

**US-35** As a Maintenance Officer, I want to see stock and its history so that I know what to reorder.
- **AC-35.1** Given the parts list, then each part shows current stock, and parts at or below minimum stock are flagged "Low stock".
- **AC-35.2** Given a part, when its ledger is opened, then every movement shows type, quantity, stock after the movement, vehicle or vendor, job order, user, and date.
- **AC-35.3** Given a vehicle profile, then its parts tab lists every issue and return for that vehicle.

Business rules
- **BR-31** Current stock equals the sum of the ledger. It's never typed in directly, and ledger entries are never edited or deleted. A mistake is fixed with an adjustment.
- **BR-32** Stock quantities allow up to 2 decimal places, because the Liter unit needs fractions.

### F11. Master data
**US-36** As a Maintenance Officer, I want to manage vendors and mechanics so that job orders and stock can reference them.
- **AC-36.1** Given the vendor form, when the officer saves a name (unique, ignoring case), contact number, and address, then the vendor is created with a generated code. Saving an unchanged vendor never fails the uniqueness check.
- **AC-36.2** Given the mechanic form, when the officer saves names, contact number, and address, then the mechanic is created.
- **AC-36.3** Given a vendor or mechanic no longer used, when the officer deactivates them, then they're no longer offered on forms but stay on past records.

**US-37** As an Admin, I want to manage the lookup lists so that forms offer the right choices without a code change.
- **AC-37.1** Given the lookups page, when the Admin adds, renames, or deactivates a department, site area, container, vehicle company, partner, vehicle category, or fuel station, then forms offer only active entries and past records keep their values.
- **AC-37.2** Given a duplicate name within a list (ignoring case), when saved, then it's refused.

Business rules
- **BR-33** Master data is deactivated, never deleted.
- **BR-34** One departments list serves users, personal vehicles, and fuel usage. It replaces both legacy department lists. Legacy entries that are places (e.g. LALUD, PARANG) go into the site areas list.
- **BR-35** One partners list serves both vehicles and drivers.

### F12. Dashboard
**US-38** As an office user, I want a dashboard that shows the fleet's state so that I know what needs attention today.
- **AC-38.1** Given the dashboard, then it shows Company vehicle counts by status (Available, Assigned, Under repair, Under maintenance, Out of service), each count opening the filtered vehicle list.
- **AC-38.2** Given the dashboard, then it shows compliance counts (Compliant, Expiring soon, Expired, Missing) and the next 10 renewals and license expiries. Disposed vehicles are left out, as on the compliance page and in the vehicle list each count opens.
- **AC-38.3** Given the dashboard, then it shows job orders awaiting approval, In progress, and On hold, and checklists flagged with problems or Overdue.
- **AC-38.4** Given a date range (default: current month), then it shows fuel liters and spend for vehicles and for containers, average price per liter, the top 10 vehicles by spend, and fleet km per liter.
- **AC-38.5** Given the dashboard, then it shows parts at low stock and the 10 latest audit entries in plain words.
- **AC-38.6** Given a user with the approval permission, then "Awaiting my approval" appears at the top.

### F13. Reports
**US-39** As an office user with report access, I want to preview reports and export them to Excel so that I can verify the results before sharing or analyzing the data. (Changed by CR 2026-12-05.)
- **AC-39.1** Given the reports page, when the user picks a report, an optional date range, and an optional vehicle, then an `.xlsx` file downloads with the filters applied and printed at the top.
- **AC-39.2** The reports are: Vehicles master list (with latest registration, insurance, and current driver); Compliance status; Drivers master list (no license images, license numbers masked except for Admins and Fleet Officers); Driver assignments; Fuel usage (with price per liter and km per liter per vehicle); Job orders list (with approval status, approver, and receipt count); Job orders with materials; Spare parts inventory and stock ledger; Daily checklists; Car washes; and Vehicle summary (all of the above for one vehicle).
- **AC-39.3** Given a report with more than 10,000 rows, when it's requested, then it still completes, or the user is asked to narrow the date range.
- **AC-39.4** Given a Maintenance Officer, then they can export Job orders list, Job orders with materials, Spare parts, Stock ledger, Daily checklists, and Car washes only. (Corrected by the dev on 2026-12-28, #386 and #418.)
- **AC-39.5** Given a user with access to a report, when they preview it with valid filters, then the page shows the applied filters, the workbook's columns, and a labeled sample of matching rows for each worksheet. Users can switch between worksheets when the workbook has more than one. Excel download remains available for the full filtered report.
- **AC-39.6** Given a user previewing a report, then the same report permissions and field masking apply as for Excel export. When the preview returns no matching rows or fails to load, the page shows the relevant state and keeps the selected filters.
- **AC-39.7** Given a report with a date filter, when the user chooses This month or Last month, then the corresponding Asia/Manila date range is shown and applied to the preview and export. Users can also enter a custom range or clear the dates.

### F14. Audit trail
**US-40** As an Admin, I want a structured audit trail so that every change can be traced.
- **AC-40.1** Given any create, edit, status change, void, deactivation, approval, stock movement, permission change, or report export, then an audit entry records the user, time, action, record type and id, and changed fields with before and after values.
- **AC-40.2** Given the audit log page, when the Admin filters by user, record type, action, or date, then matching entries show, newest first.
- **AC-40.3** Given a vehicle, job order, driver, or part, when its history tab is opened, then it shows that record's audit entries in plain words.
- **AC-40.4** Given personal data fields (birthdate, contact number, license number), then audit entries mask them except for the last 4 characters.
- **AC-40.5** Given audit entries, then no user can edit or delete them.

### F15. Installable driver app and offline filing
(Added by CR 2026-12-08.) Drivers install Ignition on their phone's home screen and keep filing trips and car washes where signal is weak. Entries filed without signal wait on the phone in an Outbox and are sent once signal returns.

**US-41** As a Driver, I want to install Ignition on my phone's home screen so that I can open it like an app.
- **AC-41.1** Given a Driver on Chrome for Android, when they open the driver pages, then they can install Ignition, and the installed app opens full screen on the driver home (`/m`) with the Ignition name and icon.
- **AC-41.2** Given a Driver on Safari for iOS, when they open the driver pages in the browser, then they see short steps to add Ignition to the home screen, and once added it opens full screen on the driver home.
- **AC-41.3** Given the installed app, when a new version is deployed, then the driver gets it the next time they open the app with signal, without reinstalling.
- **AC-41.4** Given the installed app opened without signal on a phone where the driver has used it online before, then the driver pages load. Sign-in and office pages need signal and say so.

**US-42** As a Driver, I want to file a trip or car wash without signal so that poor coverage doesn't stop my work.
- **AC-42.1** Given no signal, when a Driver starts a checklist, ends their open trip, or saves a car wash, then the same checks run on the phone as online (required fields, photo type and size, odometer out not lower than odometer in, the confirmation over 1,000 km, and the 10,000 km limit), and the entry and its photos are kept on the phone as Waiting to send in the Outbox.
- **AC-42.2** Given waiting entries, when the app is open and has signal, then they're sent in the order they were filed without the driver doing anything. The driver can also tap Send now.
- **AC-42.3** Given an entry filed offline, when it's saved on the server, then it keeps the time it was captured on the phone, not the time it arrived. A capture time in the future or more than 7 days old is refused.
- **AC-42.4** Given a trip started offline, when the driver also ends it offline, then both are sent in order and become one Completed checklist.
- **AC-42.5** Given an entry sent again after its response was lost, then it's saved only once.
- **AC-42.6** Given no signal, when the driver starts a checklist, then the vehicle, site areas, and last odometer out come from the last time the app was online. A driver with no assigned vehicle picks from that saved list (AC-27.1a).
- **AC-42.7** Given a waiting entry whose save was interrupted on the server or keeps failing there, when the phone sends again, then entries that don't depend on it are still sent. An interrupted save can be retried within minutes and is saved only once. After 5 server errors, the entry moves to Needs attention, where the driver can retry it; later trips wait until it's saved or discarded.

**US-43** As a Driver, I want to see and fix entries the server refused so that nothing I filed is lost.
- **AC-43.1** Given a waiting entry the server refuses (for example an open checklist already exists, AC-27.3; the odometer is lower than the last reading, AC-27.4; or the vehicle is no longer allowed), then it moves to Needs attention with the reason. The driver can edit and resend it, or discard it. Nothing is dropped without the driver's action.
- **AC-43.2** Given a Driver with waiting or Needs attention entries, when they sign out, then they're warned with the count. The entries stay on the phone and are sent only after the same user signs in again.
- **AC-43.3** Given entries waiting when the session has expired, then sending pauses, the driver is asked to sign in, and the entries are kept.
- **AC-43.4** Given the driver home, then it shows how many entries are Waiting to send and how many Need attention, each opening the Outbox.

Business rules
- **BR-36** Only the driver phone forms work offline: start a checklist, end a trip, and record a car wash. Office pages, corrections, and everything else need signal.
- **BR-37** Offline entries pass the same server rules as online ones when they're sent (BR-27, AC-27.4, AC-28.2). The phone's checks don't replace them.
- **BR-38** Waiting entries belong to the user who filed them and are never sent under another user's session.
- **BR-39** An offline entry's capture time is set on the phone, is not in the future (5 minutes of grace for phone clock drift), and is at most 7 days old. The Overdue rule (F8) counts from the capture time.

Edge cases and errors
- The phone's browser data is cleared before entries are sent → those entries are lost. The app asks the browser to keep its storage and prompts drivers to install it, which makes eviction unlikely.
- The driver is reassigned or deactivated before entries are sent → the server refuses them and they go to Needs attention (AC-43.1).

### F16. Guided tutorials
(Added and expanded by CR 2026-12-15.) Short tutorials guide users on the current page or in the action they started. The first version covers every signed-in office, admin, driver, and account page type and every action workflow available under the user's permissions. The [tour coverage inventory](superpowers/specs/2026-12-15-guided-tour-design.md#page-coverage) groups the pages and actions. Page tutorials explain navigation, tabs, filters, and other controls used to explore a page. Action tutorials guide tasks such as creating or editing a record, approving a job order, issuing stock, or exporting a report.

**US-44** As an office user or Driver, I want guidance where I am working so that I can learn the controls available to me.
- **AC-44.1** Given a signed-in user who has never seen a supported page's tutorial in their current browser or installed app, when they visit that page, then its first cue appears and they can dismiss it and continue. Revisiting the page type leaves the cue dismissed or completed.
- **AC-44.2** Given an office user on any signed-in office or admin page, when its tutorial runs, then the cues cover that page's controls and follow the user's current permissions. (Changed by CR 2026-12-15.)
- **AC-44.3** Given a Driver on any driver page, when its tutorial runs, then it shows controls available on that screen. The Home cue reflects whether the Driver can start or end a trip. (Changed by CR 2026-12-15.)
- **AC-44.4** Given a user on a signed-in page or in an authorized workflow, when they choose to replay that tutorial, then it starts at the first cue in the current context. (Changed by CR 2026-12-15.)
- **AC-44.5** Given a tutorial is active, when it opens or changes tips, then the current control and instruction remain sharp while the surroundings blur. Opening, changing tips, and closing use subtle motion. With reduced motion enabled, the same cues appear without animation.
- **AC-44.6** Given a signed-in user opens Profile or Change password, when its tutorial runs, then it explains the controls on that page. The user can dismiss it and continue with the account action.

**US-45** As a signed-in user, I want help when I first start an action I can use so that I understand the inputs, outcome, and how to proceed. (Changed by CR 2026-12-15.)
- **AC-45.1** Given an authorized user who has never seen the tutorial for an action in their current browser or installed app, when they first start that action, then guidance appears in the action's form, confirmation, or immediate-use context. Page and action histories are independent. Equivalent entry points for the same workflow share a tutorial, and only one tutorial is active at a time. (Changed by CR 2026-12-15.)
- **AC-45.2** Given an active action tutorial, when the user moves between tips, dismisses it, or finishes it, then the workflow stays in context and keeps entered values. Executing the action requires the user's explicit choice through the existing submit, confirm, or other action control and respects the workflow's existing rules. (Changed by CR 2026-12-15.)
- **AC-45.3** Given a user who has seen an action tutorial, when they start that action again in the same browser or installed app, then the workflow proceeds normally and offers manual replay in context. Replay explains the action and preserves the workflow's current state. (Changed by CR 2026-12-15.)
- **AC-45.4** Given a permitted action runs immediately when selected, when the user first invokes it, then the tutorial explains what will happen before the action runs. The user can explicitly continue or cancel. On replay, the action runs only if the user explicitly chooses to continue.

## 6. Non-functional requirements

### Create and edit validation

- Assignment and release notes accept up to 500 characters. Transfer history retains the full note and destination plate.
- Manual fuel, wash, stock movement, and job order dates, including the date requested, are limited to today in Asia/Manila. Job order, stock, trip, and wash dates start at 2000 (BR-43), and drivers are at least 18 (BR-44). Job order completion requires a start date and can occur on the same day as the start.
- A trip start correction must preserve the recorded completion and later trips' odometer comparisons. When an accepted offline start is ahead of server time, the driver can finish online once the server reaches that start.
- A mobile entry keeps its original capture time and submission key during recovery. Drivers can retry future captures. For expired captures, captures before the trip start, or an upload the server cannot confirm is safe to reuse, they can keep or discard the draft and contact the office for correction.
| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Performance | 95% of page data loads and saves under 500 ms, and reports for one year of data under 10 s, at 50 concurrent users with 100 vehicles and 5 years of data. |
| NFR-02 | Mobile performance | Driver pages are usable on a mid-range Android phone over 3G: the checklist form opens in under 3 s, and photos are resized on the phone before upload. |
| NFR-03 | Security and privacy | Personal data (driver details, license numbers and images, owner names) is handled per the Data Privacy Act (RA 10173): role-restricted, never logged, masked in lists and exports where not needed. All uploads are private and served only after an access check. |
| NFR-04 | Security | Every page and action needs sign-in and an access check on the server. Sign-in is rate-limited. HTTPS only in production. |
| NFR-05 | Availability | 99.5% monthly during business hours (06:00–20:00 Asia/Manila, Monday–Saturday). Planned maintenance outside those hours. |
| NFR-06 | Backup and recovery | Daily database and file backups kept 30 days. Restore tested before go-live. At most 24 hours of data lost and 4 hours to restore. |
| NFR-07 | Audit | Actions listed in AC-40.1 are audited and kept at least 5 years. |
| NFR-08 | Data retention | Records are kept for at least 5 years. Personal data of drivers inactive for more than 5 years is reviewed by an Admin and deleted or anonymized. |
| NFR-09 | Compatibility | Latest two versions of Chrome, Edge, Firefox, and Safari on desktop; Chrome on Android 10+ and Safari on iOS 16+ for driver pages, which install to the home screen on both (F15). (Changed by CR 2026-12-08.) Office pages work from 1280 px wide and stay usable on phones. |
| NFR-10 | Accessibility | WCAG 2.1 AA for sign-in, checklist, car wash, fuel entry, and job order flows: keyboard usable, labeled fields, sufficient contrast, errors announced. |
| NFR-11 | Usability | A new driver files a checklist without training in under 3 minutes. Forms keep entered data when a save fails. Every error says what to fix. |
| NFR-12 | Localization | English interface. Dates shown in Asia/Manila as e.g. "24 Nov 2026", money as "₱1,234.50". Dates stored in UTC. |
| NFR-13 | Scale | Designed for up to 300 vehicles and 100 users without redesign. |

## 7. Integrations and dependencies
| System | Purpose | Owner or contact | Notes |
|---|---|---|---|
| Email provider | Daily expiry reminder digest (F4) | Dev | Provider and sender address are chosen in the tech design. |
| Legacy fleet system | Behavioral reference only | Fleet office | No data migration and no integration. Stays available read-only after go-live until the dev retires it. |

## 8. Assumptions
- The dev approves the planning docs and signs off UAT.
- The interface gets a fresh, neutral look designed in the UI flows step. No existing company brand to follow.
- The legacy "with budget" job order flag is dropped.
- Every Driver user is linked to a driver record. Their "own" records are those where they are the driver, including records staff filed for them (BR-26).
- The legacy "From (North/South)" and "To (municipality)" become origin and destination, both from the site areas list.
- The reminder window is 30 days, adjustable by an Admin (BR-09).

## 9. Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Starting fresh means no history at go-live: compliance, odometer baselines, and stock are empty | Dashboards and km/L are thin for the first weeks. Compliance shows "Missing" until entered. | A go-live checklist: enter current registration and insurance periods, a first fuel odometer per vehicle, and a stock count before launch. |
| Drivers resist a new phone workflow or have poor signal | Missing or late checklists | Phone-first forms, form data kept on failed saves, a short walkthrough at launch, and offline filing with an Outbox (F15). |
| Enforced job order flow feels slower than free status changes | Staff work around it | Few clicks per step, "Awaiting my approval" list, review after the first month. |
| Too few users have the approval permission | Job orders pile up For approval | Dashboard count and header badge. The Admin should grant at least two approvers, or three if approvers also submit or edit job orders (BR-20). |
| Email reminders land in spam or go unread | Renewals missed | In-app reminders as the main signal, plus a sender domain set up with SPF/DKIM. |

## 10. Open questions
- [x] Business sign-off: the dev. (Answered 2026-11-24)
- [x] Personal vehicles: fuel only (BR-07a). (Answered 2026-11-24)
- [x] Self-approval of job orders: not allowed (BR-20). (Answered 2026-11-24)
- [x] Checklist vehicle: the assigned vehicle, or any available one if the driver has none (AC-27.1, AC-27.1a). (Answered 2026-11-24; vehicles under an open job order added by CR 2026-12-17)
- [x] Stock issue timing: at job order completion (BR-22). (Answered 2026-11-24)
- [x] Retention: 5 years, then review (NFR-07, NFR-08). (Answered 2026-11-24)
- [ ] Email provider and sender address: decided in the tech design. (Dev)
- [x] "With budget" flag: dropped. (Answered 2026-11-24)
- [x] Partners: one shared list for vehicles and drivers (BR-35). (Answered 2026-11-24)
- [x] Brand: a fresh look, designed in the UI flows. (Answered 2026-11-24)
- [x] Company name, address, and logo for the job order printout header (AC-23.2): MyFi Network Inc., VRA Bldg., Roxas Drive corner Gumamela Street, Brgy. Lumang Bayan, Calapan City, Oriental Mindoro, with the MyFi wifi logo. Fixed in the app, so changing them needs a code change. (Answered 2026-12-23, #335)

## 11. Glossary
| Term | Meaning |
|---|---|
| Company vehicle | A vehicle owned by the company, part of the managed fleet. |
| Personal vehicle | A staff-owned vehicle the company records, e.g. for fuel charges. |
| Registration | A vehicle's LTO registration period, with OR/CR document. |
| Insurance | A vehicle's insurance coverage period, with policy document. |
| Top load | A top load coverage period with its document, tracked for vehicles marked Has top load (BR-40). |
| Compliance | Whether a Company vehicle has active registration, insurance, and (where it applies) top load (BR-08). |
| Reminder window | Days before an expiry when it's flagged Expiring soon (BR-09). |
| Fuel entry | One fuel purchase charged to a vehicle or container. |
| Container | A non-vehicle fuel consumer, e.g. a generator tank. |
| PO | Purchase order authorizing a fuel purchase. |
| Sales invoice | The fuel station's invoice for a purchase. |
| Job order (JO) | A request for repair or maintenance on a Company vehicle. |
| Approver | A user with the "Can approve job orders" permission. |
| Material line | A part or material on a job order, with quantity and price. |
| Checklist | A per-trip record: pre-trip inspection, odometer in and out. |
| Assignment | A period during which a driver is the current driver of a vehicle. |
| Stock ledger | The list of all stock movements (received, issued, returned, adjusted) for a part. |
| Derived status | A vehicle status computed from its job orders and assignment (BR-07). |
| Mechanic | The person who does the work on a job order. |
| Vendor | A supplier of spare parts. |

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-24 | First draft |
| 0.2 | 2026-12-05 | Add in-system compliance document viewing and a separate download button. The dev approved the [client request](README.md#change-requests) on 2026-12-05. |
| 0.3 | 2026-12-05 | Add worksheet previews and quick date ranges to Reports. The dev approved the [change request](README.md#change-requests) in the Reports discussion on 2026-12-05. |
| 0.4 | 2026-12-08 | Make linking a Driver user to a driver record clearer: AC-03.7, AC-03.8, AC-25.6. The dev approved the [change request](README.md#change-requests) on 2026-12-08. |
| 1.0 | 2026-12-08 | Scope change: move offline mode for drivers from Later into the first release as F15 (US-41 to US-43, BR-36 to BR-39), and update the F8 lost-signal edge case, NFR-09, and the driver-signal risk. The dev approved the [change request](README.md#change-requests) on 2026-12-08. |
| 1.1 | 2026-12-11 | Clarify which registration and insurance period statuses determine overall compliance (BR-08, #22). |
| 1.1 | 2026-12-11 | Allow a unique email per user and send the digest to active Admins and Fleet Officers with an email address (AC-03.1, AC-13.2, #24). |
| 1.1 | 2026-12-11 | Add header plate search (AC-08.3, #184). |
| 1.1 | 2026-12-11 | Allow five minutes of phone clock drift when validating offline capture times (BR-39, #198). |
| 1.1 | 2026-12-11 | Allow an unknown driver license issue date and keep expiry required. |
| 1.1 | 2026-12-11 | Add in-app driver license and job order receipt previews and original downloads (AC-25.4, AC-22.2). |
| 1.2 | 2026-12-15 | Add F16, US-44, and US-45 for the page and New vehicle tutorials. The dev approved the design in the [change request discussion](README.md#change-requests) and requested subtle transitions. |
| 2.0 | 2026-12-15 | Expand F16 to every signed-in page type, as approved by the dev in the [tour scope discussion](README.md#change-requests). |
| 3.0 | 2026-12-15 | Expand F16 and US-45 to every authorized action workflow in the first version, as clarified by the dev in the [tour scope discussion](README.md#change-requests). |
| 3.1 | 2026-12-17 | Let users enter and change job order numbers, because paper job orders aren't always in sequence: change AC-17.1, BR-19, and BR-21, and add AC-17.4 to AC-17.6. The dev approved the [change request](README.md#change-requests) on 2026-12-17. |
| 3.1 | 2026-12-17 | Split the registration document into separate OR and CR uploads for easier lookup, at the request of Ms. Medelyn Magundayao: change F3, AC-09.1, and AC-11.1, and add AC-09.5, AC-12.5, and an edge case for existing periods. The dev approved the [change request](README.md#change-requests) on 2026-12-17. |
| 3.2 | 2026-12-17 | Clarify AC-27.3 for a Driver refused by another driver's open checklist (#243). |
| 3.2 | 2026-12-17 | Add F6 edge cases for a JO number jump warning and the automatic numbering limit (#254). |
| 3.3 | 2026-12-17 | Let a Driver with no assigned vehicle pick Under repair and Under maintenance vehicles for a checklist: change AC-27.1a. The car wash picker already lists them (AC-31.1). The dev approved the [change request](README.md#change-requests) on 2026-12-17. |
| 3.4 | 2026-12-22 | Add top load as a third compliance type for vehicles marked Has top load, at the request of Ms. Medelyn Magundayao: change F3, AC-06.1, AC-12.1, BR-08, BR-11, and BR-12, and add US-46 (AC-46.1 to AC-46.4), BR-40, an edge case, and a glossary entry. The dev approved the [change request](README.md#change-requests) on 2026-12-22. |
| 3.5 | 2026-12-22 | Add driver license renewals with a license history, requested by the dev: change F7, AC-25.1, and AC-25.4, and add US-47 (AC-47.1 to AC-47.5), BR-41, and F7 edge cases. The dev approved the [change request](README.md#change-requests) on 2026-12-22. |
| 3.6 | 2026-12-23 | Enhance the printable job order, a team suggestion: change AC-23.1 and add AC-23.2 to AC-23.6 for a company header with a verification QR code, a status stamp, a page footer, multiple pages with nothing cut off, vehicle details, materials laid out like the form, a cost summary with the amount in words, notes, a five-line signature block with dates and designations, and the attached receipts printed after the form. The dev approved the [change request](README.md#change-requests) on 2026-12-23. |
| 3.7 | 2026-12-23 | Set the printout designation to the job title, else the role (AC-23.5), drop the receipt list on the form because the receipts print after it (AC-23.6), and pin the signatures to the bottom of their page (#332); answer the open question on the printout's company details: MyFi Network Inc., its Calapan City address, and the MyFi logo (#335). |
| 3.8 | 2026-12-27 | Let an odometer correction on a checklist keep its photo instead of requiring a new one (#338): change AC-30.1 and BR-28. Starting and ending a trip still need their photo. The dev approved the [change request](README.md#change-requests) on 2026-12-23. |
| 3.9 | 2026-12-27 | Refuse a trip over 10,000 km when it ends or its readings are corrected: change AC-28.3, AC-30.1, and AC-42.1, and add AC-28.4 and BR-42. Trips over 1,000 km, up to 10,000 km, still ask for confirmation. The dev approved the [change request](README.md#change-requests) on 2026-12-27. |
| 3.10 | 2026-12-28 | Limit the daily reminder time to 18:00: add AC-13.5 (#363). |
| 3.10 | 2026-12-28 | Approve only the job order version the approver saw: add AC-20.6 (#364). |
| 3.10 | 2026-12-28 | Block approving a job order whose scope or cost you changed: extend BR-20 and add AC-20.7. Decided by the dev on 2026-12-28 (#365). |
| 3.10 | 2026-12-28 | Take over a daily reminder run that a restart interrupted: add AC-13.6 (#366). |
| 3.10 | 2026-12-28 | Keep trip readings in order when an earlier trip is corrected: add AC-30.4 (#367). |
| 3.10 | 2026-12-28 | Keep one job order when a create is retried: add AC-17.7 (#368). |
| 3.10 | 2026-12-28 | Retry interrupted offline saves without duplicates: add AC-42.7 (#371). |
| 3.10 | 2026-12-28 | Clarify BR-22 for a linked part that was deactivated (#372). |
| 3.10 | 2026-12-28 | Leave Disposed vehicles out of the dashboard's compliance counts: clarify AC-38.2 (#374). |
| 3.10 | 2026-12-28 | Refuse missing or inconsistent data: add AC-33.3 and clarify AC-15.1, AC-34.2, BR-17, and BR-40 (#380). |
| 3.10 | 2026-12-28 | Confirm unusual fuel prices and amounts: add AC-14.7 and AC-14.8. Decided by the dev on 2026-12-28 (#381). |
| 3.10 | 2026-12-28 | Issue only the parts a job order still needs: change BR-22. Decided by the dev on 2026-12-28 (#382). |
| 3.10 | 2026-12-28 | Limit work, driver, and license dates: add BR-43 and BR-44 and update the manual dates note. Decided by the dev on 2026-12-28 (#383). |
| 3.10 | 2026-12-28 | Refuse to dispose a vehicle on an open trip: add AC-07.6 and update the F2 edge case. Decided by the dev on 2026-12-28 (#384). |
| 3.10 | 2026-12-28 | Limit a driver to one open trip: add AC-27.5 and BR-45 and clarify AC-30.4. Decided by the dev on 2026-12-28 (#385). |
| 3.10 | 2026-12-28 | Include the stock ledger in the Maintenance Officer's exports: correct AC-39.4 (#386). |
| 3.10 | 2026-12-28 | Name both job order reports in AC-39.4 (#418). |
