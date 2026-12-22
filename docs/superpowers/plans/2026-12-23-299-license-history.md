# #299 (T-8.7) License history on the driver record: plan

**Goal:** Admins and Fleet Officers see and manage a driver's license entries on the driver record (US-47, AC-47.3 to AC-47.5). The edit form stops changing the expiry and images. Builds on the #298 API (PR #317); this branch is stacked on it.

## What the user sees
- **Driver record, Details tab:** the current **License images** block becomes a **License history** section. It's shown to roles that can read license images (Admin, Fleet Officer), the same rule as today.
  - **Each entry shows:**
    - the expiry date, with a **Current** badge on the current license
    - front and back: View and Download (the existing `DocumentActions`, which keep the API access check)
    - "Added by {name} on {date}", or "From the earlier system" when there's no `createdBy`
    - **Voided** entries: struck through, with the reason
  - **Add renewed license** button (active, non-anonymized drivers, `canUpdate`): opens a Dialog.
  - **Edit** and **Void** on each non-voided entry (`canUpdate`, not anonymized).
  - **Load older licenses** when there's more than one page.
- **License section above it:** Expires on and the status badge keep showing the current license, unchanged.

## Dialogs
- **Add renewed license / Edit license** (one component): Expires on (DatePicker) plus License front and License back (`FileUploadField`, `LICENSE_IMAGE`). The images are required on Add; on Edit they keep the current file unless replaced.
  - Client check: Add requires an expiry after the current one. It shows the same message as the API, "The expiry date must be after the current license's expiry, {date}."
  - **Server errors:**
    - `LICENSE_NOT_LATER` and other field errors show on their field through the existing `showFormError`.
    - `LICENSE_BEFORE_ISSUE`, `LICENSE_VOIDED`, and `DRIVER_INACTIVE` show as the form's alert.
  - Edit says "The replaced image stays on record."
- **Void:** reuses `ReasonDialog` from compliance. Title "Void this license?", with "It stays in the license history as Voided and stops counting." `LAST_LICENSE` and `LICENSE_BEFORE_ISSUE` show in the dialog's alert.
- **After a save or void:** invalidate the driver detail, the driver list, the license list, and the driver history, then show a toast.

## Driver form (AC-47.5)
- **Edit** drops Expires on, License front, and License back. The License tab keeps number, type, and Issued on, plus a line saying "Renew or correct the expiry and images in the License history."
- **New driver** keeps all of them; they become the first entry (AC-25.1).
- `schemas.ts`: the edit schema omits the three fields, so `driverPayload` never sends them.
- A changed issue date that isn't before the current expiry already gets a server 400 on `licenseIssuedOn`, which `showFormError` shows.

## Tutorials (T-7.3, US-45)
- `page:driver-detail` gains a step on the License history section.
- New action tutorials, like the compliance ones:
  - `action:driver-license.add` (expiry, images, save)
  - `action:driver-license.edit`
  - `action:driver-license.void` (reason, confirm)
- The driver form tutorial drops its expiry and image steps on Edit.

## Files
- `features/drivers/api.ts`: the `DriverLicense` type, `listDriverLicenses`, `driverKeys.licenses(id)`.
- New `features/drivers/license-history.tsx`: the section and its rows (about 200 lines).
- New `features/drivers/license-dialog.tsx`: the Add and Edit Dialog (about 200 lines).
- `features/drivers/driver-details.tsx`: swap License images for the License history.
- `features/drivers/driver-form.tsx` and `schemas.ts`: edit without the expiry and images.
- Tests: `license-history.test.tsx`, `license-dialog.test.tsx`, `driver-form.test.tsx`, `driver-details.test.tsx`, `test-fixtures.ts`, `tutorials/driver-record-tutorials.test.tsx`.
- `e2e/admin-driver-login.spec.ts` (J9).

## Tests
- **Component:**
  - the history list (current badge, voided entry with reason, "From the earlier system", no actions without `canUpdate` or on an anonymized driver)
  - the Add Dialog: client later-expiry error, `LICENSE_NOT_LATER` from the API shown on Expires on, a successful save invalidating the queries
  - Edit: sends only changed fields
  - Void: sends the reason; `LAST_LICENSE` shown
  - the edit form no longer shows or sends the expiry and images
  - the tutorial steps
- **Playwright:** J9 opens the driver record, so it gets a renewal step: Add renewed license with a later expiry and two images, then see the new expiry on the record and two entries in the history. Run locally if I can; otherwise in CI (see memory).

## Risks
- The page needs `GET /drivers/{id}/licenses`, so #299 can't merge before #298 (PR #317).
- Changes to the driver form's tutorial steps can break the existing tutorial tests; those get updated with the form.

## Docs impact
- **UI flows:**
  - `/drivers/{id}`: the License history section and its actions replace "license images".
  - §4.7: the Edit Dialog drops Expires on and the images (AC-47.5); New driver keeps them.
  - A new Dialog section for Add renewed license / Edit license.
  - The T-7.3 tutorial list gains the new steps and action tutorials.
- **Test plan:** TC-47.3 and TC-47.5 add FE unit; J9 adds the renewal step.
- **Change note:** `docs/changes/299-license-history.md`.
- PRD, API, data model, and tech design: none.
