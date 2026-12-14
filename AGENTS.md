# AGENTS.md

Central engineering instruction file for AI agents working in this repository.
**Read this first, then load only the skills and rules relevant to the task.**

- Rules (detailed): `.clinerules/01..15-*.md`
- Skills (workflows/domain rules): `.agents/skills/<name>/SKILL.md`
- Routing (task → skill): `docs/development/SKILL_ROUTING_MATRIX.md`
- Done criteria: `docs/development/DEFINITION_OF_DONE.md`
- Decisions: `docs/architecture/ADR_INDEX.md`

---

## 1. Project overview

An offline-first **mobile POS + inventory + business management SaaS** for small businesses.
Primary market: **Turkey**. International expansion must remain possible.
Platforms: **Android** and **iOS** now; a web admin panel may come later (not planned yet).

The product name is **not finalized** — do not invent or hardcode a permanent brand name anywhere.

## 2. Product objectives

1. Complete a sale reliably with **no network**, and never lose it.
2. Keep stock and money numbers **reconcilable and auditable**.
3. Be fast enough for a busy counter (scan → pay → receipt, minimal taps).
4. Isolate every tenant's data at the database and server, not the UI.
5. Stay honest about money: integers, explicit rounding, no floating-point drift.

## 3. Approved technology baseline

React Native · Expo Development Builds · TypeScript (strict) · Expo Router · Zustand ·
TanStack Query · NativeWind · Expo SQLite · Drizzle ORM · Supabase (Auth/Postgres) ·
PostgreSQL · Expo Camera · React Hook Form · Zod · Reanimated · Expo SecureStore ·
Expo Notifications · Sentry · Jest · React Native Testing Library · Maestro · pnpm ·
Turborepo · Docker · Supabase CLI · GitHub Actions · EAS Build.

- **Flutter and Dart are excluded.** Do not add them, do not suggest migrating to them.
- Any additional major technology requires an **ADR + explicit owner approval**.
- Verify version compatibility before implementation; do not assume API shapes from memory —
  use Context7 (§6).

## 4. Architecture principles

Feature-first Clean Architecture · modular monolith · offline-first · multi-tenant ·
dependency inversion · repository pattern · separation of UI / domain / infrastructure.

- Dependency direction is one-way: `ui → domain`, `infrastructure → domain`.
- Domain layer imports no React, Expo, Drizzle, Supabase or `fetch`.
- No cross-feature deep imports; use the feature's public entry.
- Every tenant-owned row carries `tenant_id`; every query filters by it.
- Unresolved architecture decisions stay **proposals** until ratified (see ADR index).

Details: `.clinerules/02-architecture.md`.

## 5. Repository conventions

```text
apps/mobile/          Expo app (app/ routes, features/, shared/)
packages/             shared contracts, config, design tokens
docs/                 architecture/, development/, compliance/
.agents/skills/       agent skills (49)     .clinerules/   engineering rules (15)
supabase/             local stack config + migrations (created in a later phase)
```

- Route files are thin: they delegate to feature screens, never compute money or stock.
- File names: kebab-case for files, PascalCase for components, camelCase for functions.
- No business logic in components; no SQL in `ui/`.

## 6. Skill activation strategy

- Load the **owner skill + at most two dependencies**; never all 49.
- Start from `docs/development/SKILL_ROUTING_MATRIX.md` for the task type.
- Domain rules beat generic advice. On conflict, the matrix §"conflict resolutions" decides.
- Generic workflows are owned by Superpowers skills — do not re-implement them:
  `brainstorming`, `writing-plans`, `executing-plans`, `test-driven-development`,
  `systematic-debugging`, `requesting-code-review`, `receiving-code-review`,
  `verification-before-completion`, `using-git-worktrees`, `finishing-a-development-branch`.
- Unsupported-in-Cline workflows (`subagent-driven-development`, `dispatching-parallel-agents`)
  are **not installed**; never simulate a subagent you do not have.

## 7. Context7 usage policy

- Use Context7 (`resolve-library-id` → `query-docs`) for any library/framework API question
  **before** writing code, especially: Expo, React Native, Expo Router, Expo SQLite, Drizzle,
  Zustand, TanStack Query, Supabase, Jest, RNTL.
- Expo SQLite has no dedicated library entry: query `/websites/expo_dev_versions` with `expo-sqlite`.
- Confirm the installed version in `package.json` before trusting a snippet.
- If MCP is unavailable, say so and fall back to official docs — never fabricate API output.

## 8. Superpowers workflow

`brainstorming` (intent) → `writing-plans` (plan) → `executing-plans` (inline execution) →
`test-driven-development` (RED-GREEN-REFACTOR) → `systematic-debugging` (when stuck) →
`requesting-code-review` → `verification-before-completion` → `finishing-a-development-branch`.

- Use the lightest path that fits; a one-line fix does not need the full ceremony.
- Never claim completion without the evidence `verification-before-completion` demands.

## 9. Coding standards

