# SKILL_ROUTING_MATRIX

Task → skill routing for this repository. **Load the primary skill plus at most two supporting
skills.** Never load all 49.

Related: `SKILLS_INVENTORY.md` (what each skill is) · `SKILL_RESPONSIBILITY_MATRIX.md` (who owns what,
conflict resolutions) · `AGENTS.md` §6 · `.clinerules/14-ai-agent-workflow.md`.

## 0. Universal baseline (always in force, never "loaded" separately)

`AGENTS.md` + `.clinerules/` are persistent. Workflow skills are used *when the task shape requires
them*, not per-task by default:

| Task shape | Workflow |
| --- | --- |
| Unclear intent / new feature | `brainstorming` → `writing-plans` |
| Multi-step implementation | `writing-plans` → `executing-plans` |
| Any logic or bugfix | `test-driven-development` |
| Unexpected failure | `systematic-debugging` |
| Before merging | `requesting-code-review` → `verification-before-completion` |
| Parallel/isolated work | `using-git-worktrees` → `finishing-a-development-branch` |
| Opening/closing a phase | `phase-manager` |

## 1. Scenario matrix

| # | Scenario | Primary skill | Supporting (≤2) | MCP | Verification | Rules |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Product catalog development | `project-architect` | `drizzle-sqlite-expert`, `mobile-ui-ux` | Context7: Drizzle, Expo SQLite | Schema assertion; catalog query index check; UI five states | 02, 03, 05 |
| 2 | Barcode scanning | `barcode-scanner` | `pos-engine`, `drizzle-sqlite-expert` | Context7: Expo Camera | Check-digit fixtures; duplicate-scan test; lookup `EXPLAIN QUERY PLAN` | 04, 09 |
| 3 | POS checkout | `pos-engine` | `financial-integrity`, `inventory-engine` | Context7: RN/Expo | Totals round-trip; one-sale-per-tap; offline checkout e2e | 04, 07, 09 |
| 4 | Inventory movements | `inventory-engine` | `drizzle-sqlite-expert`, `financial-integrity` | Context7: Drizzle | Ledger↔balance equality; transfer net zero; count variance | 05, 07 |
| 5 | Financial calculations | `financial-integrity` | `pos-engine` | — | Property tests; no-float gate; reversal nets to zero | 07 |
| 6 | Offline synchronization | `offline-sync-engine` | `drizzle-sqlite-expert`, `multi-tenant-security` | Context7: Supabase | Idempotency replay; crash resume; dead-letter alert | 06, 08 |
| 7 | Supabase RLS | `multi-tenant-security` | `supabase`, `supabase-postgres-best-practices` | Context7: Supabase | Cross-tenant probes ×5 verbs; `WITH CHECK` check | 08, 05 |
| 8 | Database migrations | `drizzle-sqlite-expert` | `mobile-quality-assurance`, `supabase` | Context7: Drizzle | Upgrade from previous DB; `foreign_key_check`; recovery path | 05, 09 |
| 9 | Mobile UI development | `mobile-ui-ux` | `expo-native-ui`, `expo-design-system` | Context7: Expo Router | Five states; 200% font; TR/EN audit; tap-count | 04, 10 |
| 10 | Docker infrastructure | `docker-infrastructure` | `supabase`, `github-actions` | Context7: Supabase CLI | `supabase status` healthy; data survives restart; no `:latest` | 11 |
| 11 | Security auditing | `multi-tenant-security` | `requesting-code-review`, `ai-integration` (if AI) | — | RLS lint; bundle secret scan; fail-closed offline | 08 |
| 12 | Performance optimization | `react-native-best-practices` (upstream) | `financial-integrity`, `mobile-ui-ux` | Context7: RN, TanStack Query | Before/after measurement; no money-impacting shortcuts | 03, 04 |
| 13 | Testing | `mobile-quality-assurance` | `test-driven-development`, `verification-before-completion` | — | Command + real output; scenario→test mapping | 09 |
| 14 | Release preparation | `phase-manager` | `eas-app-stores`, `github-actions` | Context7: Expo EAS | Version bump evidence; store metadata; no push without approval | 11, 12, 15 |

## 2. Additional task → skill quick map

| Task | Primary | Supporting |
| --- | --- | --- |
| Receipt printing / hardware | `native-hardware-integration` | `pos-engine`, `docker-infrastructure` (no) |
| Turkish fiscal/KVKK question | `turkey-compliance` | `financial-integrity`, `multi-tenant-security` |
| Plans / entitlement gating | `saas-entitlements` | `multi-tenant-security` |
| Invoice OCR / AI assistant | `ai-integration` | `turkey-compliance`, `financial-integrity` |
| New module / boundary question | `project-architect` | `project-architect` (ADR) |
| Local env setup / WSL / containers | `docker-infrastructure` | `supabase` |
| Expo SDK upgrade | `expo-upgrade` (upstream) | `upgrading-react-native`, `drizzle-sqlite-expert` |
| Writing docs / ADR | `phase-manager` | `writing-skills` (only for skills) |

## 3. Anti-routing (do not activate)

| Situation | Do not load |
| --- | --- |
| Trivial typo/format change | Any domain skill; just apply the rules |
| Pure web/Next.js question | Irrelevant — this project is RN; answer from `expo-*` skills or decline |
| Flutter/Dart request | None — refuse per `AGENTS.md` §19 |
| "Load everything to be safe" | Forbidden; use this matrix |
| Subagent orchestration | `subagent-driven-development`, `dispatching-parallel-agents` are **not installed** |

## 4. MCP usage per scenario

| MCP | When | Endpoint |
| --- | --- | --- |
| Context7 | Any library/API question before coding | `https://mcp.context7.com/mcp` (verified) |
| Expo MCP | **Deferred** — needs interactive Expo login | `https://mcp.expo.dev/mcp` (not enabled) |
| Supabase MCP | **Not enabled** — no project exists yet | — |
| GitHub MCP | **Not enabled** — no remote yet | — |

If a needed MCP is unavailable: state it, fall back to official docs, label the change
"docs-verified, not MCP-verified".
