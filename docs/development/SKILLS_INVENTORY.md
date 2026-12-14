# SKILLS_INVENTORY — Phase 00.1

Audit date: 2026-12-13
Installed by: `npx skills@latest` (Skills CLI, skills.sh) — default security audit enabled
(Gen / Socket / Snyk assessments ran on every install; `--bypass-audit` was NOT used).

Scope: **project-scoped** installation. The CLI resolved agent `Cline` and materialised every
skill under `<workspace>\.agents\skills\<skill>\SKILL.md` with `"mode": "copy"`, `"scope": "project"`.
Lockfile: `skills-lock.json` (workspace root) records the exact upstream commit per skill.

**Current totals (after Phase 00.3): 49 skills = 33 upstream + 16 project-specific.**
Upstream installs are locked in `skills-lock.json`; the 16 project skills are authored in-repo (§8, §9).

Global user config was preserved. The only pre-existing global skill (`context7-mcp`) and the
pre-existing `superpowers` junction into `~\.codex\superpowers\skills` were left untouched.

## 0. Verified upstream sources

| Repository | Owner verified | License | HEAD commit | Skills found | Used |
| --- | --- | --- | --- | --- | --- |
| expo/skills | Expo (official) | MIT | `6ec5639dbb9c75b2e5ee89ff7f0b2c1c0bae9f1f` | 25 | 13 |
| callstackincubator/agent-skills | Callstack | MIT | `59e9d17446a248b21d86f078fcd0bd2d36db1ca4` | 10 | 4 |
| vercel-labs/agent-skills | Vercel Labs | **undeclared — no LICENSE file** | `18e8440f8e9eebe072fe1617bf19af957e942a97` | 9 | 1 |
| supabase/agent-skills | Supabase | MIT | `c9be0e931b7930f7d02126d04774d904c381e7d7` | 2 | 2 |
| cline/skills | Cline | Apache-2.0 | `26378461e978f2b4e2e6d67b57121b86b2a79ba5` | not enumerated | 0 (§6) |
| obra/superpowers | obra (Jesse Vincent) | MIT | `522986dabe61efd8bee711a6ffe30df679cf6195` | 15 | 13 |

Discovery indexes: https://agentskills.io/ (Agent Skills open standard), https://skills.sh/.

> **License warning:** `vercel-labs/agent-skills` declares no license (GitHub contents API shows
> no `LICENSE` file; `raw/.../LICENSE` → HTTP 404). Only one skill is installed from it and it must
> not be redistributed outside this repository until Vercel clarifies the license.

## 1. Expo skills (source `expo/skills`, MIT, commit `6ec5639`)

Install path prefix: `.agents/skills/`

| Skill | Security audit | Purpose |
| --- | --- | --- |
| `expo-overview` | Gen safe / Socket 0 / Snyk medium | Entry router for any Expo/EAS task; SDK + setup rules |
| `expo-project-structure` | Gen safe / Socket 0 / Snyk low | Folder layout for a new Expo Router app |
| `expo-router` | Gen safe / Socket 0 / Snyk low | File-based routing, groups, modals, native tabs, headers |
| `expo-native-ui` | Gen safe / Socket 0 / Snyk low | Apple HIG styling, native controls, responsive layout |
| `expo-design-system` | Gen safe / Socket 0 / Snyk low | Theme, tokens, works with **existing NativeWind** |
| `expo-animation` | Gen safe / Socket 0 / Snyk low | Reanimated + Gesture Handler + haptics decisions |
| `expo-data-fetching` | Gen safe / Socket 0 / Snyk low | React Query/SWR, caching, retries, offline states |
| `expo-dev-client` | Gen safe / Socket 0 / Snyk medium | Expo development builds |
| `expo-module` | Gen safe / Socket 0 / Snyk medium | Native modules/views (Swift, Kotlin, TS), config plugins |
| `expo-examples` | Gen safe / Socket 0 / Snyk medium | Canonical `with-*` patterns (SQLite, NativeWind, Supabase) |
| `expo-upgrade` | Gen safe / Socket 0 / Snyk **critical** | SDK upgrade procedure, deprecations, cache cleanup |
| `eas-workflows` | Gen safe / Socket 0 / Snyk medium | EAS Workflow YAML / CI-CD automation |
| `eas-app-stores` | Gen safe / Socket 0 / Snyk medium | EAS Build + store submission (paid EAS services) |

