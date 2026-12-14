# ADR 0004 — SQLite migrations: controlled startup migration before app initialization

| Field | Value |
| --- | --- |
| **ADR ID** | 0004 |
| **Status** | `proposed` |
| **Date proposed** | 2026-12-13 |
| **Date decided** | `pending` |
| **Deciders** | project owner (pending) |
| **Related** | `.clinerules/05-database-integrity.md`, skills `drizzle-sqlite-expert`, `offline-sync-engine` |
| **Phase** | 00.3 |

## Context

The device database holds unsynced sales. A migration failure on a device we cannot reach is a
data-loss event, and a half-applied migration can brick the till. Drizzle supports a `migrate()`
function and a `useMigrations` hook; the app must decide *when* migrations run relative to router
mount, session restore and the sync loop, and what the user sees when they fail.

## Decision

We will run a **controlled startup migration** that completes **before** the application is
initialized (before router/session-dependent screens mount), using an explicit boot sequence:

1. Open the database, enable `PRAGMA foreign_keys`.
2. Detect migration state (marker + journal).
3. Take a pre-migration backup copy of the DB file when a migration is pending.
4. Apply pending migrations inside transactions where the SQL permits.
5. Verify (`PRAGMA foreign_key_check`, cheap integrity probe).
6. Only then initialize the app (session restore, router mount, sync loop start).

On failure the app enters an explicit **recovery screen** (retry / restore backup / diagnostics) and
never deletes the ledger to boot.

Scope: the device SQLite database only. Server migrations follow the Supabase migration flow.
Not covered: server-side migration rollout policy (Phase 00.6).

**`proposed`** — must be validated for startup latency and failure UX on low-end Android before
`accepted`.

## Alternatives

| Alternative | Assessment |
| --- | --- |
| `useMigrations` hook after mount | Simple and idiomatic, but screens can render against an old schema; race with the sync loop. |
| Lazy migration on first DB use | Spreads failure across arbitrary code paths; worst debuggability. |
| Migrate only when online | Worst option: contradicts offline-first; a device could run stale schema indefinitely. |
| Wipe and re-download on schema change | Destroys unsynced sales — **forbidden**. |

## Trade-offs

- **Gains:** one controlled moment for schema change; no screen can touch an incompatible schema;
  recovery path is explicit; sync starts only on a valid schema.
- **Costs:** startup latency proportional to pending migrations (mitigated by additive-first
  migrations); more boot-sequence code; needs a splash/blocking state before the router.
- **Reversibility:** easy — the boot hook can be re-shaped; the *policy* (migrate before use) is the
  durable part.
- **Risks:** (a) long migration on a low-end device looks like a hang; (b) a partially-applied
  migration if a statement is not transactional; (c) backup copy doubles disk usage briefly.

## Security implications

- Backup files contain tenant data: stored in app-private storage, excluded from any export unless
  the user explicitly exports, purged after successful migration.
- Recovery screen must not leak schema internals to an unauthenticated viewer.

## Operational implications

- Additive-first migration strategy is a hard requirement, not a preference.
- Every migration ships with a test that applies it to the previous release's schema.
- Support needs a documented path to retrieve diagnostics/backup from a device.
- App startup telemetry: migration duration per version, failure rates.

## Verification strategy

1. Upgrade test: previous-release DB + migration → rows intact, `foreign_key_check` clean, app boots.
2. Failure injection: corrupt DB → recovery screen appears, ledger file preserved, no auto-wipe.
3. Interrupt test: kill the app during a migration → next launch resumes or rolls back cleanly.
4. Startup budget: measured migration time on the slowest supported device stays within the documented
   splash budget (number to be set in Phase 00.8).
5. Ordering: sync loop does not start before migration completes (assert via test hook).
6. Backup cleanup: backup removed after success; no orphan files accumulate.

## Approval status

- Proposed by: agent, 2026-12-13.
- Reviewed by: **NOT REVIEWED**.
- `accepted` requires startup-time measurements and confirmation of the recovery-screen UX.

## Open questions

- Do we need a blocking splash with progress, or is a simple static screen enough?
- Backup retention: keep N versions or only the latest?
- How do we test migrations on a real low-end device in CI (or is that manual)?
