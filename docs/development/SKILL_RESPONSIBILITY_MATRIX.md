# SKILL_RESPONSIBILITY_MATRIX — Phase 00.2

Purpose: prove that each of the 15 project-specific skills owns a **distinct** responsibility and
that every upstream skill keeps its own territory. Ownership test used throughout:
*if the answer would be identical for a Flutter shop, a CRUD app or any React Native app, it is not
a project skill.*

Total: **48 skills** (33 upstream + 15 project-specific) in `.agents/skills/`.

## 1. Ownership by question

| Question the agent must answer | Owner | Not owned by |
| --- | --- | --- |
| May this module import that one? | `project-architect` | `expo-project-structure` (layout only) |
| Where does a new file live? | `expo-project-structure` | `project-architect` (boundaries, not paths) |
| How is the local query/transaction written? | `drizzle-sqlite-expert` | `supabase-postgres-best-practices` (server) |
| Is the total / tax / rounding right? | `financial-integrity` | `pos-engine` (pipeline only) |
| In what order are discounts and payments applied? | `pos-engine` | `financial-integrity` (arithmetic) |
| Is the stock ledger consistent? | `inventory-engine` | `pos-engine` (sale facts only) |
| Will this record reach the server exactly once? | `offline-sync-engine` | `expo-data-fetching` (fetch ergonomics) |
| Can tenant A see tenant B? | `multi-tenant-security` | `supabase` (API idioms) |
| Does this barcode map to a product? | `barcode-scanner` | `pos-engine` (cart consequences) |
| Will it print on this printer? | `native-hardware-integration` | `expo-module` (how to build a module) |
| Can a tired cashier complete this fast? | `mobile-ui-ux` | `expo-native-ui`, `expo-design-system` (visual system) |
| What must be tested / what counts as evidence? | `mobile-quality-assurance` | `test-driven-development` (the TDD loop) |
| Is this legally required/valid in Turkey? | `turkey-compliance` | nothing else may assert legal facts |
| Is this feature paid / allowed offline? | `saas-entitlements` | `multi-tenant-security` (authorization) |
| May AI change a record? | `ai-integration` | `financial-integrity` / `inventory-engine` (record rules) |
| May this phase be called done? | `phase-manager` | `verification-before-completion` (claim ritual) |

## 2. Overlap-prone pairs and their boundary

| Existing skill | New skill | Boundary that prevents duplication |
| --- | --- | --- |
| `expo-design-system` | `mobile-ui-ux` | DS owns *how* tokens/components are built; UI/UX owns *POS usage rules* (tap counts, five states, sync indicator, TR casing) and defers token architecture to DS. |
| `expo-native-ui` | `mobile-ui-ux` | Native-UI = platform look/controls; UI/UX = checkout ergonomics and information design. |
| `expo-data-fetching` | `offline-sync-engine` | Data-fetching = generic client cache/fetch ergonomics. Sync = outbox, idempotency, tombstones, clock skew, financial conflict policy; it states that no feature calls the network directly for writes, which overrides generic fetch advice. |
| `test-driven-development` | `mobile-quality-assurance` | TDD = RED-GREEN-REFACTOR discipline. QA = POS scenario catalogue + evidence standard, and delegates the loop to TDD. |
| `verification-before-completion` | `phase-manager` | Verification = how to claim a task is done. Phase-manager = phase gates, report format, status semantics, commit/push rules. |
| `systematic-debugging` | `offline-sync-engine`, `drizzle-sqlite-expert` | Debugging = investigation method; domain skills supply domain-specific hypotheses and invariants. |
| `writing-plans` / `executing-plans` | `phase-manager` | Planning skills produce plans; phase-manager governs phase boundaries and acceptance evidence. |
| `supabase` | `multi-tenant-security` | Supabase = "how the API works"; security = "what must be true" (policy per verb, `WITH CHECK`, fail-closed offline, never ship service-role). |
| `supabase-postgres-best-practices` | `multi-tenant-security` | Postgres skill = server performance/correctness; security skill = isolation model + verification probes. |
| `react-native-best-practices` | `financial-integrity` | Perf skill says "memoize"; financial skill says "never float", regardless of performance. |
| `expo-router` | `mobile-ui-ux` | Router owns navigation mechanics; UI/UX owns flow and tap-count requirements. |
| `expo-module`, `expo-dev-client` | `native-hardware-integration` | Expo skills = build/distribute native code; hardware skill = device classes, ESC/POS reality, recovery, tested-device evidence. |
| `create-react-native-library` | `native-hardware-integration` | Library scaffolding vs device integration semantics. |
| `expo-upgrade`, `upgrading-react-native` | `drizzle-sqlite-expert` | SDK upgrades vs local DB migrations: different artefacts, different rollback stories. |
| `brainstorming` | all new skills | Brainstorming explores intent; new skills constrain implementation once intent is set. |

