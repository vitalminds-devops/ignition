# Roles and permissions: "I am a … and I …"

> Status: Draft · Version 0.1 · Updated 2026-11-30 · Owner: dev team

What each role can do today, in plain words. The source of truth is the CASL rules in `backend/src/authz/role-permissions.ts` (ADR-0003); the endpoint-by-endpoint table is in `docs/test-plan.md` §4.

Pages marked *(later)* already have rules in code, but their screens arrive in a later milestone: checklists and car washes (M4), dashboard, reports, and audit log (M5).

## Everyone, every role
- I sign in with a username and password; I can see my profile and change my password.
- I can read the lookup lists (departments, site areas, and so on) that forms use.
- If my account is deactivated, I can do nothing; my next click sends me to sign-in.

---

## I am an Admin and I…
- **can do everything a Fleet Officer and a Maintenance Officer can do**, combined.
- **manage users:** create them, edit them, change roles, set the job order approval flag, deactivate and activate, reset passwords. I can't deactivate or demote the last active Admin.
- **manage lookups and settings:** add, rename, reorder, and deactivate lookup values; set the reminder window and send time; see the last reminder run.
- **manage drivers fully**, including **anonymizing** an inactive driver (the only role that can).
- can upload any kind of file.
- can read the **audit log** *(later)* and export every **report** *(later)*.
- can **approve and return job orders** only if my approval flag is on, and never my own submission.

## I am a Fleet Officer and I…
- **keep the fleet's papers current:** create and edit vehicles (company and personal), set and clear a manual status (Out of service, For disposal, Disposed), and add, edit, and void registration and insurance periods with their documents.
- **manage drivers:** create, edit, deactivate, and activate them, and see all their fields, including license number, birthdate, contact number, and license images.
- **assign, transfer, and release drivers** on vehicles.
- **record fuel:** create and edit fuel entries for vehicles and containers.
- see the compliance board, expiring list, reminder bell, assignment history, and vehicle history.
- can read all checklists and car washes *(later)* and export every report *(later)*.
- can upload license images and compliance documents only.
- **can't** see job orders, spare parts, stock, vendors, or mechanics, **unless** my approval flag is on: then I can read, approve, and return job orders and read their receipts (never approving my own submission).
- **can't** manage users, lookups, or settings.

## I am a Maintenance Officer and I…
- **run job orders:** create and edit them, add materials, submit, start, hold, resume, complete, and cancel; attach and remove receipts; print the PDF.
- **manage stock:** create and edit spare parts, and record received, issued, returned, and adjusted movements.
- **manage vendors and mechanics.**
- handle all checklists and car washes *(later)*.
- can read vehicles, compliance, reminders, assignments, and history, without changing them.
- see drivers with **masked** fields only: name, partner, license type, and license dates. No license number, birthdate, contact number, or license images.
- can upload job order receipts, odometer photos, and car wash photos.
- can export the six maintenance reports only *(later)*: job orders, job orders with materials, spare parts, stock ledger, checklists, car washes.
- **can't** see or record fuel.
- **can't** create or edit vehicles, compliance periods, drivers, or assignments.
- can **approve and return** job orders only with the approval flag, and never my own submission.

## I am a Viewer and I…
- **read everything an office user sees**: vehicles, compliance, reminders, assignments, history, fuel, job orders and receipts, spare parts and stock, vendors, mechanics, checklists and car washes *(later)*.
- see drivers with **masked** fields, like a Maintenance Officer.
- can export every report *(later)*.
- **can't** create, edit, or delete anything, and can't upload files.
- with the approval flag on, **approving and returning job orders is the only change I can make** (never my own submission, though a Viewer never submits).

## I am a Driver and I… *(phone pages, M4)*
- use only the phone pages under `/m`; any office page sends me back there.
- can **see my currently assigned vehicle** and nothing else; with no assignment I see no vehicles.
- **file my own trip checklists**, and edit one only while it's still open.
- **record my own car washes** and edit them.
- can upload odometer and car wash photos.
- **can't** see other drivers' checklists or car washes (they look like they don't exist).
- **can't** approve job orders; a Driver can never have the approval flag.
- Without a linked driver record, I can do nothing beyond signing in.

---

## The job order approval flag
Any role except Driver can carry `canApproveJobOrders`. It adds:
- read, **approve**, and **return** on job orders, and read on receipts;
- an "Awaiting my approval" list and badge.

One rule overrides it: **nobody approves a job order they submitted themselves, or whose scope or cost they changed while it was For approval** ("Another approver must approve this job order").

## Quick matrix
✓ = full · R = read only · M = read, masked fields · – = none · *(later)* = rules exist, screen not built yet

| Area | Admin | Fleet Officer | Maintenance Officer | Viewer | Driver |
|---|---|---|---|---|---|
| Users, lookups, settings | ✓ | – | – | – | – |
| Vehicles and manual status | ✓ | ✓ | R | R | R (own assigned vehicle) |
| Registration and insurance | ✓ | ✓ | R | R | – |
| Drivers | ✓ (incl. anonymize) | ✓ | M | M | – |
| Assignments | ✓ | ✓ | R | R | – |
| Fuel | ✓ | ✓ | – | R | – |
| Job orders and receipts | ✓ | – (R + approve with flag) | ✓ | R (+ approve with flag) | – |
| Spare parts and stock | ✓ | – | ✓ | R | – |
| Vendors and mechanics | ✓ | – | ✓ | R | – |
| Checklists and car washes *(later)* | ✓ | R | ✓ | R | own only |
| Reports *(later)* | all | all | 6 maintenance types | all | – |
| Audit log *(later)* | R | – | – | – | – |
