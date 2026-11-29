# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Fleet Officer** (office, desktop at 1280 px or wider): keeps every vehicle's LTO registration and insurance current, records fuel purchases, manages drivers and assignments, and pulls reports.
- **Maintenance Officer** (motorpool, desktop): runs repairs and maintenance through job orders, manages spare parts and stock, vendors and mechanics, and follows up flagged checklists.
- **Approvers** (any non-Driver with `canApproveJobOrders`): approve or return job orders, never their own.
- **Admin**: users, lookup lists, settings, audit log.
- **Viewer**: read-only, reports.
- **Driver** (company driver on a mid-range Android phone, often outdoors, sometimes on 3G): files pre-trip checklists with odometer photos and car washes from `/m`, and sees their assigned vehicle.

Roles and permissions: `docs/prd.md` §3 and `CLAUDE.md`.

## Product Purpose
VMS replaces the company's legacy fleet system in Oriental Mindoro. The vehicle is the core record: its profile brings together compliance, driver, fuel, job orders, trips, car washes, and parts. Success means no registration or insurance lapses unnoticed, job orders move through approval without paper, and a new driver files a checklist in under 3 minutes without training (NFR-11).

## Positioning
Vehicle status follows from what happens (assignments, open job orders, compliance) instead of being set by hand, and compliance is computed from dated LTO registration and insurance periods with their OR/CR documents. The interface is built around the plate and the paperwork the fleet office already uses.

## Operating Context
- Office staff work from LTO OR/CR documents, insurance policies, fuel POs and sales invoices, and job order slips.
- Drivers work at the motorpool and on site areas, in direct sun, with patchy signal; photos are resized on the phone before upload (NFR-02).
- Dates are shown in Asia/Manila as "24 Nov 2026"; money is PHP ("₱1,234.50"); odometer as "48,231.5 km" (NFR-12).

## Capabilities and Constraints
Scope, stories, and business rules: `docs/prd.md`. Pages and flows: `docs/ui-flows.md`. Stack: Next.js App Router with shadcn/ui and Tailwind (frontend), NestJS with Prisma and PostgreSQL (backend). English interface only. Light theme only; dark mode is not planned.

Terms to use as written: LTO registration, OR/CR, insurance, compliance period, job order (JO-YYYY-NNNN), assignment, checklist, trip, car wash, site area, stock movement.

## Brand Commitments
- Wordmark "VMS" next to a truck icon on a black tile (`DESIGN.md`, Logo). No other logo artwork exists.
- No client brand colors were given.

## Evidence on Hand
No real customer data, photos, or testimonials. All sample records in docs and mocks are synthetic and marked as such. Never use real plates, names, or license numbers.

## Product Principles
1. The plate is how people find and name a vehicle; show it first and the same way everywhere.
2. Healthy records stay quiet; only what needs action draws attention.
3. Use the office's own words and formats, not system words.
4. Never lose what someone typed, and never show a save as done before the server confirms it.
5. Driver screens must work one-handed, outdoors, on a slow phone.

## Accessibility & Inclusion
WCAG 2.1 AA for sign-in, checklist, car wash, fuel entry, and job order flows (NFR-10): keyboard usable, visible labels, sufficient contrast, errors announced. Driver tap targets at least 44 px.