## 3. Conflict resolutions (pre-declared, so no two skills can disagree silently)

| Potential conflict | Resolution |
| --- | --- |
| Perf advice (memoize, in-memory cache) vs immutability of financial facts | Immutability wins; caching is allowed only for read models. |
| Data-fetching retry vs outbox retry | Writes go through the outbox only; React Query retry applies to reads. |
| "Fail closed offline" vs "never block a sale" | Core selling is local and always allowed; only server-dependent authorization fails closed. |
| "Always show a loading state" vs "offline is normal" | Offline/sync has its own state, never a blocking loader on checkout. |
| Expo "install a compatible package" vs the approved stack | Stack changes require an ADR + owner approval (`project-architect`). |
| Inventory "allow negative offline" vs "block invalid transfers" | Negative stock from sales is allowed; transfers require available stock or an explicit setting. |
| AI summarization vs financial accuracy | Numbers come from SQL; the model explains, never computes. |
| Compliance retention vs KVKK erasure | Per-category retention policy decides; ADR + owner decision, never a blanket rule. |

## 4. Ownership of the six validation scenarios

| Scenario | Primary skill | Supporting |
| --- | --- | --- |
| 1. Offline sale with network interruption | `offline-sync-engine` | `pos-engine`, `mobile-quality-assurance` |
| 2. Concurrent sale of the last unit | `inventory-engine` | `offline-sync-engine`, `pos-engine` |
| 3. Duplicate sale submission | `offline-sync-engine` (idempotency key) | `pos-engine` (UI guard), `mobile-ui-ux` (in-flight state) |
| 4. Cross-tenant database access | `multi-tenant-security` | `supabase`, `drizzle-sqlite-expert` |
| 5. Financial rounding discrepancy | `financial-integrity` | `pos-engine`, `mobile-quality-assurance` |
| 6. Unknown product barcode | `barcode-scanner` | `pos-engine`, `mobile-ui-ux` |

## 5. Dependency shape (acyclic)

```text
phase-manager        -> reports on all, owns no domain rule
project-architect    -> delegates to domain skills
offline-sync-engine  -> drizzle-sqlite-expert, financial-integrity, multi-tenant-security
pos-engine           -> financial-integrity, inventory-engine, barcode-scanner, native-hardware-integration
inventory-engine     -> financial-integrity, drizzle-sqlite-expert
ai-integration       -> financial-integrity, inventory-engine, multi-tenant-security, turkey-compliance
saas-entitlements    -> multi-tenant-security, offline-sync-engine
turkey-compliance    -> financial-integrity (arithmetic only; never the reverse)
```

No skill depends on `phase-manager` for a domain rule, and `turkey-compliance` is never cited as an
arithmetic authority.

## 6. Load-order guidance (context efficiency)

Typical checkout task: `pos-engine` → `financial-integrity` → (`inventory-engine` if stock changes) →
`drizzle-sqlite-expert` → `mobile-quality-assurance` before claiming done.
Typical sync task: `offline-sync-engine` → `drizzle-sqlite-expert` → `multi-tenant-security`.
Typical UI task: `mobile-ui-ux` → `expo-native-ui` / `expo-design-system` (not the reverse).
Never load all 15: load the owner skill plus at most two dependencies.

