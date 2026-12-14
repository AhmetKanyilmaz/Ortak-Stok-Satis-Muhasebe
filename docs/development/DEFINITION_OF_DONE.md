# DEFINITION_OF_DONE

A future implementation task is complete **only** when every applicable item below is satisfied and
evidenced. Mark non-applicable items explicitly as `N/A — <reason>`; never leave them blank, never
skip silently.

Companion files: `AGENTS.md` §18 · `.clinerules/09-testing.md` · `.clinerules/15-phase-control.md` ·
skill `verification-before-completion`.

## 1. Requirements
- [ ] The requirement is implemented as specified (link the requirement/ticket).
- [ ] Acceptance criteria are written and each one is demonstrably satisfied.
- [ ] Edge cases identified in the plan are handled or explicitly deferred **in writing**.

## 2. Architecture compliance
- [ ] Layers respected (`ui → domain`, `infrastructure → domain`; no framework imports in domain).
- [ ] No cross-feature deep imports; public entries used.
- [ ] Tenant id present on new tenant-owned data and applied in every query.
- [ ] ADR written if the change touched a decided/proposed architectural area.

## 3. Automated tests
- [ ] Failing test existed first for logic (TDD), or reason recorded why not.
- [ ] Unit tests cover the new logic, including boundary values.
- [ ] Integration tests cover transactions/persistence changes.
- [ ] Component tests cover new UI states.
- [ ] E2E (Maestro) updated for user-facing flows where applicable.
- [ ] No test weakened, skipped or deleted to make the build pass.

## 4. Type checking
- [ ] `tsc --noEmit` (or the project's typecheck script) passes with **zero** errors.
- [ ] No new `any`, `@ts-ignore`, or unjustified `as` introduced.

## 5. Lint
- [ ] Lint passes with zero errors (warnings reviewed).
- [ ] No rule disabled inline without a written justification.
- [ ] Boundary rules (ESLint + dependency-cruiser, ADR 0006) pass once enabled.

## 6. Security checks
- [ ] No secret, key or token added to code, config, docs or fixtures.
- [ ] No service-role/admin key reachable from the client bundle.
- [ ] New queries/RPCs are tenant-scoped; cross-tenant probe added or updated.
- [ ] New external input validated (Zod) at the boundary.
- [ ] No PII in logs, analytics, Sentry payloads or test fixtures.

## 7. Database integrity
- [ ] Schema change is a migration; no ad-hoc DDL.
- [ ] Constraints present in SQL (FK, unique, not-null, check) — not only in TypeScript.
- [ ] Transaction boundaries correct; no partial writes possible.
- [ ] Migration tested from the previous schema; `foreign_key_check`/`integrity_check` clean.
- [ ] No destructive change without an ADR + approval.

## 8. Offline behaviour
- [ ] Works with no network for the affected flow.
- [ ] Server-bound writes go through the outbox with an idempotency key.
- [ ] No completed sale can be lost or duplicated (crash/retry/replay tested).
- [ ] No last-write-wins applied to financial/inventory facts.

## 9. Financial calculations
- [ ] Money uses integer minor units; no float arithmetic anywhere in the path.
- [ ] Rounding goes through the single shared helper (ADR 0001).
- [ ] Totals reconcile: `Σ payments == grand_total` (or documented credit balance).
- [ ] Completed records immutable; corrections are reversals.
- [ ] Stock balances reconcile against movements.

## 10. Documentation
- [ ] Docs updated **in the same commit** (rules, skills, ADR index, API/DB notes as applicable).
- [ ] Phase report / changelog entry updated where applicable.
- [ ] No invented legal or technical claims; unverified items marked **NOT VERIFIED**.

## 11. Code review
- [ ] Full diff self-reviewed (`git diff`) before committing.
- [ ] Non-trivial change reviewed via `requesting-code-review` (or reviewer explicitly waived).
- [ ] Review comments addressed or explicitly disagreed with (with reasoning).

## 12. Blockers
- [ ] No unresolved critical blocker remains.
- [ ] Known limitations documented; workarounds recorded with their risk.

## 13. Git
- [ ] Conventional commit message; one logical change.
- [ ] Secret scan run; no unintended files staged.
- [ ] Working tree in a coherent state; no push without approval.

## 14. Acceptance evidence
- [ ] Commands run and their **actual output** are recorded.
- [ ] Each acceptance criterion maps to a verification artefact.
- [ ] Anything not verified is labelled **NOT VERIFIED** — never "should work".

## Evidence block (paste into the PR/report)

```text
Requirement: <id/link>
Verified:
  - typecheck : <command> → <result>
  - lint      : <command> → <result>
  - unit      : <command> → <n> passed
  - integration: <command> → <result>
  - e2e       : <command> → <result>
Security: <what was checked> → <result>
Not verified: <list or "none">
N/A: <item — reason>
```

## Anti-patterns

- "Tests pass" without the command and output.
- Coverage claimed from memory or estimated.
- A skipped test described as passing.
- A checklist ticked for a phase where the feature does not exist yet.