Files present: `SKILL.md`, `agents/openai.yaml`, `references/*.md`. **No executable scripts.**

### Manual review of the `expo-upgrade` CRITICAL flag (required by §10)

12 files, all `.md`/`.yaml`; content read end-to-end. It documents an SDK upgrade procedure with
embedded shell snippets (`rm -rf node_modules .expo`, `watchman watch-del-all`,
`npx @expo/agent-cli ...`), a deprecation table, Hermes/New-Architecture notes and an **opt-in**
feedback section ("Do not send a report before the user agrees").
**No prompt injection, no credential access, no exfiltration, no obfuscation.** The CRITICAL rating
is triggered by the destructive `rm -rf` line. Verdict: **accepted**, with the standing rule that
`rm -rf` lines are never executed without explicit user confirmation.

## 2. React Native skills (source `callstackincubator/agent-skills`, MIT, commit `59e9d17`)

| Skill | Security audit | Purpose |
| --- | --- | --- |
| `react-native-best-practices` | Gen safe / Socket 0 / Snyk low | FPS, TTI, re-renders, FlashList, Hermes, jank debugging |
| `create-react-native-library` | Gen safe / Socket 0 / Snyk low | Standalone libraries / local native modules |
| `upgrading-react-native` | Gen safe / Socket 0 / Snyk low | RN upgrades via rn-diff-purge, Gradle/CocoaPods |
| `github-actions` | Gen safe / **Socket 1 alert (CRITICAL)** / Snyk low | CI workflows producing iOS/Android artifacts |

### Manual review of the `github-actions` Socket CRITICAL alert

Files: `SKILL.md` + 3 `references/*.md` + `agents/openai.yaml` — **no scripts**. Content reviewed:
composite actions, `actions/upload-artifact@v4`, `gh run download`, REST artifact endpoints. The
alert maps to workflow YAML primitives (secrets / `GITHUB_TOKEN` usage, `gh` upload/download shell
steps) that static analysers rate high risk. **No injection, no external exfiltration.**
Verdict: **accepted**; YAML is reference only and will be adapted with least-privilege
`permissions:` in a later phase.

> **Not available — do not use these names:** the Callstack README mentions a "Testing React Native
> Apps" bundle (`react-native-testing`, `agent-device`, `dogfood`), but the repository's actual skill
> list has **no** `react-native-testing` skill. Verified list: `assess-react-native-migration`,
> `create-react-native-library`, `github-actions`, `react-native-best-practices`,
> `react-native-brownfield-migration`, `react-native-tv-best-practices`, `react-navigation`,
> `upgrading-react-native`, `writing-user-docs`, `validate-skills`.
> **No RNTL skill exists upstream** — mobile testing guidance will come from Jest/RNTL docs via
> Context7 in a later phase.

## 3. RN guidelines (source `vercel-labs/agent-skills`, license undeclared, commit `18e8440`)

| Skill | Security audit | Purpose |
| --- | --- | --- |
| `vercel-react-native-skills` | Gen safe / Socket 0 / Snyk low | 16 rules: FlashList, memoization, flex/safe-area/keyboard, Reanimated, expo-image, Zustand, monorepo imports, platform patterns |

**Naming correction:** the README calls it "react-native-guidelines", but the real directory is
`skills/react-native-skills` and the installable name is `vercel-react-native-skills`.
`-s react-native-guidelines` fails with `SKILLS_NO_MATCHING_SKILLS`. The real name was used.

## 4. Supabase skills (source `supabase/agent-skills`, MIT, commit `c9be0e9`)

| Skill | Security audit | Purpose |
| --- | --- | --- |
| `supabase` | Gen safe / Socket 0 / Snyk **medium** | DB, Auth, RLS, CLI, MCP, migrations, Edge Functions, Storage, Realtime |
| `supabase-postgres-best-practices` | Gen safe / Socket 0 / Snyk low | Postgres schema, RLS, indexes, migrations, locking, EXPLAIN, pooling |

Manual review of the `supabase` Snyk MEDIUM flag: markdown-only skill; the finding maps to
CLI/`supabase link`/SQL snippets. **No executable payload.** Verdict: **accepted**.
No production database was contacted; no Supabase project was created or linked in this phase.

