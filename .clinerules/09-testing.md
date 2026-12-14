# 09 — Testing

## Test-driven development
- For logic and bugfixes: write the failing test **first** (`test-driven-development` skill).
- RED → GREEN → REFACTOR. No implementation without a failing test, except trivial glue.
- The mandatory POS scenario catalogue lives in `mobile-quality-assurance`; it is the minimum bar.

## Layering (lowest layer that can prove the rule)
| Layer | Tool | Proves |
| --- | --- | --- |
| Unit | Jest | money math, rounding, normalization, receipt formatting, state machines |
| Integration | Jest + in-memory SQLite / local Postgres | transactions, ledger reconciliation, outbox, migrations |
| Component | React Native Testing Library | states, duplicate-tap guards, i18n |
| E2E | Maestro | real checkout, permissions, offline toggle, hardware-absent paths |

## Required coverage areas
- **Unit**: every money helper, every rounding edge case, barcode normalization, discount ordering.
- **Integration**: sale commit atomicity, outbox transitions, stock reconciliation, migration upgrade.
- **Component**: five UI states, in-flight checkout button, localized strings.
- **E2E**: offline checkout, returns, unknown barcode, sync indicator.
- **Database migration tests**: previous-release DB → migrate → rows intact, `foreign_key_check` clean.
- **Security tests**: cross-tenant read/update/delete/aggregate/join probes; RLS per verb.
- **Offline failure tests**: network drop mid-checkout, mid-sync, app kill, clock skew.
- **Financial calculation tests**: property-based totals, reversal nets to zero, no float drift.
- **Concurrency tests**: two devices selling the last unit; duplicate submission replay.
- **Regression tests**: every fixed bug gets a test that would have caught it.

## Rules
- Tests are deterministic: inject time, ids and randomness; no arbitrary `sleep`.
- A flaky money/checkout test is a P0 bug — never retried into green.
- Test data is synthetic; no real customer PII, no real credentials.
- Fixtures use valid check-digit barcodes generated for testing.

## Never
- **Invent test results**, coverage numbers or command output.
- Mark a feature complete without the relevant verification evidence.
- Assert on formatted strings where an integer amount can be asserted.
- Claim a scenario is covered when only the happy path exists.
