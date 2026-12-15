# TEST_PLAN — Fast Track MVP

**Status:** Fast-track. Implements `09-testing.md` + skill `mobile-quality-assurance`.

## 1. Layering

| Layer | Tool | Proves |
| --- | --- | --- |
| Unit | Jest | money, rounding, quantity, discount order, barcode normalization, receipt formatting |
| Domain/integration | Jest + in-memory SQLite | transactions, ledger, outbox transitions, migrations, valuation |
| Component | RNTL | five states, duplicate-tap guard, i18n strings |
| E2E | Maestro | offline checkout, returns, unknown barcode, sync indicator |
| Security | Jest + SQL probes | cross-tenant denial, RLS per verb |
| Device | manual smoke on hardware | build installs, camera, real checkout |

## 2. Mandatory critical tests (blocker if red)

| # | Test | Pass condition |
| --- | --- | --- |
| T-01 | Duplicate sale prevention | double submit + replay ⇒ exactly 1 sale |
| T-02 | Offline sale durability | network off ⇒ sale committed locally, outbox row present |
| T-03 | Network interruption | drop mid-flush ⇒ no duplicate, resumes on reconnect |
| T-04 | Crash recovery | kill mid-checkout/flush ⇒ restart has no partial sale, no loss |
| T-05 | Monetary rounding | property test: Σ rounded lines + tax == total (ADR 0001) |
| T-06 | Integer overflow | operand beyond envelope ⇒ typed error, never truncation |
| T-07 | Stock reconciliation | balance == Σ movements, exactly, after mixed operations |
| T-08 | Return integrity | return bounded by sold qty; reverses money + stock; original untouched |
| T-09 | Cross-tenant denial | tenant A cannot select/update/delete/aggregate tenant B |
| T-10 | Migration safety | previous schema → migrate ⇒ rows intact, `foreign_key_check` clean |
| T-11 | AI tenant isolation | no other tenant's rows in context; write tools unavailable |

## 3. Scenario catalogue (domain-level)

- Offline checkout end-to-end (scan → cart → pay → sync).
- Duplicate barcode scan within debounce window.
- Unknown barcode → search / quick-create / ignore paths.
- Split payment (cash + card) reconciles to total.
- Credit sale creates receivable; collection closes it.
- Weighed item (0.750 kg) exact at scale 3.
- Discount order: line then order, non-compounding.
- Stock count with concurrent sale does not double-count variance.
- Receiving goods updates avg cost and payable.
- Two devices sell last unit offline → both kept, alert raised.

## 4. Test data rules

Synthetic only. Valid check-digit barcodes generated for fixtures. No real customer PII. Money
fixtures cover 0, 1 kuruş, large values, rounding boundaries, mixed tax rates. Time and ids injected.

## 5. Gates per checkpoint

| Checkpoint | Required green |
| --- | --- |
| FT-01 | typecheck, lint, unit (money/quantity), app boots |
| FT-02 | T-09, T-10, session persistence |
| FT-03 | barcode unit + duplicate scan component |
| FT-04 | T-01, T-02, T-05, T-07, T-08 |
| FT-05 | valuation + payable derivation |
| FT-06 | T-03, T-04, idempotency replay |
| FT-07 | report totals == stored sums |
| FT-08 | T-11, validation rejection, no-write guarantee |
| FT-09 | T-06 + full list green + device smoke |
| FT-10 | APK install + smoke script on hardware |

## 6. Flakiness policy

No `sleep`; wait on conditions. Inject time/randomness. A flaky money or checkout test is a P0 defect,
never retried into green.

## 7. Evidence format

Every checkpoint report records: command, actual output/summary, failures, and what is **not**
covered. Device claims require the device name and Android version. Live-AI claims require a real
successful call.

## 8. Not claimed without execution

Device tests, live AI calls, store readiness, fiscal compliance.
