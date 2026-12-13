---
name: mobile-quality-assurance
description: Use when planning, writing or reviewing tests for POS-critical behaviour — offline checkout, duplicate scans, duplicate sale submission, crash during checkout, network interruption, concurrent devices, inventory reconciliation, monetary rounding, returns, cross-tenant access, migrations or hardware failure; or when deciding what evidence is required before a feature is called done. Triggers on "test", "senaryo", "nasıl doğrularız", "regression", "maestro", "jest", "e2e".
license: Proprietary
---

# Mobile Quality Assurance (POS)

**Core principle:** the test suite exists to protect money and records. Coverage percentage is
irrelevant; *unverified money paths* are the defect. Every scenario here maps to a domain skill
that owns the rule being tested.

## Layering (use the cheapest layer that can prove the rule)

| Layer | Tool | Proves |
| --- | --- | --- |
| Pure unit | Jest | money math, rounding, normalization, receipt formatting, state machines |
| Domain/integration | Jest + in-memory SQLite | transactions, ledger reconciliation, outbox transitions, migrations |
| Component | React Native Testing Library | states, duplicate-tap guards, i18n strings |
| End-to-end | Maestro | real checkouts, permissions, offline toggling, hardware-absent paths |

Write the test at the lowest layer that can actually fail for the right reason. Do not simulate a
money rule in an e2e flow when a unit test proves it precisely.

## Mandatory scenario catalogue

Each item names the owner skill whose rules it verifies. These are **instructions for future test
work**, not implemented features.

1. **Offline checkout** — airplane mode on: scan → cart → pay → sale persisted locally, visible in
   the pending-sync indicator, synced after reconnect. (`offline-sync-engine`, `pos-engine`)
2. **Duplicate barcode scan** — same code twice inside the debounce window adds one line; repeated
   deliberate scans follow the documented quantity rule. (`barcode-scanner`)
3. **Duplicate sale submission** — double-tap "complete" and replay of the same request produce
   exactly one sale and one server record (idempotency key). (`pos-engine`, `offline-sync-engine`)
4. **Crash during checkout** — kill the app mid-transaction: no partial sale, outbox resumes, no
   duplicate on restart. (`drizzle-sqlite-expert`, `offline-sync-engine`)
5. **Network interruption mid-sync** — queue survives, retries with backoff, terminal 4xx surfaces a
   visible alert. (`offline-sync-engine`)
6. **Concurrent devices** — two devices sell the last unit offline: both sales survive as facts and
   the merged ledger reconciles; negative balance is explainable. (`inventory-engine`)
7. **Inventory reconciliation** — recompute every balance from movements and assert exact equality;
   transfer pairs net to zero; returns reference original lines. (`inventory-engine`)
8. **Monetary rounding** — property-based carts: line/tax/total invariants hold under the documented
   rounding rule; no float drift; reversal nets to zero. (`financial-integrity`)
9. **Returns** — quantity-bounded, reversing movements, reversing payment entries, original document
   untouched. (`pos-engine`, `inventory-engine`)
10. **Cross-tenant access** — authenticated as tenant A: read/update/delete/aggregate against tenant
    B returns nothing or is rejected, including via child-table joins. (`multi-tenant-security`)
11. **Database migrations** — upgrade from the previous release's DB: rows intact, FKs valid, app
    boots; simulated corruption follows the recovery path. (`drizzle-sqlite-expert`)
12. **Hardware failure** — printer off / out of paper / Bluetooth drop: sale still completes, print
    job is queued and retried. (`native-hardware-integration`)

## Test data rules

- Use synthetic products, codes and customers. **Never** copy production data or real customer PII
  into fixtures or CI artifacts (`turkey-compliance`).
- Barcode fixtures must be valid check-digit codes generated for testing.
- Money fixtures cover: zero, one minor unit, large values, discount/rounding edge cases, mixed tax
  rates.
- Time is injected, never read from the wall clock inside domain code, so clock-skew scenarios are
  testable.

## Flakiness rules

- No arbitrary `sleep`; wait on observable conditions.
- Freeze/inject time and randomness (ids, jitter) — otherwise backoff and idempotency tests flap.
- e2e tests own their DB state; each run starts from a known baseline.
- A flaky money test is a P0 bug in the test or the code — never retried into green.

## Evidence standard

Before a task is called done, provide:

1. The failing test that existed first (TDD) or the reason it could not exist yet.
2. The command(s) run and their output.
3. The mapping of scenario → test id, so gaps are visible.
4. Explicit statement of what is **not** covered.

`verification-before-completion` governs the claim itself; this skill governs the coverage.

## Delegation

`test-driven-development` (RED-GREEN-REFACTOR loop — do not duplicate it) ·
`systematic-debugging` (when a test fails for an unknown reason) ·
`requesting-code-review` (review before merge) ·
domain skills for the rules under test.

## Red flags

- "Tested manually" with no record of steps or output.
- e2e-only coverage of money math.
- Retrying a flaky checkout test.
- Asserting on formatted strings instead of integer amounts.
- Copying real customer data into a fixture.
- Claiming a scenario is covered when only the happy path exists.
