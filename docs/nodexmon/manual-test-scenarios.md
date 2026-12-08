# Manual test scenarios: M1 to M4

> Status: Draft · Version 0.2 · Updated 2026-12-08 · Owner: dev team

Hands-on scenarios for everything built in Milestones 1 to 4, run against the dev seed. They complement the automated tests in `docs/test-plan.md`; IDs in brackets point to the PRD stories and test cases each one exercises. M0 (sign-in, shell, uploads) is covered by J1 and isn't repeated here.

## 1. Setup

1. Put `SEED_TEST_PASSWORD` in the root `.env` (it must pass BR-02).
2. In `backend/`: `pnpm exec prisma migrate reset` (wipes the dev database; Prisma 7 doesn't seed afterwards), then `pnpm run db:seed` (settings, lookups, and the first Admin from `SEED_ADMIN_USERNAME` and `SEED_ADMIN_PASSWORD`), then `pnpm run db:seed:dev`.
3. Start the API (`pnpm run start:dev`), the web app (`cd frontend && pnpm run dev`), and Mailpit (`docker compose -f docker-compose.dev.yml up -d`, inbox at http://localhost:8025).
4. Use one browser profile (or a private window) per account when a scenario needs two people at once.

Reseed whenever a run leaves the data in a state you don't want: repeat step 2.

### Accounts
Every account uses `SEED_TEST_PASSWORD`, with no forced password change.

| Username | Role | Approves job orders |
|---|---|---|
| `admin.test` | Admin | yes |
| `fleet.test` / `fleet.approver.test` | Fleet Officer | no / yes |
| `maint.test` / `maint.approver.test` | Maintenance Officer | no / yes |
| `viewer.test` / `viewer.approver.test` | Viewer | no / yes |
| `driver.assigned.test` | Driver (Andres Villanueva, on `NCA 4182`) | no |
| `driver.pool.test` | Driver (Carlo Mendoza, no vehicle) | no |
| `inactive.test` | Fleet Officer, deactivated | no |

### Seeded data at a glance
"Today" is the Asia/Manila date the seed ran. Job order numbers assume the seed ran in 2026.

| Plate | Compliance (registration / insurance) | Status | Other |
|---|---|---|---|
| `NCA 4182` | Active / Active | Assigned (Andres) | Fuel history (last fuel odometer 52,025), completed JO-2026-0001; trip history; open trip from yesterday with bad brakes |
| `NCB 2917` | Active / Active | Under repair | Assigned (Benjie); JO-2026-0007 In progress, raised from a flagged trip |
| `NCC 7351` | Expiring in 10 days / Active | Available | Fuel history, latest entry missing its invoice; JO-2026-0005 returned Draft; a 1,180 km trip; open trip from today (Elmer) |
| `NCD 6048` | Active / Expired 20 days ago | Under maintenance | JO-2026-0006 Approved; fuel edge cases (odometer jump, high and low km/L, PO far above actual) |
| `NCE 2196` | Missing / Active | Available | JO-2026-0010 Draft |
| `NCF 8543` | Upcoming (starts in 5 days) / Upcoming | Available | JO-2026-0008 For approval, by `maint.test` |
| `NCG 3902` | Active, plus one voided period / Active | Available | JO-2026-0009 For approval, by `maint.approver.test` |
| `NCH 1375` | Active / Active | Under repair | Assigned (Fidel); JO-2026-0004 On hold, raised from a flagged trip; trip history, no fuel |
| `NCJ 5924` | Active / Active | Out of service (manual) | JO-2026-0002 Completed with a receipt |
| `NCK 4681` | Expired / Expired | Disposed (manual) | |
| `NCL 7620` | Active / Expiring in 10 days | For disposal (manual) | |
| `NCM 2438` | Active / Active | Available | Past assignments; brake pads issued and returned; JO-2026-0003 Cancelled; trip history; overdue open trip (Carlo, 3 days ago) |
| `NAA 5816`, `NAA 9264` | none (personal) | none | Fuel history |

| Driver | License | Assignment |
|---|---|---|
| Andres Villanueva | Valid | `NCA 4182` (login `driver.assigned.test`) |
| Benjie Ramos | Expires in 12 days | `NCB 2917` |
| Carlo Mendoza | Valid | none, past on `NCM 2438` (login `driver.pool.test`); has the overdue open trip on `NCM 2438` |
| Dante Aquino | Expired 15 days ago | none |
| Elmer Castillo | Valid | none, past on `NCM 2438` and `NCC 7351`; has the open trip on `NCC 7351` |
| Fidel Navarro | Valid | `NCH 1375` |
| Gerry Santos | Valid, driver inactive | none, past on `NCA 4182` |

| Spare part | Stock | Minimum | Note |
|---|---|---|---|
| Oil filter | 18 | 5 | |
| Engine oil 10W-30 | 39 L | 10 | JO-2026-0007 will issue 4 L when completed |
| Brake pad set | 2 | 3 | Low stock; `NCM 2438` has 2 outstanding |
| Wiper blade 18in | 10 | 4 | JO-2026-0008 will issue 2 when completed |
| Battery 12V NS60 | 2 | 1 | Opened by an adjustment |
| Spark plug | 0 | 8 | Out of stock |

Vendors: Calapan Auto Supply, Mindoro Parts Center, Roxas Tire and Battery, Old Supplier Trading (inactive). Mechanics: Ramon Bautista, Lito Garcia, Noel Fernandez, Arnel Reyes (inactive).

**Trips, car washes, and fuel (about the last 3 months).** Roughly 160 completed trips and 60 car washes on `NCA 4182`, `NCB 2917`, `NCH 1375`, `NCC 7351`, and `NCM 2438`, each inside its driver's assignment dates. Trip odometers follow the fuel readings, so trip distance and km/L agree. Except for the 1,180 km trip, which leaves `NCC 7351`'s trip odometer above its later fuel readings.
- About one trip in nine has a routine issue (tires, lights, or water). Every sixth trip lists its tools, and some of those have a broken jack (Tools: Bad).
- Andres's and Carlo's trips and washes are filed from their logins; Benjie's, Fidel's, and Elmer's by `maint.test`. Every fourth wash is filed by the office.
- Some trips and washes were saved offline: they reached the server a day or two later. Their comment or note says "outbox". The pages don't show the server time, so these differ only in the API's `createdAt`.
- Open trips: `NCA 4182` (yesterday, bad brakes), `NCM 2438` (3 days ago, overdue), `NCC 7351` (started today).

---

## 2. M1: Vehicles and papers

### S1.1 Sign-in edge cases [US-01, US-03]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `inactive.test` | Sign in | Refused with a generic message; no hint that the account exists |
| 2 | `driver.assigned.test` | Sign in | Lands on `/m`; opening `/vehicles` redirects back to `/m` |
| 3 | `viewer.test` | Sign in, open `/admin/users` | Forbidden state, no user list |

### S1.2 User administration [US-03, BR-01, BR-04]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `admin.test` | `/admin/users` → Add user: `qa.fleet`, Fleet Officer | User created |
| 2 | `admin.test` | Add another user named `QA.Fleet` | Error on the username field (usernames are lowercased and unique) |
| 3 | `admin.test` | Edit `driver.pool.test`, try to turn on job order approval | Not allowed for the Driver role |
| 4 | `admin.test` | Reset password for `qa.fleet` | Temporary password shown once; closing the dialog hides it for good |
| 5 | `qa.fleet` | Sign in with the temporary password | Forced to change the password before anything else |
| 6 | `fleet.test` (signed in elsewhere) + `admin.test` | Admin deactivates `fleet.test` | `fleet.test`'s next click sends them to `/login` |
| 7 | `admin.test` | Activate `fleet.test` again | They can sign in again |
| 8 | `admin.test` | Deactivate or demote the other Admin, then try the same on the last active Admin | The last one is refused with the LAST_ADMIN message |

### S1.3 Lookups and settings [US-37, BR-09, BR-34]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `admin.test` | `/admin/lookups` → Site areas → add `calapan` | Duplicate error on the field |
| 2 | `admin.test` | Vehicle companies → deactivate `Mindoro Logistics Cooperative` | Hidden in the New vehicle company picker; `NCM 2438` still shows it |
| 3 | `admin.test` | Reactivate it | Back in the picker |
| 4 | `admin.test` | `/admin/settings` → reminder window 181 | Validation error (1–180) |
| 5 | `admin.test` | Set the window to 5 days, then open `/expiring` | `NCC 7351` (10 days), `NCL 7620` (10 days) and Benjie's license (12 days) leave the expiring list |
| 6 | `admin.test` | Set the window back to 30 | They return |
| 7 | `fleet.test` | Open `/admin/lookups` and `/admin/settings` | Forbidden |

### S1.4 Vehicle list and forms [US-04, US-05, US-08, BR-05]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | `/vehicles` → Company tab, filter status Under repair | `NCB 2917` and `NCH 1375`; the filter stays in the URL after a reload |
| 2 | `fleet.test` | Personal tab | `NAA 5816`, `NAA 9264`, with no status badge |
| 3 | `fleet.test` | New vehicle: company, plate `cmp-1001` | Plate conflict shown on the plate field (`NCA 4182` exists; spaces and dashes are ignored) |
| 4 | `fleet.test` | New company vehicle `QA 3001` with a first registration and insurance (any PDF) | Profile opens, status Available, compliance Compliant [Flow 2] |
| 5 | `fleet.test` | New personal vehicle `QA 4001` | Owner fields shown; company, category, MV/OR hidden |
| 6 | `fleet.test` | Edit `QA 4001` | Ownership is locked |
| 7 | `maint.test` | `/vehicles` | Can view; no New or Edit buttons |

### S1.5 Manual status [US-07, BR-07]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | `NCJ 5924` → clear the manual status | Status becomes Available (no driver, no open JO) |
| 2 | `fleet.test` | `NCB 2917` → set Disposed | Refused: it has open work (JO-2026-0007) |
| 3 | `fleet.test` | `NCK 4681` profile | Disposed banner |
| 4 | `maint.test` | New job order, pick `NCK 4681` | Not allowed (VEHICLE_DISPOSED) |

### S1.6 Compliance tab and board [US-09 to US-12, BR-08, BR-10]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | `/compliance` | Each plate shows the state in §1; `NCK 4681` reads Expired |
| 2 | `fleet.test` | `NCC 7351` → Compliance → add registration | Start prefilled to the day after the current end [Flow 3] |
| 3 | `fleet.test` | Save it with a PDF | New period Upcoming; registration back to Active, vehicle Compliant |
| 4 | `fleet.test` | `NCA 4182` → add insurance overlapping the current one | PERIOD_OVERLAP with the conflicting dates |
| 5 | `fleet.test` | `NCE 2196` → add a registration covering today | Overall becomes Compliant |
| 6 | `fleet.test` | `NCG 3902` | Voided period shown with its reason, not counted |
| 7 | `fleet.test` | Void the active insurance on `NCM 2438` with a reason | Insurance becomes Missing; the period stays in the list as voided |
| 8 | `fleet.test` | Select **View document** on a period, close the preview, then select **Download** | The document previews inside Ignition and downloads under its original filename only after selecting **Download** |
| 9 | `fleet.test` | `NCA 4182` → History tab | Lists the changes from steps 2–7 that touched it, with who and when |
| 10 | `viewer.test` | `/compliance` and a vehicle's Compliance tab | Read-only: no Add, Edit, or Void |

### S1.7 Reminders and the daily digest [US-13]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | Bell in the header | Count matches `/expiring` |
| 2 | `fleet.test` | `/expiring` tabs | Expiring: `NCC 7351` registration, `NCL 7620` insurance, Benjie's license. Expired: `NCD 6048` insurance, Dante's license, and `NCK 4681` (if disposed vehicles are listed) |
| 3 | `admin.test` | `/admin/settings` → send time a few minutes from now (between 07:00 and 18:00) | After it passes, one digest email in Mailpit; settings show the last run as Sent |
| 4 | `admin.test` | Wait for the next 30-minute tick | No second email for the same day |
| 5 | Mailpit | Read the email | Names and plates only, no contact numbers or license numbers |

---

## 3. M2: Drivers and fuel

### S2.1 Drivers [US-25]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | `/drivers` | 6 active drivers; Gerry Santos under the inactive filter |
| 2 | `fleet.test` | Open Benjie Ramos, then preview and download each license side | License shows Expiring. **View front** and **View back** open a dialog for each side. **Download front** and **Download back** save the corresponding original. |
| 3 | `maint.test` | Open Benjie Ramos | License number masked; birthdate, contact number, and images hidden |
| 4 | `viewer.test` | Same | Masked like the Maintenance Officer |
| 5 | `fleet.test` | New driver with contact `09171234567`, license number `n01-26-000001` | License number conflict (Andres has it); contact saved as `+639171234567` |
| 6 | `fleet.test` | New driver with the license expiry before the issue date | Error on the dates |
| 7 | `fleet.test` | Deactivate Fidel Navarro | His assignment on `NCH 1375` ends; `NCH 1375` stays Under repair (JO on hold) [AC-25.5] |
| 8 | `fleet.test` | Activate Fidel again | Active, but no vehicle |
| 9 | `admin.test` | Anonymize Gerry Santos (inactive) | Personal fields cleared; past assignments still listed. Active drivers can't be anonymized |

### S2.2 Assignments [US-26, BR-24]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | Carlo Mendoza → Assign → `NCM 2438` | Current driver shown; `NCM 2438` becomes Assigned [Flow 9] |
| 2 | `fleet.test` | Dante Aquino → Assign → `NCC 7351` | LICENSE_EXPIRED confirmation; confirm, and it saves |
| 3 | `fleet.test` | Andres → Transfer to `NCE 2196` | Andres moves; `NCA 4182` becomes Available, `NCE 2196` Assigned |
| 4 | `fleet.test` | Release Dante from `NCC 7351` with a note | `NCC 7351` Available |
| 5 | `fleet.test` (two tabs) | Open the assign dialog for the same vehicle in both, save in one, then the other | Second save shows the refresh message (ASSIGNMENT_CHANGED) |
| 6 | `fleet.test` | `/assignments` and `NCM 2438` → Assignments tab | Full history, including the seeded past rows |
| 7 | `maint.test` | `/assignments` | Read-only, no Assign buttons |

### S2.3 Fuel entries [US-14 to US-16, BR-16, BR-17]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | `/fuel` → New entry, vehicle `NCA 4182` | Last odometer 52,025 shown as a hint [Flow 4] |
| 2 | `fleet.test` | Odometer 51,900 | ODOMETER_BELOW_PREVIOUS on the field, with the previous reading and date |
| 3 | `fleet.test` | Odometer 55,000 | ODOMETER_JUMP confirmation (more than 2,000 km); Go back keeps the form |
| 4 | `fleet.test` | Odometer 52,400, 40 L, actual ₱2,500.00 | Saves; price per liter ₱62.50 shown live and on the detail page |
| 5 | `fleet.test` | Filter Missing invoice | `NCC 7351`'s latest entry; Add invoice from the row menu removes it from the filter |
| 6 | `fleet.test` | New entry, consumer Container → `Generator tank - Calapan` | Vehicle and odometer fields disappear; saves |
| 7 | `fleet.test` | New entry for `NAA 5816` | Personal vehicles can be fueled |
| 8 | `fleet.test` | Filter by `NCB 2917` and a date range | Totals strip (liters, amount) matches the visible rows |
| 9 | `fleet.test` | Double-click Save quickly on a new entry | Only one entry created (Idempotency-Key) |
| 10 | `viewer.test` | `/fuel` | Read-only |
| 11 | `maint.test` | `/fuel` | Not in the nav; the URL shows Forbidden |

### S2.4 Vehicle Overview and Fuel tabs [AC-06.1 to AC-06.3, BR-15]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | `NCA 4182` → Overview, range last 3 months | km/L figure, fuel-by-month chart, maintenance total ₱1,200.00 (JO-2026-0001) |
| 2 | `fleet.test` | Change the range to one with no fuel | Empty state, no km/L |
| 3 | `fleet.test` | `NCA 4182` → Record fuel | Fuel dialog opens with the vehicle prefilled |
| 4 | `fleet.test` | `NAA 5816` profile | Only Overview, Fuel, and History tabs |

---

## 4. M3: Maintenance

### S3.1 Vendors and mechanics [US-36]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `maint.test` | `/vendors` → add `calapan auto supply` | Duplicate error on the name field |
| 2 | `maint.test` | Show inactive | Old Supplier Trading listed |
| 3 | `maint.test` | Rename a vendor, save without changes, then save again | No false duplicate error |
| 4 | `maint.test` | `/mechanics` | Arnel Reyes only under inactive; he's missing from the job order mechanic picker |
| 5 | `fleet.test` | `/vendors` | Forbidden |
| 6 | `viewer.test` | `/vendors` | Read-only |

### S3.2 Spare parts and stock movements [US-33 to US-35, BR-31]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `maint.test` | `/spare-parts` → Low stock toggle | Brake pad set and Spark plug |
| 2 | `maint.test` | Brake pad set → ledger | Received 4, Issued 3, Returned 1; stock-after column ends at 2 |
| 3 | `maint.test` | Receive 10 Spark plugs at ₱120.00 from Mindoro Parts Center | Stock 10; leaves the low-stock list [Flow 10] |
| 4 | `maint.test` | Issue 50 Oil filters to `NCA 4182` | INSUFFICIENT_STOCK with the available 18 |
| 5 | `maint.test` | Brake pad set → Return 3 from `NCM 2438` | RETURN_EXCEEDS_ISSUED with the outstanding 2 |
| 6 | `maint.test` | Return 2 from `NCM 2438` | Stock 4 |
| 7 | `maint.test` | Adjust Battery by −1 without a reason, then with one | Reason required; then stock 1 |
| 8 | `maint.test` | New spare part `Air filter` | Gets the next `SP-` code, stock 0 |
| 9 | `maint.test` | `NCM 2438` → Parts tab | Brake pad movements for that vehicle |
| 10 | `viewer.test` | `/spare-parts` | Read-only, no movement button |
| 11 | `fleet.test` | `/spare-parts` | Forbidden |

### S3.3 Job order list and form [US-17, US-18, US-24, BR-19]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `maint.test` | `/job-orders` → status chips | One count per status matching §1 |
| 2 | `maint.test` | New job order for `NCA 4182`; add the Oil filter from the part picker | Name, unit, and price fill in; totals update live |
| 3 | `maint.test` | Add a free-text line and an other cost; drag lines to reorder | Totals stay right; order saved |
| 4 | `maint.test` | Save | Draft with the next `JO-2026-` number |
| 5 | `maint.test` | New job order, try `NAA 5816` | Personal vehicles aren't offered |
| 6 | `maint.test` | From `NCD 6048` profile → New job order | Vehicle prefilled (`?vehicleId`) |
| 7 | `maint.test` | Enter an odometer below `NCA 4182`'s latest (52,025) | ODOMETER_BELOW_LATEST confirmation |

### S3.4 Approval and lifecycle [US-19 to US-21, BR-21 to BR-23, Flow 5]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `maint.approver.test` | Header badge / Awaiting my approval tab | JO-2026-0008 only (not 0009, their own) |
| 2 | `maint.approver.test` | Open JO-2026-0009 → Approve | Refused: another approver must approve |
| 3 | `fleet.approver.test` | Open JO-2026-0009 → Approve | Approved; `NCG 3902` becomes Under repair |
| 4 | `fleet.test` | `/job-orders` | Forbidden (no approval flag) |
| 5 | `viewer.approver.test` | JO-2026-0008 → Return with a note | Back to Draft with the note shown to `maint.test` |
| 6 | `maint.test` | JO-2026-0005 (returned) | Return-note alert; edit, resubmit; it goes back to For approval |
| 7 | `maint.test` | Resubmit JO-2026-0008; `maint.approver.test` approves it | `NCF 8543` becomes Under maintenance |
| 8 | `maint.test` | JO-2026-0008 → Start → Hold with a reason → Resume | Stepper and timeline follow each step |
| 9 | `maint.test` | Edit JO-2026-0008's other cost | APPROVAL_WILL_RESET confirmation; on confirm it goes back to For approval |
| 10 | Two approvers | Both open JO-2026-0008; both press Approve | One wins; the other gets the refresh toast (409) |
| 11 | `maint.test` | Start JO-2026-0008 (re-approved in step 10), then Complete | Completed and locked; Wiper blade stock 10 → 8; `NCF 8543` Available |
| 12 | `maint.test` | Complete JO-2026-0007 | Engine oil 39 → 35 L; `NCB 2917` goes to Assigned (Benjie) |
| 13 | `maint.test` | New JO on `NCM 2438` with 20 Spark plugs; submit, approve (as `maint.approver.test`), start, complete | INSUFFICIENT_STOCK listing the short part; receive stock, then completing works |
| 14 | `maint.test` | JO-2026-0010 (Draft) → Cancel with a reason | Cancelled and locked; no Edit |
| 15 | `maint.test` | JO-2026-0004 (On hold) | Hold reason shown; Resume available |
| 16 | `viewer.test` | Any job order | Read-only, no actions |

### S3.5 Receipts and PDF [US-22, US-23]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `maint.test` | JO-2026-0006 (Approved) → attach 3 receipts at once | All three appear in the grid |
| 2 | `maint.test` | Attach 11 files | Refused (1–10, all or nothing) |
| 3 | `maint.test` | Remove one receipt | Removed |
| 4 | `maint.test` | Open the seeded receipt on JO-2026-0002 (Completed) | **View receipt** shows the attachment in a dialog and **Download** saves the original. The completed receipt has no Remove action. |
| 5 | `maint.test` | JO-2026-0002 → Print | One A4 PDF: details, materials, totals ₱1,350.00, approval, signature lines |
| 6 | `fleet.approver.test` | Open JO-2026-0009's receipts and PDF | Readable (approvers can read what they approve) |

### S3.6 Vehicle profile Job orders tab
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `maint.test` | `NCJ 5924` → Job orders tab | JO-2026-0002 Completed |
| 2 | `fleet.test` | `NCA 4182` → Overview | Maintenance total includes the job orders completed in S3.4 |

---

## 5. M4: Drivers' phone flows

Use a phone-sized window for the `/m` pages.

### S4.1 Office checklists [US-29, US-30]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `maint.test` | `/checklists` | Three months of trips, newest first; open trips on `NCA 4182`, `NCC 7351`, and `NCM 2438` |
| 2 | `maint.test` | Filter overdue | `NCM 2438` (Carlo, 3 days ago); `NCA 4182` too once its trip is over 24 hours old |
| 3 | `maint.test` | Filter with issues | Routine issues, broken-jack trips, and the flagged trips on `NCB 2917` and `NCH 1375` |
| 4 | `maint.test` | Open the flagged `NCB 2917` trip (5 days ago) | Engine and water Bad; links to JO-2026-0007 |
| 5 | `maint.test` | Open the `NCC 7351` trip about 31 days ago | 1,180 km distance with the driver's confirmation comment |
| 6 | `maint.test` | Open the flagged `NCA 4182` open trip → create a job order | Job order form prefilled from the trip [T-4.5] |

### S4.2 Driver trips [US-27, US-28]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `driver.pool.test` | `/m` | The overdue open trip on `NCM 2438`; a new trip waits until it ends |
| 2 | `driver.pool.test` | End the trip with an odometer out above the odometer in | Trip completed; distance shown |
| 3 | `driver.assigned.test` | `/m` | The open trip on `NCA 4182` from yesterday |
| 4 | `driver.assigned.test` | `/m/trips` | Own trips only, none of Carlo's |

### S4.3 Car washes and My vehicle [US-31, US-32]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `maint.test` | `/car-washes` | About a wash a week per vehicle, some filed by the office; filter by `NCA 4182` |
| 2 | `driver.assigned.test` | `/m/wash` → file a wash with a photo | Saved; shows in `/car-washes` for the office |
| 3 | `driver.assigned.test` | `/m/vehicle` | `NCA 4182` with its registration and insurance |

### S4.4 Fuel edge cases [US-14, US-16]
| Step | Account | Do | Expect |
|---|---|---|---|
| 1 | `fleet.test` | `/fuel`, filter by `NCD 6048` | Four fills: the 2,350 km jump, a very high and a very low km/L, and a ₱5,000.00 PO for a ₱1,260.00 fill |
| 2 | `fleet.test` | `NCD 6048` → Overview, last 3 months | km/L figure skewed by the jump and the idling fill |

---

## 6. Cross-role spot check
One pass per role after the flows above, to catch navigation leaks.

| Account | Nav should show | Nav should not show |
|---|---|---|
| `admin.test` | Everything, including Admin | |
| `fleet.test` | Vehicles, Compliance, Expiring, Drivers, Assignments, Fuel | Job orders, Spare parts, Vendors, Mechanics, Admin |
| `fleet.approver.test` | As Fleet Officer, plus Job orders (read and approve) | Spare parts, Vendors, Admin |
| `maint.test` | Vehicles, Compliance, Drivers (masked), Assignments, Job orders, Spare parts, Vendors, Mechanics | Fuel, Admin |
| `viewer.test` | Everything read-only, Fuel included | Admin; any create or edit button |
| `driver.assigned.test` | `/m` only | Any office page |
