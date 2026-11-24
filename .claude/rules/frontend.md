---
paths:
  - "frontend/**"
---

<!-- Team standard · v1.0 · 2026-11 -->

# Frontend standards (any framework)

These apply to every frontend, whatever framework the project picked. The project's frontend pack in `.claude/rules/` (for example `nextjs.md`) shows how to do each of them in that framework. If the pack and this file disagree, this file wins; point out the conflict to the dev.

Fixed for every frontend: TypeScript, Tailwind CSS, Zod for forms and env, CASL for permission-aware UI, Vitest with Testing Library, and Playwright (`testing.md`).

## Structure
- Feature code lives in `src/features/{feature}/`: components, data hooks or composables, API calls, schemas, and types. Shared building blocks go in `src/components/`. Route and page files stay thin and compose feature components.
- No API routes under `/api` in the frontend: that path belongs to the backend behind the reverse proxy.
- Check the framework's version in `frontend/package.json` before using its APIs.

## Talking to the API
- One API client in `src/lib/` adds the base URL, credentials, and `X-Request-Id`; unwraps `{ data }` and `{ data, meta }`; and turns `{ error }` into a typed `ApiError` (`code`, `message`, `details`). No hardcoded URLs.
- Server data lives in a server-state cache (the pack names it), with query keys from one factory per feature. After a change, invalidate what it affects.

## State
- Server data → the server-state cache. Never copy it into a client store.
- Shareable UI state (filters, pagination, tabs) → URL query parameters.
- Local UI state → the component.
- Global client-only state (sidebar, multi-step drafts) → a small store, only when needed. No tokens or personal data in persisted stores.

## Forms
- Validate with Zod schemas in `src/features/{feature}/schemas.ts` that mirror the API's rules.
- Show API validation errors (`error.details`) on the matching fields. Disable submit while a request is pending. Confirm destructive actions.

## Pages and states
- Every page handles loading, empty, error, and forbidden states.
- Mobile-first, responsive layouts.
- Accessible by default: semantic HTML, a label on every input, alt text, visible focus, full keyboard access, and sufficient contrast.

## Styling
- Tailwind utilities only, with classes combined through one helper (`cn()`). No inline styles, and no new CSS files beyond the theme tokens. Avoid arbitrary values (`w-[37px]`) unless the design needs them.
- Use the pack's component library (built on Tailwind) before building custom components. Adding components that install packages needs the dev's OK.

## Login and permissions
- Follow the login approach in the tech design. Never keep tokens in `localStorage`.
- After login, fetch `GET /api/v1/auth/me` and build a CASL ability from its `rules` (the pack names the helper). Use it for subject and field checks, such as showing the products menu (`can('read', 'Product')`) or the cost price column. Never pass it a record: rule conditions are evaluated on the server.
- Buttons that depend on one record (edit only your own drafts) use that record's `allowedActions` from the API.
- Fetch `/auth/me` again when roles change. Hiding something isn't security: the API checks every request, and the pack protects routes on the server where the framework allows it.

## Environment
- Validate env vars with a Zod schema in `src/lib/env.ts`. Public env vars (bundled into the browser, like `NEXT_PUBLIC_*` or `VITE_*`) never hold secrets.
