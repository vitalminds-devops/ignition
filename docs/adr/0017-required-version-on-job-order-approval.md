# 0017. Require the seen version when approving a job order

- **Status:** Accepted
- **Date:** 2026-12-28

## Context
Approve applied to whatever version of a job order was stored at that moment. If someone edited it while an approver had it open, the approver approved changes they never saw. The QA audit of 2026-12-27 found this (#364), and AC-20.6 now requires that approval to be refused.

The fix makes `expectedUpdatedAt` a required field on `POST /job-orders/{jobOrderId}/approve`, which took no body before. A client that doesn't send it can no longer approve, so this is a breaking change. Our API standard asks for an ADR that chooses between a `/v2` of the resource and a coordinated frontend change in the same release.

The change shipped in 1.4.0 without an ADR. This one records the decision afterwards.

## Decision
- Stay on `/api/v1` and change the API and the web app together in the same release. The web app is the API's only client.
- `expectedUpdatedAt` is required: the `updatedAt` of the version the approver saw. Without it, the request fails validation (400).
- The version is checked in the same conditional update that approves. If it doesn't match, the API returns 409 `JOB_ORDER_STATE_CHANGED`, asks the approver to review the latest version, and the job order stays For approval.
- Job order list items include `updatedAt`, because the list has its own Approve button.
- Only Approve requires the version. Return only sends the job order back to Draft.

## Consequences
- No one can approve changes they haven't seen, and a client can't skip the check by leaving the field out.
- The API and web app must be deployed together, and rolled back together. An office page left open from before the update can't approve until it's reloaded. Driver phones aren't affected, because Drivers can't approve.
- Any edit that changes `updatedAt` makes the approver review again, even a small one. Adding a receipt doesn't.
- A future client, such as an integration, must read a job order before approving it.
- The contract version went from 1.2.1 to 1.3.0, and the path stays `/api/v1`.

## Alternatives considered
- **A `/v2` approve endpoint:** old clients keep working, but there are none to support, and the old endpoint would keep the unsafe approval.
- **An optional field:** not breaking, but a client that leaves it out would still approve unseen changes without any warning.
- **An `If-Match` header with an ETag:** the standard HTTP way, but nothing else in the API uses it. Assignments already send the version the user saw in the request body (AC-26.4).
- **A check only in the web app:** no API change, but an edit between the check and the approval would still get through.
