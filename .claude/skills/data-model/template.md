# Data model: {Project name}

> Status: Draft · Version 0.1 · Updated {YYYY-MM-DD} · Based on PRD v{x}, tech design v{y}

## 1. Overview
{The main entities and how they relate, in a few lines.}

## 2. ERD
```mermaid
erDiagram
  USER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : "appears in"
```

## 3. Entities
### {Entity} (`{table_name}`)
{Purpose.} Serves: US-xx, US-yy

| Field | Type | Constraints | Notes |
|---|---|---|---|
| id | UUID | PK | |
| {field} | {type} | {unique, required, default} | {meaning} |
| createdAt | timestamptz | default now() | |
| updatedAt | timestamptz | set on update | |

- Relations: {relation and onDelete behavior}
- Indexes: {fields and why}

## 4. Enums
| Enum | Values | Used by |
|---|---|---|

## 5. Data rules
- Uniqueness: {…}
- Soft delete and history: {…}
- Money and currency: {…}
- Tenant isolation: {…}
- Retention: {…}

## 6. Prisma schema draft
Models and enums only; generator and datasource settings come from the scaffolded project.

```prisma
model {Entity} {
  id        String   @id @default(uuid()) @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  @@map("{table_name}")
}
```

## 7. Seed data
- Reference data for every environment: {roles, statuses, settings}
- Fake data for development only: {…}

## 8. Open questions
- [ ] {…}

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | {YYYY-MM-DD} | First draft |
