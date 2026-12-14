# ADR 0006 — Architecture boundary enforcement: ESLint + dependency-cruiser

| Field | Value |
| --- | --- |
| **ADR ID** | 0006 |
| **Status** | `proposed` |
| **Date proposed** | 2026-12-13 |
| **Date decided** | `pending` |
| **Deciders** | project owner (pending) |
| **Related** | `.clinerules/02-architecture.md`, skill `project-architect` |
| **Phase** | 00.3 |

## Context

The architecture defines forbidden dependencies (`ui` must not import `infrastructure`, `domain` must
not import React/Drizzle/Supabase, no cross-feature deep imports, no feature imports in `shared/`).
Documented rules decay immediately unless a machine enforces them: an agent under time pressure will
"just import the repository" and the boundary is gone. We need enforcement that fails CI, is
understandable, and does not become a maintenance burden.

## Decision

We will enforce boundaries with **ESLint `no-restricted-imports` rules for the coarse edges** plus
**dependency-cruiser for the full rule graph**, both wired into CI and the local `lint` script.

Scope: `apps/mobile/src` feature folders, `shared/`, and `packages/*`.
Not covered: runtime enforcement (this is a build-time gate), and third-party package internals.

- ESLint handles the cheap, fast checks an author sees inline in the editor.
- dependency-cruiser holds the authoritative rule set (`ui→infra`, `domain→framework`, feature
  cross-imports, `shared→feature`, circular dependencies).
- Rules are additive: start with the highest-value edges, then expand.
- A violation is a build failure, never a warning-only rule.

**`proposed`** — toolchain overhead is real; must be evaluated once the monorepo exists (Phase 01).

## Alternatives

| Alternative | Assessment |
| --- | --- |
| ESLint only | Fast, but ESLint is file-local and cannot reason about the dependency graph or cycles well. |
| dependency-cruiser only | Correct and complete, but slower feedback for the common case in the editor. |
| TypeScript project references as the boundary | Strong and structural, but coarse (package-level, not feature-level) and doesn't express "no cross-feature imports". |
| Custom script checking imports | Reinventing a worse dependency-cruiser. |
| Documentation + code review only | Already proven insufficient. |

## Trade-offs

- **Gains:** boundaries become a build error instead of a review comment; agents get immediate
  feedback; architecture drift becomes visible in CI; cycle detection catches a class of bugs early.
- **Costs:** two config surfaces; false positives need tuning; adds a dependency and a CI step; slows
  lint marginally.
- **Reversibility:** easy — remove the tool, keep the rules in docs; but the discipline loss is real.
- **Risks:** (a) over-strict rules blocking legitimate `app` composition-root imports — the rule set
  must exempt `app/`; (b) config rot if rules are not reviewed when the structure changes;
  (c) agents disabling rules inline instead of fixing the violation (must be prohibited).

## Security implications

Indirect but meaningful: preventing `ui → infrastructure` imports also prevents accidental exposure of
server adapters/keys into UI bundles.

## Operational implications

- `pnpm lint` runs both; CI fails on violation.
- Rule set documented in `docs/architecture/` with the rationale per edge.
- New folders must declare their layer (path convention) or the rules cannot classify them.
- Onboarding cost: one page explaining how to read a violation.

## Verification strategy

1. A deliberate `ui → infrastructure` import fails lint with a clear message (fixture test).
2. A deliberate `domain → react` import fails.
3. A cross-feature deep import fails; the public-entry import passes.
4. A circular dependency between features is reported.
5. `app/` composition root imports still pass (no false positive).
6. CI runs the check and blocks merge on violation (workflow assertion).

## Approval status

- Proposed by: agent, 2026-12-13.
- Reviewed by: **NOT REVIEWED**.
- `accepted` requires a spike on the real monorepo once Phase 01 scaffolding exists.

## Open questions

- Do we adopt TypeScript project references as well, or is lint-level enforcement enough for v1?
- Exact rule list to enable at day one vs later phases.
- How to classify new top-level folders automatically.
