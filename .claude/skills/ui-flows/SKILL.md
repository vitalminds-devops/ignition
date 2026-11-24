---
name: ui-flows
description: "Write or update UI pages and user flows, docs/ui-flows.md: sitemap, page inventory with data and actions, forms, Mermaid user flows, and UI states, mapped to API endpoints and the frontend pack's components. Use for /ui-flows, as step 6 of /plan-project, or when screens change."
argument-hint: "[pages or flows to add or change]"
---

# UI pages and flows

Request: $ARGUMENTS

## Branch
- Inside `/plan-project` or `/change-request`: stay on their branch.
- On its own: set up `docs/ui-flows-{YYYY-MM-DD}` first, as described in `git-conventions.md` (Docs branches).
- Never inside a task branch: tasks update the docs through `sync-docs`.

## Read first
- `docs/prd.md` and `docs/api/api-spec.md` (both should be Approved), `.claude/rules/frontend.md` and the active frontend pack, and `docs/ui-flows.md` if it exists.

## Ask only what's missing
At most 4 questions at a time:
- Navigation per role, and which pages are public vs signed-in.
- Main devices (mobile-first or desktop-first).
- Branding: logo, colors, fonts; existing designs to follow (Figma links, screenshots).
- Languages and any accessibility requirements beyond the standard.

## Write
Write `docs/ui-flows.md` from [template.md](template.md):
- **Sitemap:** the route tree, with public and signed-in areas kept apart.
- **Pages:** for each route, its purpose, roles, the data shown (endpoint), actions (endpoint), the loading, empty, error, and forbidden states, the main components from the pack's component library, and the stories it serves.
- **Forms:** fields, validation matching the API schemas, submit behavior, and how API errors are shown.
- **Flows:** a Mermaid flowchart for each key journey (one per main user story), including error branches.

## Review
- Check that every user story is reachable through a flow, every page's data comes from a defined endpoint, every form has validation, and every page has empty and error states.
- Summarize the pages, flows, and open questions, and ask for approval.
- On approval, set Status: Approved and update `docs/README.md`.
