---
paths:
  - "backend/**"
---

<!-- Stack pack: {Framework} · v0.1 · {YYYY-MM} · Draft -->

# {Framework} pack

How this project's {Framework} backend meets `backend.md`, `authorization.md`, and the other core rules. The core rules win if anything here disagrees.

{Framework} {version} as an ESM project. {Anything version-specific to check in `backend/package.json`.}

## Core concerns in {Framework}
| Core concern | In {Framework} |
|---|---|
| Login required by default, with a way to mark routes public | |
| Route permissions (CASL), rejecting routes that declare none | |
| Current user and ability in handlers | |
| Zod validation of body, query, and path parameters | |
| Response wrapper (`{ data }`, `{ data, meta }`) | |
| Central error handler | |
| Request context (`AsyncLocalStorage`) | |
| Configuration checked at startup | |
| pino logging with request IDs | |
| Declarative audit marking | |
| In-process events | |
| Scheduled jobs | |
| Rate limits | |
| File uploads (multipart) | |
| Health endpoints | |
| API docs from the code (Swagger UI) | |
| Clean shutdown | |

## Layout
{The folder tree for `backend/`, with one module per business capability as in `backend.md`.}

## Example
{One short route showing its permission declaration and Zod schemas.}

## Setup notes
{The scaffold command, test setup details, and anything else Claude needs to know.}