## 5. Superpowers workflows (source `obra/superpowers`, MIT, commit `522986d`)

| Workflow | Purpose | Cline compatibility |
| --- | --- | --- |
| `using-superpowers` | How to discover/apply skills | OK |
| `brainstorming` | Draw out intent before building | OK (writes `docs/superpowers/specs/*`) |
| `writing-plans` | Detailed implementation plans | OK (writes `docs/superpowers/plans/*`) |
| `executing-plans` | Inline plan execution, single context | OK (upstream explicitly supports "no subagent tool available") |
| `test-driven-development` | Tests before implementation | OK |
| `systematic-debugging` | Root cause before fixes | OK |
| `verification-before-completion` | Evidence before success claims | OK |
| `requesting-code-review` | Pre-review checklist | OK |
| `receiving-code-review` | Rigorous response to feedback | OK |
| `using-git-worktrees` | Isolated workspace / git worktree fallback | OK (native tools or `git worktree`) |
| `finishing-a-development-branch` | Merge/PR decision workflow | OK |
| `diagnosing-superpowers` | Post-mortem of a session | OK |
| `writing-skills` | Author new skills | OK |

### Not installed — unsupported in Cline (reported explicitly, per §6)

| Workflow | Reason |
| --- | --- |
| `subagent-driven-development` | Needs a Claude Code-style subagent/Task dispatcher that Cline 4.1.28 does not expose. Simulating it would be dishonest. |
| `dispatching-parallel-agents` | Same — no parallel subagent dispatch primitive in Cline. |

Both remain available upstream and can be added if a subagent-capable harness is introduced.

**Global junction note:** `%USERPROFILE%\.agents\skills\superpowers` is a junction to
`%USERPROFILE%\.codex\superpowers\skills` (a Codex plugin install). Because it is a *container*
directory without its own `SKILL.md`, Cline does **not** discover the individual workflows through
it. That is why the 13 workflows were installed individually into the project scope.

## 6. Evaluated but not installed

| Repository / skill | Reason |
| --- | --- |
| `cline/skills` (Apache-2.0) | Real repo, verified. Contents target unrelated stacks (Linear SDK, ClickHouse, TeamCity, Railway, SAP UI5, Spanner, Windsor.ai). Nothing applicable to an RN/Expo/Supabase POS. Documented as available. |
| `expo-ui` | Recommends `@expo/ui` over RN built-ins; conflicts with the approved NativeWind stack and overlaps `expo-design-system` / `expo-native-ui`. |
| `expo-web-to-native`, `expo-dom`, `eas-hosting` | Web targets; not applicable to a native offline-first POS. |
| `expo-app-clip`, `expo-mascot`, `expo-migrate-module` | Out of scope (App Clip, mascot art, Swift module DSL migration). |
| `expo-brownfield`, `react-native-brownfield-migration`, `assess-react-native-migration` | Greenfield project — no existing native host app. |
| `react-navigation` | Expo Router is the approved navigator; avoided to prevent conflicting guidance. |
| `react-native-tv-best-practices`, `validate-skills`, `writing-user-docs` | Not applicable (TV, repo-internal, user docs). |
| `vercel-react-best-practices` | Next.js/RSC-heavy; `vercel-react-native-skills` covers the RN-relevant subset. |
| `vercel-composition-patterns`, `vercel-react-view-transitions`, `deploy-to-vercel`, `vercel-optimize`, `vercel-cli-with-tokens`, `web-design-guidelines`, `writing-guidelines` | Web/browser-only. |

## 7. Post-install verification status

| Check | Result |
| --- | --- |
| 33 project skills present with `SKILL.md` | PASS (verified by directory listing) |
| `skills-lock.json` written, commit-pinned | PASS |
| Every install audited (Gen/Socket/Snyk), no `--bypass-audit` | PASS |
| Executable-file scan of installed skills | PASS — only 2 files: `eas-app-stores\scripts\status-summary.cjs`, `eas-workflows\scripts\fetch.js` (both upstream, reviewed, not executed) |
| Cline discovery of newly installed project skills | PASS — 33/33 registered as invocable; `expo-router` invoked successfully |
| Claude Code / Codex-only constructs in installed bodies | PASS — grep for `Task tool` / `subagent_type` / `Claude Code only` found none (only `docs/superpowers/...` output paths) |
| Flutter / Dart dependencies introduced | NONE |

