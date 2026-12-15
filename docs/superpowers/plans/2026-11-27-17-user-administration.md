# User Administration Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` and `superpowers:test-driven-development`. Steps use checkboxes for tracking.

**Goal**

Implement the three office user administration pages in T-1.2.

**Architecture**

Thin App Router pages check session and permissions, then compose a Users feature under `frontend/src/features/users/`. The feature uses the shared API client, TanStack Query, forms, data table, and page states.

**Tech stack**

Next.js App Router, TypeScript, Tailwind, shadcn, React Hook Form, Zod, TanStack Query, Vitest, Testing Library, MSW, and Playwright.

**Spec**

[User administration design for #17](../specs/2026-11-27-17-user-administration-design.md)

## Global constraints

- Keep #17 on its branch from `development`. Use the #16 Users contract and the documented #18 Lookups contract.
- Reuse the existing office layout, component kit, and dependencies.
- Protect all three routes with CASL `manage User`. Keep the existing session and CSRF conventions.
- Keep driver linking in T-4.1.

## Review focus

- Search and filters reset pagination and survive refresh.
- Forbidden routes render before making requests for user records.
- A failed department lookup preserves an existing department on save.
- Explicitly changing a user to Driver clears the approval flag.
- Temporary passwords appear only after a successful reset and are cleared on dialog close.

### Task 1 — User list and route access

**Files**

`frontend/src/features/users/api.ts`, `users-list.tsx`, `users-list.test.tsx`, and `frontend/src/app/(authenticated)/(office)/admin/users/{layout,page}.tsx`.

- [ ] Test empty and filtered result sets, retryable errors, forbidden access, and changing filters from a later page.
- [ ] Run the focused Vitest tests and confirm the new assertions fail.
- [ ] Implement the protected list route, a typed Users API client, query keys, and the URL-backed search, filter, sorting, and pagination controls.
- [ ] Rerun the focused tests and confirm they pass.

### Task 2 — Create and edit accounts

**Files**

`frontend/src/features/users/{schemas,user-form,user-form.test,api}` and the `new/page.tsx` and `[userId]/page.tsx` routes under the protected Users layout.

- [ ] Test username and password validation, duplicate username, Driver approval, department lookup failure, and preserving omitted edit fields.
- [ ] Run the focused Vitest tests and confirm the new assertions fail.
- [ ] Build the shared create/edit form and typed mutations. Map API errors to fields and show loading, missing-user, error, and forbidden states.
- [ ] Rerun the focused tests and confirm they pass.

### Task 3 — Account actions

**Files**

`frontend/src/features/users/{user-actions,user-actions.test,api}` and the user detail page.

- [ ] Test activation and deactivation confirmation, `LAST_ADMIN` shown for both deactivation and demotion, and password reset success and failure. Assert a closed reset dialog clears the temporary password.
- [ ] Run the focused Vitest tests and confirm the new assertions fail.
- [ ] Implement the action dialogs and refresh relevant data after success. Refresh the session when the current user's role or approval access changes.
- [ ] Rerun the focused tests and confirm they pass.

### Task 4 — Browser and branch verification

- [ ] Add a focused Playwright spec for the list-to-edit workflow, access control, and a narrow viewport.
- [ ] Run frontend typecheck, lint, all unit tests, Playwright for affected specs, and the production build. Record whether the browser run used the live Users and Lookups APIs or contract fixtures.
- [ ] Review the branch against the design and run `git diff --check`.

## Docs impact

Run `sync-docs` after plan approval. Add a task change note recording the T-1.2 pages and coverage. Existing US-03 acceptance criteria, endpoint contracts, and UI flow IDs cover this implementation.
