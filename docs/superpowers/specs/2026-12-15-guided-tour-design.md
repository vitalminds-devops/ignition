# Ignition guided tutorials

> Interaction design approved by the dev on 2026-12-15 · F16, US-44, US-45

## Goal

Help users learn where they are working. Give each supported page or action a short tutorial that can be dismissed and replayed in place. The app offers it once per account in each browser or installed app.

## Approaches

| Approach | What the user experiences |
|---|---|
| Current-page and action cues (selected) | Ignition highlights a local control when a user first visits the page or starts the action. The user stays on the current screen. |
| Guided live task across screens | The user follows a sequence of live controls across pages. The tour depends on available records, permissions, and navigation. |
| Self-contained preview | The user can explore the task even when the app is empty. The preview offers less practice finding the real controls. |

## Experience

- Cover every signed-in page type. The driver Home cue points to **Start trip** or **End trip** according to the real trip state.
- A page tutorial begins only on that page. Its state belongs to the page type, so opening another record on an already-seen type does not trigger another tutorial. Replay from **Take a tour** covers the current page.
- Starting any authorized workflow for the first time starts its own tutorial. Opening **New vehicle**, for example, explains ownership, vehicle details, and review before saving. The same pattern applies to edits, status changes, approvals, transactions, exports, and other actions.
- Use the existing form or confirmation where possible. For an immediate action such as a download, explain the effect before running it and let the user explicitly continue or cancel. Page and action tutorials share one active surface. Replays and step changes preserve any form inputs and keep existing permissions and confirmations in effect.
- Keep the shadcn styling. Start each instruction with the action the user can take. Leave the target and instruction sharp and blur the surrounding UI while the tutorial is active.
- Give opening, moving forward or back, and closing a short transition. Use a small directional slide and fade for tips and a brief outline pulse for the target. Reduced motion keeps the cues and blur with immediate transitions.
- Use existing permission rules and local anchors. A missing or unavailable control must leave the user able to continue or close the tutorial.

## Page coverage

Each rendered page type gets one tutorial. Redirects and alternate presentations of the same screen use the destination's tutorial ID. For example, the full-screen and sheet presentations of New wash share one ID. A detail tutorial applies to every record of that type. Public sign-in and offline fallback sit outside the signed-in tutorial experience.

| Area | Page types | Count | M7 task |
|---|---|---:|---|
| Office fleet and overview | Dashboard, Expiring, Vehicles, Vehicle profile, Compliance, Drivers, Driver detail, Assignments, Reports | 9 | T-7.2 |
| Office activity and maintenance | Fuel, Fuel entry detail, Job orders, New job order, Job order detail, Edit job order, Checklists, Checklist detail, Car washes, Car wash detail | 10 | T-7.5 |
| Office stock and contacts | Spare parts, Spare part detail and ledger, Vendors, Mechanics | 4 | T-7.6 |
| Administration | Users, User detail, Lookups, Settings, Audit log | 5 | T-7.7 |
| Shared account pages | Profile, Change password | 2 | T-7.7 |
| Driver records and navigation | Home, Trips, Trip detail, Wash, My vehicle | 5 | T-7.3 |
| Driver forms and offline work | New trip, Edit trip, End trip, New wash, Outbox | 5 | T-7.8 |

### Action coverage

The first version covers all exposed signed-in workflows. This inventory groups actions by area and identifies the M7 task owning the coverage. Each task audits its actual action entry points with the UI flows and maps equivalent entry points to one tutorial. Navigation, tabs, and routine filtering are covered alongside the relevant page controls.

| Area | Action workflows | M7 task |
|---|---|---|
| Vehicles | Create and edit a vehicle, set or clear manual status | T-7.4 |
| Compliance, drivers, and assignments | Add, renew, edit, and void coverage periods. Preview or download documents and licenses. Create, edit, activate, deactivate, or anonymize a driver. Create a driver login. Assign, transfer, or release a driver. | T-7.9 |
| Job orders | Create, edit, submit, approve, return, start, hold, resume, complete, cancel, and print. Attach, preview, download, and remove receipts. Include entry points from a vehicle and a flagged checklist. | T-7.10 |
| Fuel and office activity | Add or edit fuel entries and add an invoice. Correct or complete a driver's checklist, view photos, and start a job order from a flagged checklist. Create or edit office car wash records and view their attachments. | T-7.11 |
| Stock, contacts, and reports | Add or edit parts, receive, issue, return, or adjust stock. Create, edit, activate, or deactivate vendors and mechanics. Preview and export reports. | T-7.12 |
| Administration and account | Add and edit users, grant or remove approval access, activate, deactivate, reset passwords, and copy a temporary password when shown. Add, rename, reorder, sort, activate, or deactivate lookup values. Save settings, inspect an audit entry, edit a profile, change a password, and sign out. | T-7.13 |
| Driver workflows | Start, edit, or end a trip and file a wash, including photo capture and upload where the workflow uses them. Install the driver app. Send, edit or resend, and discard Outbox entries. | T-7.14 |

## Planning

The [M7 milestone](../../build-plan.md#m7-post-10-onboarding) contains shared controls and both page and action tutorials. The shared controls establish the behavior for forms, confirmation dialogs, and immediate actions. The coverage tasks then apply it by area. [ADR-0013](../../adr/0013-browser-tour-preferences.md) records the browser preference design.
