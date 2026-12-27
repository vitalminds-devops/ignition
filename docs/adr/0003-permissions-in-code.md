# 0003. Permission source: CASL rules in code, plus the per-user approval flag

- **Status:** Accepted
- **Date:** 2026-11-24

## Context
The PRD defines five fixed roles (Admin, Fleet Officer, Maintenance Officer, Viewer, Driver) and one per-user permission, "Can approve job orders", which can be granted to anyone except a Driver. Admins don't need to design roles in the app. `authorization.md` asks each project to pick one rule source.

## Decision
- Source: **code**. `src/authz/role-permissions.ts` has one function per role that adds CASL `can` rules, with ownership conditions such as `{ driverId: user.driverId }` for Drivers.
- The approval permission is a boolean on the user (`canApproveJobOrders`). The `AbilityFactory` adds `approve` and `return` on `JobOrder` when it's true and the role isn't Driver.
- Self-approval is blocked with `cannot('approve', 'JobOrder', { submittedById: user.id }).because(...)` (PRD BR-20), and the same for whoever changed the scope or cost while For approval.
- Field rules restrict driver personal fields to Admin and Fleet Officer.
- Changing a role's permissions means a code change and a PR. Granting the approval flag is a user setting, and it's audited.

## Consequences
- Rules are reviewed, versioned, and covered by `AbilityFactory` unit tests per role.
- No role editor to build or test.
- A new role or a changed role needs a release.

## Alternatives considered
- **Database rules (configurable roles):** flexible, but the dev chose fixed roles, and it adds a role editor, rule validation, and caching.
- **Code plus `user_permissions` rows:** more general than one flag needs.
