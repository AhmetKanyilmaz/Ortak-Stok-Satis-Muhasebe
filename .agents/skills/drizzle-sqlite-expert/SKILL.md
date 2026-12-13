---
name: drizzle-sqlite-expert
description: Use when writing or changing local persistence code with Expo SQLite and Drizzle ORM — table definitions, migrations and their rollback/recovery, transactions, indices, foreign-key enforcement, query performance, or when local data integrity or corruption must be diagnosed. Triggers on "drizzle", "expo-sqlite", "migration", "PRAGMA", "foreign key constraint failed", "database is locked", "local db slow".
license: Proprietary
---

# Drizzle + Expo SQLite Expert

**Core principle:** the local database is a production database on a device you cannot reach
remotely. Migrations must be forward-safe, transactions must be short, and every constraint that
protects money or stock must exist in SQL, not only in TypeScript.

## Version-sensitivity rule

APIs here change between releases. Before writing code, verify against Context7:

- `resolve-library-id` + `query-docs` on `/drizzle-team/drizzle-orm-docs` for Drizzle APIs
  (`drizzle-orm/expo-sqlite`, `drizzle-kit` generation, `useMigrations`/`migrate`).
- For Expo SQLite itself, query `/websites/expo_dev_versions` (or `/expo/expo`) with the term
  `expo-sqlite` — there is no dedicated standalone Context7 library entry for it.
- Confirm the installed `expo-sqlite` / `drizzle-orm` versions in `package.json` before trusting any
  snippet, and never copy a snippet that targets a different major version.

## Schema rules

- D1. Money columns are `INTEGER` minor units; quantities `INTEGER` with a documented scale; never
  `REAL` for either. Use integer booleans and integer epoch-ms timestamps consistently.
- D2. Every tenant-owned table has `tenant_id` in the primary/unique key path and an index leading
  with `tenant_id`.
- D3. `PRAGMA foreign_keys = ON` must be enabled on every connection open; SQLite otherwise ignores
  FKs silently. Verify with a probe query, not by assumption.
- D4. Facts (sales, payments, movements) are append-only: no `UPDATE` path in repository code.
- D5. Hot lookup paths get explicit indices (e.g. `(tenant_id, barcode)` for scan lookups,
  `(tenant_id, sale_id)` for lines, outbox `state` + `next_attempt_at`).
- D6. Prefer narrow rows; avoid large JSON blobs in hot tables.

## Transactions

- One transaction per business operation (sale commit, receiving, transfer, count posting).
- Keep transactions short and purely local: **no network, no printing, no navigation inside**.
- Serialize writes (single writer) to avoid `SQLITE_BUSY`; retry only on busy/locked with a bounded
  budget and backoff.
- Nested writes use savepoints rather than a second connection.

## Migrations

- Generate migrations with Drizzle Kit; never hand-edit an already-applied migration file.
- Migrations are append-only and ordered.
- SQLite forbids many column alters: verify the generated SQL performs the correct table rebuild and
  preserves FKs and indices.
- Additive-first: add nullable columns / new tables → backfill → switch reads → remove later.
  Destructive changes need an ADR and a data-preserving plan.
- Migration runs before any feature query; a failure must leave the DB usable, never half-migrated
  silently.

## Rollback and recovery

- **SQLite has no automatic rollback of an applied migration.** Strategy: (a) run each migration in a
  transaction where the SQL allows it, (b) keep a pre-migration backup of the DB file, (c) ship a
  forward "repair" migration instead of a downgrade.
- On open failure: back up the corrupt/blocked file, surface a clear error, offer a documented
  recovery path (retry / restore backup / re-sync). Never delete a user's ledger to make the app boot.
- A migration-state marker must detect a crash mid-migration and resume or roll back.

## Query performance

- Measure with `EXPLAIN QUERY PLAN` before optimizing; assert no full table scan for barcode lookups
  and sale-line reads.
- Avoid N+1 in list screens; batch by ids or join.
- Paginate at the query level; never load a full stock ledger into memory.
- Balance index count against write cost on outbox/ledger tables.

## Backup and integrity

- Provide an export/backup path for local data (support + tenant offboarding).
- Run `PRAGMA integrity_check` in diagnostics, not on every launch.
- Never assume the DB file survives OS eviction/restore — the outbox boundary must tolerate it
  (see `offline-sync-engine`).

## Verification

1. `PRAGMA foreign_keys` returns 1 at runtime; a violating insert is rejected.
2. `EXPLAIN QUERY PLAN` for the barcode lookup shows index use, not a scan.
3. Kill the app during a sale transaction → no partial sale rows after restart.
4. Migrate from the previous app version's DB → rows intact, `PRAGMA foreign_key_check` clean,
   app boots.
5. Simulated corrupt file → recovery path works, ledger preserved.
6. Schema assertion test proves money/quantity columns are integers.

## Delegation

`financial-integrity` (column semantics) · `inventory-engine` (ledger tables) ·
`offline-sync-engine` (outbox, crash windows) · `multi-tenant-security` (local partitioning) ·
`expo-examples` for a canonical `with-sqlite` reference pattern.

## Red flags

- Money in a `REAL`/float column.
- Forgetting `PRAGMA foreign_keys` and assuming FKs work.
- A network call inside a DB transaction.
- Editing an applied migration.
- Dropping a table to "fix" a schema mismatch on a device with real sales.
- Loading an entire ledger to compute a balance in JS.

## Provisional decisions (Phase 00.2 — not yet ratified)

- Migration runtime: `useMigrations` hook vs boot-time `migrate()` before the router mounts.
- Single writer connection vs a small connection/queue abstraction.
- Backups as file copies vs logical exports.

