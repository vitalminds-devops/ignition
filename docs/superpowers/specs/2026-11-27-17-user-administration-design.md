# User administration design for #17

Admins use the office app to find users, create and edit accounts, activate or deactivate them, and reset passwords. The feature implements the T-1.2 portion of US-03 using the existing Next.js office shell and shadcn components.

## Approach

Build against the documented Users and Lookups APIs on the #17 branch from `development`. Component and browser tests can exercise the contract with fixtures while backend changes merge. Waiting for both APIs would simplify live testing but would delay the frontend work. Driver linking belongs to T-4.1.

## Pages

- `/admin/users` shows a paginated table with search and filters for role, status, and approval permission. Keep filters, sorting, and page in the URL. Distinguish an empty directory from a search with no matches.
- `/admin/users/new` creates accounts with a temporary password. Validate the documented username and password rules, and show API field errors inline.
- `/admin/users/{id}` edits account details, role, approval permission, and department. Confirm activation and deactivation. Show `LAST_ADMIN` beside the operation that caused it, and keep the dialog or form available for correction.

Server routes check CASL `manage User` before fetching account data. The browser sends existing session credentials and CSRF tokens through the shared API client. Mutations update or invalidate the relevant list and detail queries. If the current user's role changes, refresh their session and re-evaluate route access.

## Password reset and departments

The reset dialog generates a temporary password with Web Crypto, submits it to the existing endpoint, and reveals it with a copy button after success. Clear it when the dialog closes. Keep the value in component state and out of URLs, persistent storage, and query caches.

Load active departments through `GET /lookups?type=DEPARTMENT&isActive=true`. If departments fail to load, show an inline retry state and keep the rest of the form usable. An edit preserves its current department unless the Admin changes it explicitly.

## Verification

Test form validation, the Driver approval toggle, API field errors, `LAST_ADMIN`, the reset dialog's password visibility, and empty, error, and forbidden states. Exercise the list-to-edit flow and responsive layout in Playwright. Run live integration checks against the backend endpoints when available.
