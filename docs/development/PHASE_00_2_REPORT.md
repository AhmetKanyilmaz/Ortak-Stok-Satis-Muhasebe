# PHASE_00_2_REPORT

**Phase:** 00.2 — Project-Specific Agent Skills
**Date:** 2026-12-13
**Status: PASS** — all 15 skills authored, structurally validated, cross-referenced, discovered and
invoked by Cline. No application code, schema or business feature was created.
**Runtime verification:** none claimed — no application exists yet (see §6).

## 1. Baseline

| Item | Value |
| --- | --- |
| Previous phase | 00.1 — PASS, owner-approved |
| Starting commit | `1300cfd` (clean working tree) |
| Cline | 4.1.28 (`saoudrizwan.claude-dev-4.1.28`) |
| Model provider | DeepSeek via `openai-compatible` |
| MCP | Context7 connected and verified (`https://mcp.context7.com/mcp`, timeout 180 s) |
| Skills before | 33 upstream (Expo 13, Callstack 4, Vercel 1, Supabase 2, Superpowers 13) |
| Skill root | `.agents/skills/` (project scope) |
| Expo MCP | deferred by owner decision — not installed |

## 2. Counts

| Metric | Value |
| --- | --- |
| Existing upstream skills | 33 |
| New project-specific skills | **15** |
| Total skills | **48** |
| Extra reference files added | 1 (`turkey-compliance/references/authoritative-sources.md`) |
| Application code / schema / business features | **0** |

## 3. Created skills

| # | Skill | Owns (one line) |
| --- | --- | --- |
| 01 | `project-architect` | dependency direction, feature-first layers, offline/tenant invariants, ADR process |
| 02 | `offline-sync-engine` | outbox, idempotency, backoff, checkpoints, tombstones, conflicts, clock skew |
| 03 | `pos-engine` | checkout pipeline, discounts order, split/credit payments, suspended carts, returns, immutability |
| 04 | `inventory-engine` | movement ledger as truth, counts, receiving, transfers, lots/serials, valuation, negative policy |
| 05 | `financial-integrity` | integer minor units, rounding policy, tax arithmetic, cost snapshots, drawer, receivables, reversals |
| 06 | `multi-tenant-security` | tenant scoping, RLS per verb, RBAC, sessions, local DB, audit, service-role ban |
| 07 | `drizzle-sqlite-expert` | schema rules, FK pragma, transactions, migrations + recovery, query plans |
| 08 | `barcode-scanner` | symbologies, canonicalization, check digits, duplicate suppression, unknown codes, HID parity |
| 09 | `native-hardware-integration` | ESC/POS reality, transports, platform differences, recovery, tested-device evidence |
| 10 | `mobile-ui-ux` | checkout ergonomics, five states, sync indicator, TR/EN i18n, theming usage, tablet |
| 11 | `mobile-quality-assurance` | 12 mandatory POS scenarios, layering, flakiness, test-data rules, evidence standard |
| 12 | `turkey-compliance` | verification workflow for KVKK/e-Belge/KDV, document-class separation, source discipline |
| 13 | `saas-entitlements` | capability-based plans, lifecycle states, offline policy, grace, billing port, store rules |
| 14 | `ai-integration` | AI gateway, OCR pipeline, approval gate, read-only tools, injection resistance, cost caps |
| 15 | `phase-manager` | phase gates, acceptance evidence, PASS/PARTIAL/FAIL, blockers, docs, git conventions |

Authoring process: `writing-skills` workflow was consulted and applied where Cline permits
(description form, flat namespace, progressive loading, "no narrative" rule, red-flag sections).
Its subagent pressure-testing step is **not executable in Cline** (no subagent dispatch) — see §7.

## 4. Duplicate responsibility analysis

Full matrix: `SKILL_RESPONSIBILITY_MATRIX.md`. Summary of the decisions:

- Ownership test applied: *if the answer is identical for any React Native app, it is not a project
  skill.* Each of the 15 answers a POS-specific question.
- Seven explicit boundaries were drawn against the most collision-prone upstream skills
  (`expo-design-system`, `expo-native-ui`, `expo-data-fetching`, `expo-router`, `expo-module`,
  `supabase`, `supabase-postgres-best-practices`, `test-driven-development`,
  `verification-before-completion`, `systematic-debugging`, `writing-plans`, `brainstorming`,
  `react-native-best-practices`, `expo-upgrade`, `upgrading-react-native`).