- TypeScript strict; no `any`, no non-null `!`, no unjustified `as`.
- Validate external data (API, storage, user input) with **Zod** at the boundary.
- Explicit domain types; money as integer minor units; quantities as fixed-point integers.
- Errors: typed domain errors; never swallow; never `catch {}` silently.
- Small focused functions; prefer clarity over clever abstraction; no premature patterns.

Details: `.clinerules/03-typescript-standards.md`, `.clinerules/04-react-native-standards.md`.

## 10. Testing requirements

- TDD for logic: failing test first (`test-driven-development`).
- Jest (unit), RNTL (components), in-memory SQLite (integration/migrations), Maestro (e2e).
- Mandatory POS scenarios are listed in `mobile-quality-assurance`; they are not optional.
- **Never invent test results.** Report the command and its actual output.
- A feature without the relevant verification evidence is not done.

Details: `.clinerules/09-testing.md`.

## 11. Security requirements

- Multi-tenant isolation in **RLS + server authorization**, never UI-only.
- **Never** ship a Supabase service-role key or any admin/signing secret to a client.
- **Never** commit API keys, tokens, passwords, `.env*` files or real customer data.
- Tokens in SecureStore; no secrets in logs, analytics or crash reports.
- Least privilege everywhere; deny by default.

Details: `.clinerules/08-security.md`, skill `multi-tenant-security`.

## 12. Financial integrity requirements

- Money = **integer minor units** + ISO currency code. **No floating-point arithmetic.**
- One documented rounding policy; no inline `Math.round`/`toFixed` in domain logic.
- Completed sales/payments/movements are **immutable**; corrections are reversing records.
- Cost snapshots are captured at the event and never rewritten.
- Recording a payment is **not** processing a payment. No card data storage, no acquirer integration.
- Stock balances must reconcile against movements.

Details: `.clinerules/07-financial-integrity.md`, skill `financial-integrity`.

## 13. Offline-first requirements

- Local commit is durability; sync is a background consequence.
- All server-bound writes go through the **transactional outbox** with an **idempotency key**.
- **Never silently discard a completed sale.** No last-write-wins for financial/inventory facts.
- Never block a checkout on the network.
- Crash, clock skew and multi-device concurrency are first-class cases.

Details: `.clinerules/06-offline-sync.md`, skill `offline-sync-engine`.

## 14. Docker development policy

- Docker hosts the **backend only**: Postgres, Supabase local stack, CI services.
- React Native, Metro and Android/iOS emulators run on the **host**, never in containers.
- Pin every image tag; named volumes; health checks; no `:latest`; no secrets in compose/Dockerfile.
- No Kubernetes.

Details: `.clinerules/11-docker-devops.md`, skill `docker-infrastructure`.

## 15. Documentation requirements

- Documentation ships **with** the change, in the same commit.
- Architectural change → ADR before implementation (`docs/architecture/adr/NNNN-*.md`).
- Every phase ends with a report in `docs/development/PHASE_XX_Y_REPORT.md`.
- Skill inventory and routing matrix stay accurate; stale docs are defects.
- No secrets, no invented legal claims, no unverified technical assertions.

Details: `.clinerules/13-documentation.md`.

## 16. Git workflow

- Conventional Commits: `type(scope): imperative summary`.
- Small atomic commits; clean working tree before starting a phase.
- Secret scan before every commit.
- **Never push to a remote without explicit owner approval.**
- No force-push, no history rewrite, no tag/publish without approval.

Details: `.clinerules/12-git-workflow.md`.

## 17. Phase approval gates

- Phases: 00.1 Environment ✅ → 00.2 Skills ✅ → 00.3 Governance → 00.4 PRD → 00.5 Architecture →
  00.6 Database → 00.7 UI/UX → 00.8 Roadmap → 01 Application Foundation.
- A phase ends with a report (PASS / PARTIAL / FAIL) and **stops**.
- **Never advance to the next phase without explicit owner approval.**
- A mandatory criterion without evidence ⇒ `PARTIAL`, never `PASS`.

Details: `.clinerules/15-phase-control.md`, skill `phase-manager`.

## 18. Definition of Done

See `docs/development/DEFINITION_OF_DONE.md`. Summary: requirements met · architecture compliant ·
tests passing · types and lint clean · security checked · DB integrity verified · offline behaviour
verified · money verified · docs updated · review done · no critical blockers · evidence recorded.

## 19. Prohibited practices

1. Flutter/Dart, or any unapproved major technology.
2. Floating-point money or quantities.
3. Editing/deleting completed financial records instead of reversing them.
4. Dropping outbox rows or sales to "make it work".
5. Service-role keys, secrets or real customer data in the repo or the client bundle.
6. UI-only tenant filtering; `USING (true)` RLS policies.
7. Destructive migration or `db reset` against a non-local database.
8. Network call inside a DB transaction; network-blocking checkout.
9. Marking a phase PASS or a task done without evidence.
10. Pushing, tagging, publishing or creating paid/cloud resources without approval.
11. Bulk-loading all skills for every task; simulating tools/subagents that do not exist.
12. Inventing library APIs, MCP responses, test results or legal requirements.

