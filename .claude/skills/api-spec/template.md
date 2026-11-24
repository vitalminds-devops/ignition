# API specification: {Project name}

> Status: Draft · Version 0.1 · Updated {YYYY-MM-DD} · Contract: [openapi.yaml](openapi.yaml) · Based on PRD v{x}, data model v{y}

## 1. Conventions
- Base URL `/api/v1`. JSON with camelCase fields, UUID ids, ISO 8601 UTC timestamps, money as `{ "amount": "1250.00", "currency": "PHP" }`.
- One item: `{ "data": { … } }`. Lists: `{ "data": [ … ], "meta": { "page", "pageSize", "totalItems", "totalPages" } }`.
- Errors: `{ "error": { "code", "message", "details", "requestId" } }`.
- Auth: {approach from the tech design}. Permissions: CASL. Each endpoint lists its action and subject, and `GET /auth/me` returns the user's rules.

## 2. Endpoint summary
| Method | Path | Purpose | Permission | Stories |
|---|---|---|---|---|
| GET | `/orders` | List orders | `read Order` | US-03 |

## 3. Endpoints
### {Module}

#### `GET /orders`: List orders
- Permission: `read Order` · Fields that depend on permission: {…}
- Query: `page`, `pageSize`, `sort` (allowed: `createdAt`, `total`), `status`, `q`
- Response 200:
```json
{
  "data": [{ "id": "6f1c…", "status": "PENDING", "total": { "amount": "1250.00", "currency": "PHP" }, "createdAt": "2026-11-07T05:15:00.000Z" }],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 134, "totalPages": 7 }
}
```
- Errors: 400 `VALIDATION_FAILED`, 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`
- Stories: US-03

#### `POST /orders`: Create an order
- Permission: `create Order` · Headers: `Idempotency-Key` (optional)
- Request:
```json
{ "items": [{ "productId": "1b9d…", "quantity": 2 }], "notes": null }
```
- Response 201: `{ "data": { …order } }`
- Errors: 400 `VALIDATION_FAILED`, 401, 403, 422 `{DOMAIN_CODE}`
- Stories: US-04

## 4. Error codes
| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_FAILED` | 400 | Invalid input; `details` lists fields |
| `UNAUTHENTICATED` | 401 | Missing or invalid credentials |
| `FORBIDDEN` | 403 | Not allowed |
| `NOT_FOUND` | 404 | Not found or not visible |
| `CONFLICT` | 409 | Duplicate or conflicting state |
| `{DOMAIN_CODE}` | 422 | {business rule it represents} |
| `RATE_LIMITED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unexpected error |

## 5. Webhooks and callbacks
{Inbound or outbound, if any: payload, signature verification, retries.}

## 6. Open questions
- [ ] {…}

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | {YYYY-MM-DD} | First draft |
