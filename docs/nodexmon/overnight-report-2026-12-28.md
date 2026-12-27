# Overnight run: #364 to #386

All 23 issues are fixed, merged into `development` and closed. CI on `development` passed after the last merge.

Every merged PR had passing CI on its latest commit (except #403, docs only, where CI doesn't run) and an independent review with no serious problem left open. Small fixes made after the reviews of #408, #409 and #410 were checked only by me and CI.

## Before you use it

1. **Your local API needs two migrations.** It runs from the main folder in watch mode, so my branch switches there rebuilt and restarted it, probably many times. It now runs the new code against a database without the new columns, so job orders and saves can fail. I ran nothing against that database myself. From `backend/`, run `pnpm exec prisma migrate dev`. If it reports drift or offers a reset, stop.
   - `20261228010000_add_job_order_approval_editors` (#365)
   - `20261228020000_add_idempotency_request_hash` (#380)
2. **Deploying:** apply both migrations in each environment before the new API starts. They only add columns and need no backfill. Release the API and the web app together (#364). No new environment variables.

## Merged and closed

| Issue | PR |
|---|---|
| #364 | [#389](https://github.com/vitalminds-devops/ignition/pull/389) |
| #365 | [#400](https://github.com/vitalminds-devops/ignition/pull/400) |
| #366 | [#390](https://github.com/vitalminds-devops/ignition/pull/390) |
| #367 | [#392](https://github.com/vitalminds-devops/ignition/pull/392) |
| #368 | [#393](https://github.com/vitalminds-devops/ignition/pull/393) |
| #369 | [#405](https://github.com/vitalminds-devops/ignition/pull/405) |
| #370 | [#410](https://github.com/vitalminds-devops/ignition/pull/410) |
| #371 | [#394](https://github.com/vitalminds-devops/ignition/pull/394) |
| #372 | [#404](https://github.com/vitalminds-devops/ignition/pull/404) |
| #373 | [#396](https://github.com/vitalminds-devops/ignition/pull/396) |
| #374 | [#406](https://github.com/vitalminds-devops/ignition/pull/406) |
| #375 | [#388](https://github.com/vitalminds-devops/ignition/pull/388) |
| #376 | [#395](https://github.com/vitalminds-devops/ignition/pull/395) |
| #377 | [#391](https://github.com/vitalminds-devops/ignition/pull/391) |
| #378 | [#409](https://github.com/vitalminds-devops/ignition/pull/409) |
| #379 | [#407](https://github.com/vitalminds-devops/ignition/pull/407) |
| #380 | [#408](https://github.com/vitalminds-devops/ignition/pull/408) |
| #381 | [#397](https://github.com/vitalminds-devops/ignition/pull/397) |
| #382 | [#398](https://github.com/vitalminds-devops/ignition/pull/398) |
| #383 | [#401](https://github.com/vitalminds-devops/ignition/pull/401) |
| #384 | [#399](https://github.com/vitalminds-devops/ignition/pull/399) |
| #385 | [#402](https://github.com/vitalminds-devops/ignition/pull/402) |
| #386 | [#403](https://github.com/vitalminds-devops/ignition/pull/403) |

## Still open

None of #364 to #386.

## Decisions to check

These are places where I had to interpret a rule or where people will notice a change.

- **#365, approvals:** someone whose submission was returned stays blocked from approving that job order later. If both approvers have submitted it, a third is needed. Scope or cost changes made while in Draft aren't tracked. Job orders already For approval when this is deployed have no history to check.
- **#382, parts on completion:** a return is matched to the vehicle's latest issues first. A stock adjustment can't be matched to a job order, so correct a wrong issue with a return.
- **#374, Disposed vehicles:** the vehicle list filtered by compliance now leaves Disposed vehicles out, unless a status is chosen.
- **#383, date limits:** a trip dated before 2000 keeps its date but can't move to another pre-2000 date. The trip date picker doesn't grey those days out, but saving refuses them. A birthdate that conflicts with a license's issue date shows its error on the issue date. The old-data import's dry run now reports car washes dated before 2000.
- **#384, disposal:** a vehicle must end its open trip before it can be disposed.
- **#385, one open trip per driver:** a driver who already has two open trips keeps them. An offline trip that was refused may need its odometer reading corrected if a newer trip was filed meanwhile. The rule is enforced in the code, with no database constraint, because existing rows could break one.
- **#381, fuel price warning:** the price is compared after rounding to the centavo.
- **#380, repeated saves:** if the reply to a save is lost and the person changes the form before saving again, they are told to check the saved record. In the Outbox, such an entry sends the driver to the office. A Driver's start time and wash date aren't compared.
- **#369, new sign-in:** the fix also closes an older gap. If someone else signed in and the first person opened a form by link in the old tab, their save went in under the other person. Now nothing is saved.
- **#376, tablets:** the driver's name is also hidden on `/m` between 640 and 1023 px wide.
- **#370, unsaved changes:** driver forms ask too, not only office forms. An optional note in a confirmation box, or the status chosen in the manual status dialog, doesn't count as a change.

## Known limits

- **#369:** the full-page Change password form still needs a reload after a new sign-in. After someone else signs in, going from Change password back to the profile in the old tab can refuse saves until a reload.
- **#366:** after a crash at the wrong moment, a digest email can be sent twice.
- **#371:** a small gap remains for repeat saves already in progress during the deployment.
- **#372:** leftover stock of an inactive part can't be returned until the part is reactivated. It was already this way.
- **#370:** in browsers without the Navigation API (older Safari and Firefox), Forward is treated as Back, and the address bar can show the other page until the next click. If an upload finishes while the question is open, the question closes by itself; nothing is lost. From reading the code: if an optional End trip photo failed to upload, the browser may still warn about leaving after the trip was saved.

## Noticed, not changed

- The Profile form resends unchanged fields, the same defect as #373.
- `/m/trips/{id}` and its edit page have no main heading on phones. The job orders list has two when it fails to load.
- `CLAUDE.md` lists the routes that accept an `Idempotency-Key`, and is missing job orders since #368. I wasn't allowed to edit it.
- The PRD says "Job orders" for two different report types (#386).

- Two tests fail now and then for reasons unrelated to these changes: `driver-offline.spec.ts:415` on Pixel 7, and "trims the supported user text limits" in `user-form.test.tsx`.
- The #379 test that adds a driver twice at once could pass without the two requests really overlapping.

## Not tested

- Nothing was tried on a real phone, with a screen reader, or on the dev, staging or production servers.
- There is no Docker here, so the Docker checks ran only in CI. iPhone 14 also ran mainly in CI.
- Back wasn't tested in Safari itself for #370, only in Playwright's WebKit on New car wash.
- #410 (55 files) and some others are over the usual 400-line guide, so they deserve a closer look.

## Cleanup

- The second worktree is removed, and the database and mail catcher I started are stopped. I stopped none of your servers, but your API on 3001 restarted itself as described above.
- The main folder is on the latest `development` with a clean tree. Local task branches are still there; your stash is untouched.
- In the audit's separate test database server (port 55432, now stopped), I renamed the audit's database to `ignition_browser_closure_audit` to keep it.
