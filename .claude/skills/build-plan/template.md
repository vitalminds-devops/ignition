# Build plan: {Project name}

> Status: Draft · Version 0.1 · Updated {YYYY-MM-DD} · Based on PRD v{x}, tech design v{x}, data model v{x}, API spec v{x}, UI flows v{x}, test plan v{x}

## 1. Approach
{How work is sliced, team and roles, cadence, target dates.}

## 2. Milestones
| ID | Milestone | Goal | Target date | Exit criteria |
|---|---|---|---|---|
| M0 | Foundation | Running skeleton on the dev server | {date} | Health checks green on `development`, CI passing |
| M1 | {slice} | {…} | {date} | {…} |

## 3. Tasks

### M0. Foundation
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-0.1 | Set up branches, protection rules, and `development` as default | infra | – | git conventions | |
| T-0.2 | Scaffold the backend per its stack pack | backend | T-0.1 | tech design §3–4 | |
| T-0.3 | Scaffold the frontend per its stack pack | frontend | T-0.1 | UI flows §2 | |
| T-0.4 | Docker Compose for local dev and servers | infra | T-0.2, T-0.3 | Docker standards | |
| T-0.5 | CI: lint, typecheck, tests, build | infra | T-0.2, T-0.3 | | |

#### T-0.2: Scaffold the backend per its stack pack
- **What:** {description}
- **Acceptance criteria:**
  - [ ] {…}
- **Refs:** {stories, endpoints, entities, test cases}

### M1. {Milestone name}
| ID | Task | Area | Depends on | Refs | Issue |
|---|---|---|---|---|---|
| T-1.1 | {…} | backend | T-0.2 | US-01, `POST /orders`, TC-001 | |

## 4. Definition of done (every task)
- Code follows the team standards; typecheck, lint, tests, and build pass.
- New logic has tests; affected Playwright specs pass.
- Docs updated if behavior or contracts changed.
- PR reviewed and squash-merged into `development`.

## 5. Critical path
```mermaid
flowchart LR
  t01["T-0.1 Branches"] --> t02["T-0.2 Backend scaffold"]
  t01 --> t03["T-0.3 Frontend scaffold"]
  t02 --> t04["T-0.4 Docker Compose"]
  t03 --> t04
  t02 --> t11["T-1.1 …"]
```

## 6. Risks
| Risk | Impact | Mitigation |
|---|---|---|

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | {YYYY-MM-DD} | First draft |