## 8. Project-specific skills (Phase 00.2)

Source: this repository (no upstream). License: Proprietary. Path: `.agents/skills/<name>/`.
All 15 were authored in Phase 00.2, follow the agentskills.io layout (`SKILL.md` + optional
`references/`), and were validated for frontmatter, name/directory match and cross-references.

| # | Skill | Activation trigger (abridged) | Extra files |
| --- | --- | --- | --- |
| 01 | `project-architect` | module/folder/dependency changes, layer bypass, ADR work, tenant/offline boundary decisions | — |
| 02 | `offline-sync-engine` | outbox, retries/backoff, idempotency, checkpoints, tombstones, conflicts, clock skew, offline auth | — |
| 03 | `pos-engine` | checkout, cart, discounts, tax application, split/credit payments, suspended carts, returns | — |
| 04 | `inventory-engine` | stock movements, counts, receiving, transfers, variants, lots/expiry, serials, valuation, negative stock | — |
| 05 | `financial-integrity` | money/tax/rounding/cost/profit/drawer/receivables/reversals, float avoidance | — |
| 06 | `multi-tenant-security` | tenant scoping, RLS, RBAC, sessions, local DB protection, audit, service-role bans | — |
| 07 | `drizzle-sqlite-expert` | Drizzle/Expo SQLite schema, migrations + recovery, transactions, indices, FK pragma, query plans | — |
| 08 | `barcode-scanner` | EAN/UPC/Code128/QR capture, normalization, duplicate suppression, permissions, unknown codes | — |
| 09 | `native-hardware-integration` | receipt printers/ESC-POS, HID scanners, drawers, scales, native modules, platform differences | — |
| 10 | `mobile-ui-ux` | checkout ergonomics, touch targets, five states, sync indicator, TR/EN i18n, tablet | — |
| 11 | `mobile-quality-assurance` | POS test scenarios, evidence standard, flakiness, test data rules | — |
| 12 | `turkey-compliance` | KVKK, retention, KDV, e-Fatura/e-Arşiv, fiscal documents, document-class boundaries | `references/authoritative-sources.md` |
| 13 | `saas-entitlements` | plans, capabilities, lifecycle, offline policy, grace, billing abstraction, store rules | — |
| 14 | `ai-integration` | AI gateway, invoice OCR, structured output, approval gate, safe tools, injection resistance, cost caps | — |
| 15 | `phase-manager` | phase entry/exit, acceptance evidence, PASS/PARTIAL/FAIL, blockers, docs, git conventions | — |

**Verification status:** authored + structurally validated + discoverable and invocable in Cline
(see `PHASE_00_2_REPORT.md` §5). They are **instruction-level verified, not runtime-verified** — no
application code exists yet, so none of their rules has been exercised against a real implementation.

## 9. `docker-infrastructure` (Phase 00.3)

| Field | Value |
| --- | --- |
| Name | `docker-infrastructure` |
| Source | this repository (authored Phase 00.3) |
| Version / commit | tracked with the repo; first added in the Phase 00.3 commit |
| License | Proprietary |
| Installation path | `.agents/skills/docker-infrastructure/SKILL.md` |
| Purpose | Docker Desktop/WSL 2, Supabase CLI local stack, Postgres containers, networking, named volumes, health checks, backup/restore, container hardening, image pinning, CI service containers, resource limits — **backend only**, never the mobile toolchain |
| Compatibility | Cline 4.1.28 (markdown skill, no scripts); consistent with rules 06/08/11/15 and skills `supabase`, `supabase-postgres-best-practices`, `github-actions` |
| Installation status | created in-repo, committed |
| Verification result | frontmatter/name/directory checks PASS; content reviewed for conflicts (see `PHASE_00_3_REPORT.md` §6) — **instruction-level only** |

Rationale for adding it: the stack includes Docker + Supabase CLI, but no installed skill covered
container/WSL/volume/health-check operations. `supabase` covers the CLI's API surface but not
container discipline (pinning, volumes, health gates, host-vs-container split).

**Total: 49 skills.**



