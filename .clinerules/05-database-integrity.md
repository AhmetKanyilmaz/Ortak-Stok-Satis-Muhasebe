# 05 — Database Integrity

## Responsibilities split
| Store | Owns |
| --- | --- |
| **PostgreSQL (Supabase)** | server truth for shared/tenant data, RLS, reporting, cross-device merge |
| **SQLite (device)** | durable local facts (sales, movements, outbox), catalog cache, offline auth cache |

Neither replaces the other. The device is the source of truth for *its own committed operations*;
the server is the source of truth for *other devices and tenants*.

## Migration-only schema changes
- Every schema change is a migration file, committed, ordered and reviewed.
- No ad-hoc DDL against a running database; no "quick fix" in a client.
- Applied migrations are never edited — add a new one.
- Local (SQLite) and server (Postgres) schemas evolve independently but stay aligned on contracts.

## Constraints (must exist in SQL, not only in TypeScript)
- Primary keys on every table; ids are non-guessable and stable.
- **Foreign keys** enforced (SQLite requires `PRAGMA foreign_keys = ON` on every connection).
- **Unique constraints** for idempotency keys, barcode per tenant, document numbers per tenant.
- `NOT NULL` by default; nullable only with a documented reason.
- `CHECK` constraints for non-negative money where the domain requires it.
- Composite FKs include `tenant_id` so a row can never reference another tenant's parent.

## Transaction boundaries
- One transaction per business operation (sale commit, receiving, transfer, count posting).
- No network, printing or navigation inside a transaction.
- Short transactions; serialize writes where the engine requires it.
- Partial writes are forbidden: all-or-nothing per operation.

## Tenant-aware constraints
- `tenant_id` NOT NULL on every tenant-owned table; part of unique keys and leading index column.
- RLS enabled on every tenant table, with policies for SELECT/INSERT/UPDATE/DELETE
  (UPDATE also needs `WITH CHECK` preserving `tenant_id`).

## Indexing
- Index the real access paths: `(tenant_id, barcode)`, `(tenant_id, sale_id)`, outbox
  `(state, next_attempt_at)`.
- Verify with `EXPLAIN QUERY PLAN` / `EXPLAIN ANALYZE`; no full scans on hot paths.
- Balance index count against ledger write cost.

## Data validation
- Validate at the boundary (Zod) **and** constrain in the database. Both, not either.
- Money: integer minor units. Quantities: fixed-point integers. Never `REAL`/float for either.
- Enumerations backed by `CHECK` or lookup tables, not free text.

## Auditability
- Financial and stock facts are append-only; corrections are reversing records with references.
- Audit log rows: actor, tenant, action, entity, before/after summary, result — append-only.
- Never log secrets or full PII.

## Backup and recovery
- Server: managed provider backups + documented restore drill.
- Device: export path for support; pre-migration backup copy.
- A restore that was never rehearsed is not a backup.

## Safe migration procedure
1. Write the migration + a test against a throwaway DB.
2. Additive-first (nullable column → backfill → switch reads → remove later).
3. Verify `foreign_key_check`/`integrity_check` after applying.
4. Keep a forward "repair" path; SQLite cannot roll back an applied migration.
5. Destructive changes (drop/rename/type change) require an ADR + owner approval.

## Never
- **Modify a production database without explicit owner authorization.**
- Run `supabase db reset` against a linked remote project.
- Delete ledger rows to "fix" a reconciliation mismatch.
