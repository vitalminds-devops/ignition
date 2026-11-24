---
paths:
  - "backend/**"
  - "docs/api/**"
---

<!-- Team standard · v1.1 · 2026-11 -->

# API design standards (REST)

## URLs and methods
- Base path `/api/v1`. Resources are plural kebab-case nouns: `/api/v1/purchase-orders`.
- Nest at most one level: `/orders/{orderId}/items`. Anything deeper becomes a top-level resource with a filter.
- Actions that aren't CRUD are verb sub-resources: `POST /orders/{orderId}/cancel`.

| Method | Use | Success |
|---|---|---|
| GET | Read a list or one item | 200 |
| POST | Create | 201 with the created resource |
| PATCH | Partial update (only the fields to change) | 200 with the updated resource |
| PUT | Full replace (rare) | 200 |
| DELETE | Delete | 204, no body |

- GET never changes state.

## JSON
- camelCase fields. IDs are UUID strings. Timestamps are ISO 8601 UTC (`2026-11-07T05:15:00.000Z`); date-only values are `YYYY-MM-DD`.
- Money: `{ "amount": "1250.00", "currency": "PHP" }`. The amount is a decimal string, never a number.
- Enum values are UPPER_SNAKE_CASE strings.
- Documented fields are always present; empty values are `null`, not omitted. The exception: fields hidden by a field-level permission are omitted, and the spec marks them.
- Never expose internal fields: password hashes, tokens, internal flags, soft-delete markers.

## Envelope
- One item: `{ "data": { … } }`
- List: `{ "data": [ … ], "meta": { "page": 1, "pageSize": 20, "totalItems": 134, "totalPages": 7 } }`

## Errors
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some fields are invalid.",
    "details": [{ "field": "email", "message": "must be a valid email" }],
    "requestId": "8f0c2b4e-…"
  }
}
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Malformed or invalid input; `details` lists the fields |
| 401 | `UNAUTHENTICATED` | Missing or invalid credentials |
| 403 | `FORBIDDEN` | Authenticated but not allowed |
| 404 | `NOT_FOUND` | Doesn't exist, or the caller may not know it exists |
| 409 | `CONFLICT` | Duplicate or conflicting state |
| 422 | `BUSINESS_RULE_VIOLATION` or a domain code (e.g. `INSUFFICIENT_BALANCE`) | Valid input that breaks a business rule |
| 429 | `RATE_LIMITED` | Too many requests |
| 500 | `INTERNAL_ERROR` | Unexpected; generic message only |

- `message` is safe to show to users. Domain codes are listed in `docs/api/api-spec.md`.

## Lists
- Every list is paginated: `page` (starts at 1) and `pageSize` (default 20, max 100).
- Sorting: `sort=createdAt:desc,name:asc`, only on allowlisted fields. The default order is stable (e.g. `createdAt:desc` then `id`).
- Filters are query params named after fields (`status=ACTIVE`); ranges use `From`/`To` suffixes (`createdFrom`, `createdTo`); free-text search is `q`.
- Cursor pagination (`cursor`, `limit`, `meta.nextCursor`) only for feeds or very large tables, stated in the spec.

## Headers and behavior
- Accept `X-Request-Id` and echo it on every response.
- Operations that must not run twice (payments, transfers, submissions) accept an `Idempotency-Key` header.
- Long-running work returns `202 Accepted` with a job resource to poll.
- No sensitive data in URLs; paths and query strings end up in logs.

## Versioning and contract
- Additive changes (new endpoints, new optional fields) stay in v1. Breaking changes (removing or renaming fields, changing types or meaning) need an ADR: either a `/v2` of that resource or a coordinated frontend change in the same release.
- `docs/api/openapi.yaml` (OpenAPI 3.1) is the contract. Change it in the same PR as the code.