- Eight pre-declared conflict resolutions remove contradictions between skills (perf vs
  immutability, fetch retry vs outbox retry, fail-closed vs never-block-a-sale, retention vs
  erasure, and others) — recorded in matrix §3.
- No new skill re-teaches brainstorming, planning, TDD, debugging, review, worktrees or
  completion verification; each delegates by name.
- Dependency graph is acyclic (matrix §5); `turkey-compliance` is never an arithmetic authority and
  `phase-manager` owns no domain rule.

## 5. Validation results

| Check | Method | Result |
| --- | --- | --- |
| YAML frontmatter present on all skills | script over 48 `SKILL.md` (`^---` fence, `name`, `description`) | PASS — 48/48 |
| `name` matches directory | string compare per skill | PASS — 48/48 |
| `name` charset / length | regex `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤64 | PASS |
| `description` present and ≤1024 chars | length check | PASS |
| Directory structure (agentskills layout) | `SKILL.md` + optional `references/` | PASS |
| Internal/delegation references resolve | extracted every `` `x-y` `` token from the 15 new bodies and matched against real skill directories | PASS — one non-skill token (`drizzle-kit` CLI) correctly identified as a tool, not a skill |
| Duplicate responsibilities | matrix review, 15 ownership rows + 15 boundary pairs | PASS — no overlap |
| Conflicting instructions | 8 pre-declared conflicts resolved | PASS |
| Security-sensitive content | manual read of all 15 bodies + grep for secrets | PASS — no keys, no credentials, no destructive commands |
| Cline discovery | `skills` invocation of a new skill | PASS — `phase-manager` returned its full body |
| Representative skill invocation | see §6 | PASS at instruction level; **not runtime-verified** |

## 6. Representative scenario validation (instruction-level)

These were validated by mapping each scenario to the rule(s) that must fire and to the skill that
owns them. **No runtime evidence exists** because no application code has been written — this is
explicitly not a claim that any feature works.

| # | Scenario | Firing skill | Rule that decides the outcome |
| --- | --- | --- | --- |
| 1 | Offline sale with network interruption | `offline-sync-engine` | I1 (local commit is durability), I2 (outbox only egress), I4 (never drop); `pos-engine` step 7 order; `mobile-ui-ux` "offline is normal, not an error" |
| 2 | Concurrent sale of the last unit | `inventory-engine` | negative-stock policy (sales may go negative offline; ledger must reconcile) + "never upload a balance, upload movements" |
| 3 | Duplicate sale submission | `offline-sync-engine` | I3 idempotency key + unique constraint; UI debounce is L1, key is L2 ("the second layer is the real one") |
| 4 | Cross-tenant database access | `multi-tenant-security` | T1–T3 tenant keys, RLS per verb + `WITH CHECK`, composite FK with `tenant_id`, verification probe #1 |
| 5 | Financial rounding discrepancy | `financial-integrity` | F1 integer minor units, single rounding rule, "divergence must be booked as a named adjustment", verification #1 (property test) |
| 6 | Unknown product barcode | `barcode-scanner` | unknown-code policy (search → quick-create if role permits → ignore), never silently create placeholders, normalization must be shared with HID path |

Result: each scenario has exactly one primary owner, a supporting set, and a concrete rule that
determines the correct behaviour — so the skill set is instructionally consistent and non-ambiguous.

## 7. Cline discovery evidence

- 48 skills are registered and invocable in this session (`skills` tool lists them).
- `phase-manager` (new) was invoked and returned its complete `SKILL.md` body — proving new
  project skills are discovered, not just present on disk.
- Phase 00.1 evidence remains valid: `expo-router` (upstream) invoked successfully.

**Limitation (honest):** the `writing-skills` RED-phase method (run pressure scenarios with
subagents, watch the agent fail without the skill) cannot be executed here — Cline 4.1.28 exposes no
subagent/Task dispatcher (the same reason `subagent-driven-development` was not installed in Phase
00.1). Skills were therefore authored against the pressure patterns documented in
`writing-skills`, but not empirically pressure-tested with independent agent runs. This must be
revisited when real implementation work exists.

## 8. Security checks

| Check | Result |
| --- | --- |
| Secrets/keys/tokens in the 15 new skills or docs | NONE (grep for `sk-`, `ghp_`, `api_key=`, JWT patterns → 0) |
| Credentials hardcoded in examples | NONE — no runnable code samples with credentials were added |
| Service-role/advisory content | `multi-tenant-security` explicitly forbids shipping service-role keys to clients |
| Destructive commands in skill bodies | NONE (`rm -rf`, `DROP`, `git reset --hard` absent) |
| Legal claims | `turkey-compliance` asserts **no** thresholds/rates/deadlines; it mandates verification and marks areas unverified |
| Unverified technical claims | Version-sensitive APIs are routed to Context7 (`drizzle-sqlite-expert` §Version-sensitivity) |
| Attribution/licenses | New skills are in-repo and Proprietary; upstream files untouched |
| Fake implementation files / placeholder business logic | NONE created |
| Application dependencies installed | NONE |

## 9. Created and updated files

Created (16):

```text
.agents/skills/project-architect/SKILL.md
.agents/skills/offline-sync-engine/SKILL.md
.agents/skills/pos-engine/SKILL.md
.agents/skills/inventory-engine/SKILL.md
.agents/skills/financial-integrity/SKILL.md
.agents/skills/multi-tenant-security/SKILL.md
.agents/skills/drizzle-sqlite-expert/SKILL.md
.agents/skills/barcode-scanner/SKILL.md
.agents/skills/native-hardware-integration/SKILL.md
.agents/skills/mobile-ui-ux/SKILL.md
.agents/skills/mobile-quality-assurance/SKILL.md
.agents/skills/turkey-compliance/SKILL.md
.agents/skills/turkey-compliance/references/authoritative-sources.md
.agents/skills/saas-entitlements/SKILL.md
.agents/skills/ai-integration/SKILL.md
.agents/skills/phase-manager/SKILL.md
```

Created (documentation, 2): `docs/development/SKILL_RESPONSIBILITY_MATRIX.md`,
`docs/development/PHASE_00_2_REPORT.md`.
Updated (1): `docs/development/SKILLS_INVENTORY.md` (new §8, totals, fixed verification table).

Nothing else was modified: no upstream skill file was edited, `skills-lock.json` was not touched,
and `cline_mcp_settings.json` was not changed in this phase.

## 10. Warnings

1. **`skills-lock.json` does not track the 15 project skills** (they have no git source). Do not run
   `npx skills update --prune` blindly; verify it does not remove untracked project skills. If it
   ever does, restore from git.
2. **No empirical pressure-testing** was possible (no subagent dispatch in Cline) — the rules are
   authored from documented pressure patterns, not proven against a failing baseline agent.
3. **Context cost:** 48 skill descriptions are always in scope. If prompt pressure appears, prune
   upstream skills rather than project ones.
4. **`turkey-compliance` is a workflow, not legal advice.** KVKK portal could not be fetched from
   this environment; every legal claim still requires a human-verified source (§`authoritative-sources.md`).
5. **Verbatim rule duplication risk:** the same invariant may be restated (e.g. "no floats" in both
   `financial-integrity` and `drizzle-sqlite-expert`). That is intentional reinforcement at the
   boundary, but if one changes, both must change (matrix §3 governs).
6. Several provisional decisions are marked in-skill (rounding level, quantity scale, migration
   runtime, sync transport, plan tiers). They are **not** ratified and need ADRs.

## 11. Blockers

None. Deferred by owner decision or environment: Expo MCP (OAuth), `adb`/`ANDROID_HOME` PATH,
Supabase/GitHub MCP (no project/repo yet). None of these blocks Phase 00.3/01 planning.

## 12. Open architectural decisions (require owner input before Phase 01 code)

1. Rounding level (line vs document) and quantity scale.
2. Sync transport: Supabase tables/RPC vs dedicated sync endpoint; cursor strategy.
3. Migration runtime (`useMigrations` vs boot-time `migrate()`).
4. Valuation method (moving average vs FIFO) and negative-stock defaults per tenant.
5. Plan tiers and limits (product decision).
6. Whether boundary enforcement is ESLint-only or adds dependency-cruiser.
7. AI provider/processor approval for any personal data flow.

## 13. Overall status

**PASS** — 15/15 skills created and validated, duplicates and conflicts analysed and documented, all
mandatory validation checks green, Cline discovery proven by invocation, security clean, no
application code or schema introduced.

Not claimed: runtime verification of any rule (no implementation exists), empirical pressure-testing
of the skills, or legal validation of Turkish compliance specifics.

## 14. Git

| Item | Value |
| --- | --- |
| Baseline commit | `1300cfd` |
| Phase 00.2 commit | **`7ee5fc3`** — `chore(skills): add project-specific mobile POS agent skills` |
| Files in that commit | 19 changed, 1907 insertions (16 skill files + 3 documentation files) |
| Secret scan before commit | 16 skill files + 6 docs scanned → **0 hits** |
| Remote push | **NOT performed** (requires explicit owner approval) |



