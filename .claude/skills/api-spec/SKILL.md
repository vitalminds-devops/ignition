---
name: api-spec
description: "Write or update the API specification: docs/api/api-spec.md (readable) and docs/api/openapi.yaml (the OpenAPI 3.1 contract), from the PRD, tech design, and data model. Use for /api-spec, as step 5 of /plan-project, or when endpoints change."
argument-hint: "[endpoints or changes]"
---

# API spec

Request: $ARGUMENTS

## Branch
- Inside `/plan-project` or `/change-request`: stay on their branch.
- On its own: set up `docs/api-spec-{YYYY-MM-DD}` first, as described in `git-conventions.md` (Docs branches).
- Never inside a task branch: tasks update the docs through `sync-docs`.

## Read first
- `docs/prd.md`, `docs/tech-design.md`, and `docs/data-model.md` (all should be Approved).
- `.claude/rules/api-design.md`: every convention (paths, envelope, errors, pagination, money, dates) comes from there.
- `docs/api/api-spec.md` and `docs/api/openapi.yaml` if they exist.

## Endpoint list first
- Map every user story to endpoints and show the list for approval before writing details: method, path, purpose, permission (action and subject, e.g. `update Product`), story IDs.
- Ask only what's missing, at most 4 questions at a time: filters and sorting per list, which fields each role may read or edit, which creates need idempotency, upload limits, rate limits on sensitive endpoints.

## Write
- `docs/api/openapi.yaml`, starting from [openapi-template.yaml](openapi-template.yaml):
  - OpenAPI 3.1 with server `/api/v1` and the security scheme chosen in the tech design.
  - A schema in `components.schemas` for every request and response body; reuse the shared `Error`, `PaginationMeta`, `Money`, and standard error responses.
  - Every operation has an `operationId` (camelCase, e.g. `listOrders`), one tag per backend module, a summary, request and response schemas, and its error responses.
  - Field names and types match the data model (camelCase in the API).
- `docs/api/api-spec.md` from [template.md](template.md): grouped by module, with an example request and response for each endpoint.
- The two must agree. `openapi.yaml` is the contract if they don't.

## Validate
- Lint the spec with `pnpm dlx @redocly/cli lint docs/api/openapi.yaml`. It downloads a tool, so ask the dev first. Without it, re-read the file for YAML errors and broken `$ref`s.

## Review
- Check that every user story is covered, every endpoint states its permission, every list is paginated, error responses are listed, and names match the data model.
- Summarize the endpoint count by module, notable decisions, and open questions, and ask for approval.
- On approval, set Status: Approved in `api-spec.md`, bump `info.version` in `openapi.yaml`, and update `docs/README.md`.
