# UI pages and flows: {Project name}

> Status: Draft · Version 0.1 · Updated {YYYY-MM-DD} · Based on PRD v{x}, API spec v{y}

## 1. Navigation
| Role | Navigation items |
|---|---|
| {role} | {Dashboard, Orders, Settings} |

## 2. Sitemap
```text
app/
├── (public)/
│   ├── login/               /login
│   └── forgot-password/     /forgot-password
└── (app)/                   signed in
    ├── dashboard/           /dashboard
    └── orders/              /orders
        ├── new/             /orders/new
        └── [orderId]/       /orders/{orderId}
```

## 3. Pages
### `/orders`: Orders list
- Roles: {…}
- Purpose: {…}
- Data: `GET /api/v1/orders` (filters: status, date range; newest first)
- Actions: New order → `/orders/new`; open a row → `/orders/{orderId}`
- States: loading (table skeleton) · empty (message and "New order" button) · error (message and retry) · forbidden
- Components: DataTable, Badge, DropdownMenu, Pagination
- Stories: US-03

## 4. Forms
### New order (`/orders/new`)
| Field | Input | Validation | Notes |
|---|---|---|---|
| {field} | {Select, Input, …} | {rules matching the API schema} | |

Submit: `POST /api/v1/orders` → success toast and redirect to the detail page. API field errors (`error.details`) show on their fields; other errors show in a toast.

## 5. User flows
### Flow 1: {name} (US-01, US-02)
```mermaid
flowchart TD
  start([Login page]) --> submit[Submit credentials]
  submit --> valid{Valid?}
  valid -- Yes --> dash[Dashboard]
  valid -- No --> err[Show error] --> start
```

## 6. Design notes
{Branding, responsive behavior, accessibility notes, links to designs.}

## 7. Open questions
- [ ] {…}

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | {YYYY-MM-DD} | First draft |
