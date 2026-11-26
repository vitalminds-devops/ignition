---
paths:
  - "backend/**"
---

<!-- Stack pack: NestJS · v1.1 · 2026-11 · Ready -->

# NestJS pack

How this project's NestJS backend meets `backend.md`, `authorization.md`, and the other core rules. The core rules win if anything here disagrees.

NestJS 12 as an ESM project. Check the versions in `backend/package.json` before using framework APIs: Nest 12 changed the module format, added schema validation, and changed the order of lifecycle hooks.

## Core concerns in NestJS
| Core concern | In NestJS |
|---|---|
| Login required by default | Global auth guard (`APP_GUARD`); `@Public()` opts a route out |
| Route permissions (CASL) | Global `PoliciesGuard`, registered after the auth guard, with `@Can('update', 'Product')` and `@AnyUser()`; routes with neither, and not `@Public()`, are rejected |
| Current user and ability | `@CurrentUser()` and `@CurrentAbility()` param decorators |
| Zod validation | `app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory }))`, with schemas on `@Body({ schema })`, `@Query({ schema })`, and `@Param('productId', { schema })` |
| Response wrapper | Global `ResponseInterceptor` (`APP_INTERCEPTOR`); `@RawResponse()` skips it; `@HttpCode(204)` for empty responses |
| Error handler | Global exception filter (`APP_FILTER`); throw Nest HTTP exceptions (`NotFoundException`, `ConflictException`, …) with a stable code |
| Request context | `nestjs-cls`: `ClsModule` mounted as middleware, `ClsService` in services, `ClsService.run` for jobs |
| Configuration | `@nestjs/config` with `registerAs` namespaces and a Zod `validationSchema` |
| Logging | `nestjs-pino` |
| Audit | `@Audit('stock.adjusted')` plus an audit interceptor |
| In-process events | `@nestjs/event-emitter` |
| Scheduled jobs | `@nestjs/schedule` (`@Cron`) |
| Queues (projects with Redis only) | `@nestjs/bullmq` |
| Cache | `@nestjs/cache-manager`: in memory, or a Redis store with Redis |
| Rate limits | `@nestjs/throttler` |
| File uploads | `FileInterceptor` (Multer) with `ParseFilePipe` validators for size and type |
| Health endpoints | `@nestjs/terminus` |
| API docs | `@nestjs/swagger` with `@ApiTags` per module; Zod schemas reach the document through `SwaggerModule.createDocument`'s `standardSchemaConverter`, using `createSchema` from `zod-openapi` |
| Clean shutdown | `app.enableShutdownHooks()` |

- Global guards run in the order they're registered: rate limiting (if global), then auth, then policies.
- Need something that isn't listed? Look for an official `@nestjs/*` package or a documented Nest technique first, and ask before adding anything else.

## Layout
```text
backend/
├── prisma/                schema.prisma, migrations/, seed.ts
├── prisma.config.ts       Prisma 7 configuration, including the database URL
├── src/
│   ├── main.ts            prefix, versioning, global validation pipe, helmet, CORS, shutdown hooks
│   ├── app.module.ts      global guards, filter, and interceptors
│   ├── config/            registerAs namespaces and the Zod env schema
│   ├── auth/              login and sessions (approach per project), @Public, @CurrentUser
│   ├── authz/             CASL: AbilityFactory, actions, casl-prisma wrapper, PoliciesGuard, @Can, @AnyUser
│   ├── common/            shared decorators, filter, interceptors, pagination and money schemas
│   ├── prisma/            PrismaModule: the one extended Prisma client
│   ├── health/
│   └── modules/
│       └── products/
│           ├── products.module.ts
│           ├── products.controller.ts
│           ├── products.service.ts
│           ├── products.service.spec.ts
│           └── products.schemas.ts    Zod schemas and their inferred types
└── test/                  API tests (*.e2e-spec.ts), factories, helpers
```
- One Nest module per business capability: `ProductsModule`, `ProductsController`, `ProductsService`. Export a service from its module when other modules need it.
- Constructor injection only. Fix circular dependencies by restructuring; `forwardRef` needs the dev's OK.

## Example
```ts
@Post()
@Can('create', 'Product')
create(@Body({ schema: createProductSchema }) input: CreateProductInput) { … }

@Get(':productId')
@Can('read', 'Product')
findOne(@Param('productId', { schema: z.uuid() }) productId: string) { … }
```

## Setup notes
- `nest new` with ESM brings Vitest (keep it) and oxlint (replace it with ESLint and Prettier, per `coding-standards.md`).
- Vitest needs `unplugin-swc` in `vitest.config.ts` for Nest's decorator metadata. If injected dependencies are `undefined` only in tests, check that first.
- Swagger UI at `/api/docs` is disabled in production.
