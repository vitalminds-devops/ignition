# Technical design: {Project name}

> Status: Draft · Version 0.1 · Updated {YYYY-MM-DD} · Owner: {name} · Based on PRD v{x}

## 1. Summary
{The approach in one paragraph.}

## 2. Architecture
```mermaid
flowchart LR
  user[Browser] --> proxy[Reverse proxy with TLS]
  proxy -->|"/"| web[{Frontend framework} frontend]
  proxy -->|"/api"| api[{Backend framework} API]
  web -->|server-side calls| api
  api --> db[(PostgreSQL)]
  api --> ext[External services]
```
{What each part is responsible for.}

## 3. Stack
- Core (every project): TypeScript · pnpm · PostgreSQL + Prisma · REST · Zod · CASL · Tailwind · Vitest · Playwright · Docker Compose on Ubuntu.
- Backend: {framework} · pack `{pack}` ({Ready or Draft}) · ADR-{NNNN}
- Frontend: {framework} · {component library} · pack `{pack}` ({Ready or Draft}) · ADR-{NNNN}

### Project libraries
| Need (from the PRD) | Library | From | ADR |
|---|---|---|---|
| {e.g. Excel export of the stock report (US-14)} | {`exceljs`} | Approved list | – |
| {e.g. delivery map (US-20)} | {library} | New pick | ADR-{NNNN} |

## 4. Backend modules
| Module | Responsibility | PRD features | Depends on |
|---|---|---|---|

## 5. Authentication and authorization
- Authentication: {approach}. See ADR-{NNNN}.
- Session and token lifetime: {…}
- Permissions:

| Permission | {Role A} | {Role B} |
|---|---|---|
| {action} | ✓ | – |

- Ownership and tenant rules: {…}

## 6. Integrations
| System | Purpose | Protocol | Auth | Timeouts and retries | When it's down |
|---|---|---|---|---|---|

## 7. Key flows
### {Flow name} (US-xx)
```mermaid
sequenceDiagram
  actor U as User
  participant W as Frontend
  participant A as API
  participant D as PostgreSQL
  U->>W: Submit form
  W->>A: POST /api/v1/{resource}
  A->>D: Insert record
  A-->>W: 201 Created
  W-->>U: Confirmation
```

## 8. Background jobs
| Job | Trigger or schedule | What it does | Idempotency |
|---|---|---|---|

## 9. Non-functional requirements
| NFR | How we meet it |
|---|---|

## 10. Environments and deployment
| Environment | Branch | Host or URL | Notes |
|---|---|---|---|
| Development | `development` | {host} | |
| Staging | `staging` | {host} | UAT |
| Production | `main` | {host} | |

Env vars (names only):

| Name | App | Purpose |
|---|---|---|

## 11. Observability
{Project-specific logs, health checks, monitors, and alerts beyond the team standard.}

## 12. Security and privacy
{Threats specific to this project, personal data handled, and mitigations.}

## 13. Risks and open questions
- [ ] {…}

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | {YYYY-MM-DD} | First draft |
