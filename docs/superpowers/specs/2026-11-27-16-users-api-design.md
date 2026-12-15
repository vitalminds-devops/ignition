# Users API design for #16

Admins need to manage staff accounts and control who can sign in or approve job orders. T-1.1 delivers the backend for US-03 and the upcoming user administration pages in T-1.2. T-4.1 delivers driver record linking (AC-03.3).

## Approaches

- **Dedicated Users module.** Reuse the existing CASL rules, validation, session service, Prisma client, and audit transaction. Keep account administration separate from login and self-service.
- **Extend the Auth module.** This could share password and account code directly, but would put staff administration and its access rules alongside sign-in and self-service handlers.

The approved approach is a dedicated Users module.

## API behavior

| Route | Success | Behavior |
|---|---:|---|
| GET /users | 200 | Paginate and filter by search, role, active status, and approval permission. |
| POST /users | 201 | Create an active account with a temporary password. |
| GET /users/{userId} | 200 | Return the account details. |
| PATCH /users/{userId} | 200 | Apply a partial update to account details, role, or approval permission. |
| POST /users/{userId}/deactivate | 200 | Mark the account inactive, preserving its history, and revoke its sessions. |
| POST /users/{userId}/activate | 200 | Mark the account active. Previously revoked sessions stay revoked. |
| POST /users/{userId}/reset-password | 204 | Set the supplied temporary password and revoke the account's sessions. |

All routes require CASL `manage User`. Writes use the existing CSRF guard. Responses use the documented User fields and exclude credentials. During T-1.1 the `driver` field is null. An omitted or null `driverId` is accepted without changing a link. A non-null `driverId` returns 400 `VALIDATION_FAILED`.

Usernames use the documented 3–50 character format and are stored lowercase. Duplicate usernames on create or update return 409 `CONFLICT` with "Username already taken". Reject an explicit request to grant approval to a Driver with 422 `APPROVER_NOT_ALLOWED_FOR_DRIVER`. Moving an existing approver to the Driver role clears the flag when the request omits it. Role and approval changes take effect on the user's next request.

Temporary passwords follow BR-02 and BR-03. Apply the existing 10–64 character and case-insensitive username exclusion checks, store an Argon2id hash, and set `mustChangePassword`. An account using a temporary password can access only the existing password-change flow and its allowed auth endpoints. Reset returns an empty response.

## Consistency and audit

Use the existing audited transaction for account changes and session revocation. Serialize administrative changes to existing accounts with a PostgreSQL transaction lock. Acquire it before reading the target and counting active Admins. If deactivation or demotion would remove the last active Admin, return 422 `LAST_ADMIN`. Activation and deactivation are safe to retry. Audit successful mutations with the actor, target, action, and request ID. Use the existing masking and exclude credentials at the source.

Use the existing Prisma schema, including the unique username and Driver approval constraints. This task requires no schema changes, packages, frontend changes, or delete endpoint.

## Implementation defaults

- Search username and name fields case-insensitively. Sort by last name then ID by default, with an ID tie-breaker for explicit sort orders.
- Validate a non-null department as a DEPARTMENT lookup. Allow references to inactive departments so existing accounts remain editable. Reject missing or wrong-type departments with 400 `VALIDATION_FAILED`.
- Limit password resets to 20 per 15 minutes per authenticated Admin using the existing throttling dependency.

## Verification

Cover TC-03.1, TC-03.2, TC-03.4 to TC-03.6, TC-01.4, TC-BR-01, TC-BR-04, and the `/users*` access matrix. Add a concurrent last-Admin test, because a sequential guard test can pass while two simultaneous changes still remove every active Admin. Use Supertest and the project's dedicated test database.
