# Test plan: {Project name}

> Status: Draft · Version 0.1 · Updated {YYYY-MM-DD} · Based on PRD v{x}, API spec v{y}, UI flows v{z}

## 1. Strategy
| Level | Tool | Scope | When it runs |
|---|---|---|---|
| Backend unit | Vitest | Services, utils, guards | Every commit, CI |
| Backend API | Vitest + Supertest + test PostgreSQL | Every endpoint | Before push, CI |
| Frontend unit | Vitest + Testing Library | Components and hooks with logic | Every commit, CI |
| E2E | Playwright | Critical journeys | Before push when flows change, CI, staging |
| UAT | Manual | Acceptance on staging | Before `staging` → `main` |

## 2. Coverage matrix
| AC | Summary | Test cases | Level |
|---|---|---|---|
| AC-01.1 | {…} | TC-001 | API |

## 3. Test cases
### TC-001: {title}
- Covers: AC-01.1
- Level: {unit, API, E2E}
- Preconditions: {data, role}
- Steps: {…}
- Expected: {…}

## 4. Access control matrix
| Endpoint or page | {Role A} | {Role B} | Anonymous |
|---|---|---|---|
| `GET /orders` | 200 (own only) | 200 | 401 |

## 5. Critical journeys (Playwright)
| Journey | Stories | Spec file |
|---|---|---|
| {journey} | US-01, US-02 | `e2e/{name}.spec.ts` |

## 6. Non-functional tests
| NFR | Method | Target | When |
|---|---|---|---|

## 7. Test data
- Factories: {…}
- Seeded test accounts per role: {…}
- Fake data only; no production data in any environment below production.

## 8. Environments and criteria
| Environment | Branch | Entry criteria | Exit criteria |
|---|---|---|---|
| Local and CI | task branch → `development` | Code complete | All checks green |
| Staging (UAT) | `staging` | Release candidate deployed | UAT sign-off by {owner} |
| Production | `main` | UAT signed off | Smoke tests pass |

## 9. Risks and open questions
- [ ] {…}

## Change log
| Version | Date | Change |
|---|---|---|
| 0.1 | {YYYY-MM-DD} | First draft |
