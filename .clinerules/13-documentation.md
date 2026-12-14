# 13 — Documentation

## Documentation is part of development
- A change is incomplete until its documentation is updated **in the same commit**.
- Docs are written for a future agent and a future maintainer, not for the author.
- No secrets, no real customer data, no unverified legal claims, no invented benchmarks.

## Architecture Decision Records
- `docs/architecture/adr/NNNN-kebab-title.md`, template `ADR_TEMPLATE.md`, index `ADR_INDEX.md`.
- Required before implementing: architecture/technology/sync/money/tenant/migration-level changes.
- Status is explicit: `proposed` | `accepted` | `superseded by NNNN` | `rejected`.
- Accepted ADRs are immutable; supersede, never rewrite.

## API documentation
- Every API/RPC surface documents: purpose, auth requirements, tenant scoping, idempotency,
  error codes, and request/response schema (Zod-derived where possible).
- Documented behaviour and implemented behaviour must not diverge silently.

## Database documentation
- One page per schema area: purpose, key tables, invariants, indexes, tenant scoping.
- Migration log: what changed, why, and the rollback/repair story.
- ERD or table list kept current with migrations.

## Migration documentation
- Each migration states: intent, affected tables, data impact, reversibility, verification step.
- Destructive migrations link to their ADR.

## Skill inventory maintenance
- `docs/development/SKILLS_INVENTORY.md` lists every skill with source, license, purpose, status.
- Adding/removing a skill updates the inventory **and** the routing matrix in the same commit.

## Phase reports
- `docs/development/PHASE_XX_Y_REPORT.md` per phase, with the mandatory sections
  (`15-phase-control.md`).
- Report verified vs unverified explicitly; never round up.

## Changelog maintenance
- Keep a `CHANGELOG.md` once shipping begins; group by `Added/Changed/Fixed/Security`.
- Internal refactors that change no behaviour may be omitted; user-visible changes may not.

## Evidence-based status reporting
- Every "done/passing/verified" claim names the command run and its real output.
- "Should work" is not evidence. Not verified is written as **NOT VERIFIED**.
