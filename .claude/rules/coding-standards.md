<!-- Team standard · v1.4 · 2026-11 -->

# Coding standards (TypeScript, all apps)

## Tooling
- TypeScript `strict` mode everywhere. ESLint and Prettier decide style: run them, don't hand-format, and don't change their configs without the dev's OK.
- Node.js version from `engines` / `.nvmrc`. pnpm as the package manager (below).

## Package manager: pnpm
- Each app (`backend/`, `frontend/`) is its own pnpm project: its own `package.json`, a committed `pnpm-lock.yaml`, and a `pnpm-workspace.yaml` for pnpm settings. Run pnpm inside the app folder. There's no workspace at the repo root.
- Pin the pnpm version in each app's `packageManager` field (`"packageManager": "pnpm@{version}"`); pnpm switches to that version by itself. Update it with `pnpm self-update` inside the app, in its own PR.
- Install with `pnpm install`; CI and Docker use `pnpm install --frozen-lockfile`. Run scripts with `pnpm run {script}`, local tools with `pnpm exec {tool}`, and one-off tools with `pnpm dlx {package}`.
- pnpm blocks dependency install scripts until they're reviewed, and the install fails while any are unreviewed. Approve one only when the package needs it to work (Prisma usually does; a script that only prints a message doesn't), with `pnpm approve-builds`, which records the decision in `allowBuilds` in `pnpm-workspace.yaml`. Approvals need the dev's OK.
- Only pnpm: a `package-lock.json` or `yarn.lock` in an app is a mistake.

## Naming
| Thing | Convention | Example |
|---|---|---|
| Files and folders | kebab-case | `order-items.service.ts`, `order-card.tsx` |
| Variables, functions, methods | camelCase | `calculateTotal` |
| Classes, types, interfaces, UI components | PascalCase | `OrdersService`, `OrderCard` |
| Module-level constants | UPPER_SNAKE_CASE | `MAX_PAGE_SIZE` |
| Booleans | `is` / `has` / `can` / `should` prefix | `isActive`, `hasAccess` |
| Enum-like values | UPPER_SNAKE_CASE strings | `'PENDING'` |

- Functions start with a verb (`getOrder`, `sendReminder`). No abbreviations except well-known ones (`id`, `url`, `dto`).
- Use the domain terms from the PRD glossary in names.

## Types
- No `any`. Use precise types, generics, or `unknown` plus narrowing. No `@ts-ignore`; `@ts-expect-error` only with a comment saying why.
- `interface` for object shapes; `type` for unions, intersections, and utility types.
- Prefer string literal unions or `as const` objects over TypeScript `enum` (Prisma-generated enums are fine).
- Explicit return types on exported functions and public methods.
- No non-null assertions (`!`) unless the reason is obvious from the surrounding code. Handle "maybe missing" values explicitly.

## Functions and structure
- One job per function; aim for under ~40 lines. If a function needs comments to separate its sections, split it.
- At most 3 positional parameters; beyond that, take one object.
- Early returns instead of nested `if`s. No nested ternaries.
- Prefer pure functions and immutable updates (spread, `map`, `filter`) over mutation.
- No magic numbers or strings: name them as constants or put them in config.
- Delete dead code; don't comment it out.

## Async and errors
- `async`/`await`, not `.then()` chains. No floating promises: await or return them.
- Run independent async work together with `Promise.all`; don't `await` independent calls one by one in a loop.
- Never swallow errors. Catch only to handle, add context, or translate; otherwise let them propagate.
- Throw `Error` subclasses, never strings or plain objects.
- Validate external input at the boundary with Zod schemas (in both apps) and trust typed values inside.

## Imports and modules
- Named exports. Default exports only where a framework requires them (for example Next.js pages and layouts).
- Imports across folders use the app's path alias: `@/` in the frontend, `#src/` in the backend. Relative imports only inside the same feature folder; the backend's ESM imports keep their `.js` extension.
- No circular imports. Avoid barrel files (`index.ts` re-exporting a folder); they hide cycles and slow builds.

## Dates, money, numbers
- Store and send dates in UTC (ISO 8601 with `Z`). Convert to the user's time zone (default `Asia/Manila`) only for display.
- Money is never a floating-point number: `Prisma.Decimal` on the backend, decimal strings plus a currency code in the API, formatting only on the frontend.
- Dates use `date-fns` with `@date-fns/tz` (`libraries.md`). Don't add a second date or number library.

## Comments
- Explain why, not what. If code needs a "what" comment, rename or extract instead.
- JSDoc on exported functions whose behavior isn't obvious from the name and types.
- `TODO` comments reference an issue: `// TODO(#123): handle partial refunds`.

## Dependencies
- Ask before adding a package. Use the approved library in `libraries.md` when it covers the need, and what's already installed otherwise. For anything else, justify it in the PR (maintenance, size, license) and write an ADR if it's a significant choice.
