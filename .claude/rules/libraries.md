---
paths:
  - "backend/**"
  - "frontend/**"
  - "docs/tech-design.md"
---

<!-- Team standard · v1.0 · 2026-11 -->

# Approved libraries

One pick for each common need, so every project uses the same tools. The core rules already fix TypeScript, pnpm, Prisma, Zod, CASL, Tailwind, pino, Vitest, Supertest, Testing Library, and Playwright. The stack packs pick the framework-specific libraries: forms, the server-state cache, the component library, charts, and file-upload handling.

## How to use this list
- **The need is listed:** use the listed library. No debate and no ADR; installing it still needs the dev's OK, like any package.
- **The need isn't listed:** propose one library that's maintained, widely used, and MIT, Apache-2.0, or similarly licensed, and ask the dev. A significant choice gets an ADR. The tech design records each project's picks in its Project libraries table.
- **The platform comes first:** built-in `fetch`, `crypto.randomUUID()`, `Intl.NumberFormat`, and `AsyncLocalStorage` need no package.
- Never add a second library for a need the project already covers.
- Changing this list is a team decision, made like any other kit change.

## Both apps
| Need | Use | Notes |
|---|---|---|
| Dates and time zones | `date-fns` with `@date-fns/tz` | Store UTC; show `Asia/Manila` with `TZDate` or the `in` option |
| HTTP calls | Built-in `fetch` | Always set a timeout: `AbortSignal.timeout(ms)` |
| Random IDs | `crypto.randomUUID()` | Database ids come from Prisma |
| Phone numbers | `libphonenumber-js` | Validate and format; store in E.164 (`+639171234567`) |
| Fake test data | `@faker-js/faker` | In test factories only |

## Backend
| Need | Use | Notes |
|---|---|---|
| Money math | `Prisma.Decimal` | Never a JavaScript `number` for money |
| Password hashing | `argon2` | argon2id; never log or return hashes |
| JWTs, if the login approach uses them | `jose` | |
| Excel import and export | `exceljs` | Use its streaming reader and writer for large files |
| CSV import and export | `csv-parse`, `csv-stringify` | |
| PDFs (invoices, reports) | `pdfmake` | Tables, columns, and page breaks from a document definition. Pixel-perfect HTML layouts need an HTML-to-PDF service (headless Chromium in its own container) and an ADR |
| Email | `nodemailer` over SMTP, with templates written in MJML | Send after the database commit. In development, deliver to a local Mailpit container so no real email goes out |
| File storage | A Docker volume, or `@aws-sdk/client-s3` for S3-compatible storage | The tech design picks; the backend pack handles multipart uploads |
| Image resizing and thumbnails | `sharp` | pnpm asks you to approve its install script |
| Barcodes and QR codes | `bwip-js` | |
| Durable jobs without Redis | `pg-boss` | Retries and schedules stored in PostgreSQL; needs an ADR |
| Queues with Redis | BullMQ | Only when the tech design adds Redis (`backend.md`) |

## Frontend
| Need | Use | Notes |
|---|---|---|
| Money and number display | `Intl.NumberFormat` | `'en-PH'` with currency `'PHP'`; no money math in the browser |
| Data tables | TanStack Table | Headless; style it with Tailwind and the pack's components |
| Rich text editing | Tiptap | The backend sanitizes the HTML before storing it |
| Icons | Lucide | The pack's package, such as `lucide-react` |
| API mocking in tests | MSW | Mocks at the network level (`testing.md`) |
| Charts, forms, server-state cache, components | The frontend pack | The Next.js pack uses shadcn/ui charts, React Hook Form, and TanStack Query |
