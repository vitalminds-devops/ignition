---
name: data-model
description: "Write or update the data model, docs/data-model.md, with entities, relationships, an ERD, constraints, indexes, and a Prisma schema draft for PostgreSQL. Use for /data-model, as step 4 of /plan-project, or when entities change."
argument-hint: "[what to add or change]"
---

# Data model

Request: $ARGUMENTS

## Branch
- Inside `/plan-project` or `/change-request`: stay on their branch.
- On its own: set up `docs/data-model-{YYYY-MM-DD}` first, as described in `git-conventions.md` (Docs branches).
- Never inside a task branch: tasks update the docs through `sync-docs`.

## Read first
- `docs/prd.md` and `docs/tech-design.md` (both should be Approved), `.claude/rules/database-prisma.md`, and `docs/data-model.md` and `backend/prisma/schema.prisma` if they exist.

## Derive, then ask
- Derive entities, fields, and relations from the PRD stories, business rules, and the tech design's modules.
- Ask only what the docs don't answer, at most 4 questions at a time: uniqueness rules, what happens to children when a parent is deleted, soft delete or history needs, multi-tenancy, money and currency handling, data retention.

## Write
Write `docs/data-model.md` from [template.md](template.md):
- A Mermaid `erDiagram` of all entities.
- One table per entity: field, type, constraints, notes, and the PRD stories it serves.
- Enums, indexes, and delete behavior for every relation.
- A complete Prisma schema draft (models and enums) following `database-prisma.md`: snake_case `@@map`/`@map`, UUID ids, `timestamptz`, `Decimal` for money, indexed foreign keys.
- Don't create or edit `backend/prisma/schema.prisma` or migrations here. That happens during implementation, with approval.

## Review
- Check that every entity in the PRD is covered, every relation has `onDelete` chosen, every foreign key is indexed, and every list filter or sort in the PRD has a supporting index.
- Summarize the entities, key constraints, and open questions, and ask for approval.
- On approval, set Status: Approved and update `docs/README.md`.
