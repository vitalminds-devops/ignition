---
name: tech-design
description: "Write or update the technical design, docs/tech-design.md, plus ADRs in docs/adr/, covering the stack and its libraries, architecture, backend modules, auth, permissions, integrations, environments, and how the NFRs are met. Use for /tech-design, as step 3 of /plan-project, or when the architecture changes."
argument-hint: "[what to add or change]"
---

# Tech design

Request: $ARGUMENTS

## Branch
- Inside `/plan-project` or `/change-request`: stay on their branch.
- On its own: set up `docs/tech-design-{YYYY-MM-DD}` first, as described in `git-conventions.md` (Docs branches).
- Never inside a task branch: tasks update the docs through `sync-docs`.

## Read first
- `docs/prd.md`. It should be Approved; if not, say so and offer `/prd`.
- `docs/README.md`, plus `docs/tech-design.md` and `docs/adr/` if they exist.
- `.claude/rules/libraries.md`: the team's approved library for each common need.
- The core stack and conventions are fixed by `.claude/rules/`: TypeScript, pnpm, PostgreSQL with Prisma, REST, Zod, CASL, Tailwind, Vitest, Playwright, and Docker Compose on our servers. Don't re-decide them. The backend and frontend frameworks are chosen here. Record only project-specific choices, and treat any deviation from the core as an ADR that needs the dev's agreement.

## Decide with the dev
At most 4 questions at a time, each with a recommended option.
1. **Stack:** the backend and frontend frameworks. Offer the kit's ready packs first (see `.claude/stacks/`: NestJS for the backend, Next.js for the frontend). Any other TypeScript framework is fine, and gets a pack drafted after this step.
2. **Libraries for a framework without a pack:** before the pack is drafted, settle each slot in the pack template's Core concerns table that needs a library (`.claude/stacks/_template/`), with one recommended option each. For a Vue frontend, that's the router, the state store, the server-state cache, forms with Zod, the component library on Tailwind, and charts. Record the picks in the stack ADR; the drafted pack uses them.
3. **Libraries for the PRD's needs:** list what the features need, such as Excel exports, PDFs, charts, barcodes, file uploads, email, rich text, or maps. Use the approved library from `libraries.md` where it covers the need; for anything else, propose one library and ask. Record every pick in the Project libraries table, with an ADR for significant ones.
4. **Authentication** (chosen per project): JWT in httpOnly cookies, bearer tokens, or an external identity provider; session lifetime; password rules or SSO provider; MFA.
5. **Authorization (CASL, `authorization.md`):** where the permission rules live (code, database, or code plus per-user extras); the subjects and actions; ownership, scope, and field rules; single- or multi-tenant.
6. **Modules:** PRD features mapped to backend modules, and the dependencies between them.
7. **Integrations:** for each external system, the protocol, auth, timeouts and retries, webhooks, and what happens when it's down.
8. **Background jobs, file storage, email and SMS, caching:** only what the PRD needs. Redis only when queues or a shared cache are needed.
9. **Environments:** dev, staging, and production hosts and URLs; reverse proxy and TLS; the list of env vars.
10. **NFRs:** how each one in the PRD is met.

## Write
- `docs/tech-design.md` from [template.md](template.md), with a Mermaid architecture diagram and sequence diagrams for the 1 to 3 most complex flows.
- An ADR in `docs/adr/` for each significant decision, at least the stack (with its library picks), the auth approach, and the permission source, following `.claude/rules/documentation.md`. Link the ADRs from the design and from the decisions table in `docs/README.md`.

## Review
- Check that every PRD feature maps to a module, every PRD need has a library (or is built in-house on purpose), every NFR has an approach, every integration has failure handling, and the stack, auth, and permission decisions have ADRs.
- Summarize the decisions, risks, and open questions, and ask for approval.
- On approval, set Status: Approved and update `docs/README.md`.
