---
paths:
  - "frontend/**"
---

<!-- Stack pack: Next.js · v1.1 · 2026-11 · Ready -->

# Next.js pack

How this project's Next.js frontend meets `frontend.md` and the other core rules. The core rules win if anything here disagrees.

Next.js App Router · shadcn/ui on Tailwind · TanStack Query · React Hook Form with Zod · Zustand · `@casl/react`. Check the Next.js and React versions in `frontend/package.json` before using framework APIs. App Router APIs have changed between major versions (async `params` and `cookies()`, caching defaults, the middleware file), so follow the docs for the installed version.

## Core concerns in Next.js
| Core concern | In Next.js |
|---|---|
| Rendering model | Server Components by default; client components only where needed (below) |
| Server-state cache | TanStack Query, with key factories per feature (`productKeys.all`, `productKeys.list(params)`, `productKeys.detail(id)`) and hooks in `features/{feature}/hooks` (`useProducts`, `useCreateProduct`) |
| Forms with Zod | React Hook Form with `zodResolver`, rendered with shadcn/ui form components |
| Component library | shadcn/ui: `pnpm dlx shadcn@latest add {component}` installs packages, so ask first; customize through variants and theme tokens; toasts through `sonner` |
| Charts | shadcn/ui chart components, built on Recharts |
| Icons | `lucide-react` |
| Client store | Zustand stores in `src/stores/use-{name}-store.ts`, used only in client components |
| Permissions in the UI | `@casl/react`: an ability built from the `/auth/me` rules in a context provider, with `<Can>` and `useAbility` |
| Public env vars | `NEXT_PUBLIC_*`, baked in at build time |
| Route protection | Server-side checks in layouts and in the middleware (or proxy) file, plus checks in server code |
| Loading, empty, error states | `loading.tsx`, `error.tsx`, `not-found.tsx`, or states inside the component |
| Production build | `output: 'standalone'`; the Docker runtime stage copies `.next/standalone`, `.next/static`, and `public/` |

## Layout
```text
frontend/src/
├── app/
│   ├── (public)/          login and other signed-out pages
│   ├── (app)/             signed-in area; layout.tsx holds the navigation
│   ├── layout.tsx         root layout: fonts, providers
│   └── healthz/route.ts   health check
├── components/
│   ├── ui/                shadcn/ui components
│   └── …                  shared app components
├── features/
│   └── products/          components/, hooks/, api.ts, schemas.ts, types.ts
├── lib/                   API client, query client, env, utils (cn)
└── stores/                Zustand stores (global client state only)
```

## Server and client components
- Add `'use client'` only for state, effects, event handlers, or browser APIs, and keep client components small and low in the tree.
- Server-only modules (the server API client, server config) start with `import 'server-only'`; never import them into client components.
- Initial page data is fetched in Server Components. Interactive client-side data and all mutations use TanStack Query.
- Server code calls the API through the internal API URL; browser code uses `NEXT_PUBLIC_API_URL`.
- Be explicit about caching and revalidation. Never cache user-specific data where another user could receive it.

## Other Next.js rules
- `next/link` for internal links, `next/image` for images, `next/font` for fonts. Page metadata through `metadata` or `generateMetadata`.
- Use optimistic updates only when the UX needs them.
- Async Server Components can't run in Vitest; cover them with Playwright.
