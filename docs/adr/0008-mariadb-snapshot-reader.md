# ADR 0008 — MariaDB snapshot reader for the migration CLI

**Status:** Accepted

**Date:** 2026-12-02

## Context

The short-lived migration must read MariaDB's restored data, including generated columns, while the application uses Prisma with the PostgreSQL adapter.

## Decision

Use `mysql2` as a direct backend dev dependency. Use the version already resolved in the pnpm lockfile. Keep MariaDB connection code in the standalone migration scripts and use the existing Prisma factory for PostgreSQL. The migration spec documents the reader permissions and setup. [Legacy migration foundation](../superpowers/specs/2026-12-02-legacy-migration-foundation.md)

## Consequences

The CLI can query the restored database through a typed promise API without booting Nest. The application's runtime dependency manifest and Prisma datasource stay focused on PostgreSQL. Remove the dev dependency when the temporary tool is retired.

## Alternatives considered

Parsing the SQL dump would require reproducing MariaDB restore behavior. Shelling out to the MariaDB client would introduce a runtime executable dependency and a separate output parser.
