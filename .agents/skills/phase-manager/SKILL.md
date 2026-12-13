---
name: phase-manager
description: Use when opening, executing, closing or reporting a project phase; when deciding whether work is "done" or whether the next phase may start; when a blocker, scope change or regression appears; or when writing a PASS/PARTIAL/FAIL report, updating phase documentation, or choosing a commit message. Triggers on "phase", "faz", "acceptance criteria", "kabul kriteri", "blocker", "rapor", "hazır mı", "devam edelim mi".
license: Proprietary
---

# Phase Manager

**Core principle:** a phase is a contract with evidence. It ends with a written report that names
what was verified, what was not, and what the owner must decide. **No phase advances without
explicit owner approval.**

## Phase lifecycle

1. **Open** — restate objective, in-scope, out-of-scope, acceptance criteria, and the stop condition.
2. **Baseline** — confirm the starting state (commit SHA, clean tree, installed tool versions).
3. **Execute** — task by task; each task has its own verification.
4. **Verify** — collect evidence; distinguish "installed" from "verified", "described" from "tested".
5. **Report** — write `docs/development/PHASE_XX_Y_REPORT.md` with the mandatory sections below.
6. **Gate** — stop and wait for owner approval. Do not start the next phase on your own initiative.

## Entry criteria (a phase may not start unless true)

- Previous phase reported and **approved**, with its commit recorded.
- Working tree clean, or uncommitted work explicitly listed and justified.
- Requisite tooling present; if absent, it is a blocker to declare *before* starting, not after.
- Scope of the new phase written down (objective, non-goals, deliverables).

## Acceptance criteria discipline

- Criteria are binary observations, not intentions ("Context7 returns docs for X" not "MCP set up").
- Each criterion maps to a verification command or a concrete artefact.
- Anything not executed is marked **NOT VERIFIED** — never "assumed", never "should work".
- Partial fulfilment does not round up. If a mandatory criterion is unproven → `PARTIAL`.

## Status semantics

| Status | Meaning |
| --- | --- |
| `PASS` | Every mandatory criterion verified with evidence in this phase |
| `PARTIAL` | Work complete but ≥1 mandatory criterion unverified, or deferred with owner knowledge |
| `FAIL` | Objective not met, or evidence contradicts the claim |

Never report `PASS` with an open blocker. Never report `FAIL` without stating what would be needed
to pass.

## Mandatory report sections

Objective · baseline (commit/tool versions) · what was created/changed (file list) · verification
results table (criterion → method → result) · security checks · warnings · blockers (with owner and
next action) · open decisions · git commit SHA · overall status · explicit "what is NOT done".

## Blocker management

- A blocker is recorded with: description, evidence, impact, workaround, owner, next action.
- A blocker that the agent cannot resolve is escalated, not worked around silently.
- Environmental blockers (auth, subscription, network) are labelled as such and must not be
  disguised as "phase complete".

## Documentation duties

- Update the existing inventory/report files rather than creating parallel ones.
- Invalidation rule: if a claim changes, update every document that repeats it (report, inventory,
  matrix) in the same commit.
- Documentation contains no secrets and no unverified legal/technical claims.

## Regression verification

- Re-run the previous phase's verification commands that touch what you changed.
- If a new skill or config could affect discovery/behaviour, prove it still works (e.g. re-invoke an
  affected skill, re-parse the MCP config).
- Record the commands and their output in the report.

## Git conventions

- Commit message: `type(scope): imperative summary` (`chore`, `docs`, `feat`, `fix`, `test`, `refactor`).
- One logical change per commit; docs for a change ship with the change.
- Secret scan before committing; never commit `.env*`, keys, tokens or customer data.
- Never `push`, tag, publish or open a PR without explicit approval.
- Never rewrite published history or force-push without explicit approval.

## Interaction with other skills

| Need | Skill |
| --- | --- |
| Plan the work inside a phase | `writing-plans` → `executing-plans` |
| Prove completion honestly | `verification-before-completion` |
| Branch/worktree isolation | `using-git-worktrees`, `finishing-a-development-branch` |
| Review before closing | `requesting-code-review` |
| Architecture decisions arising mid-phase | `project-architect` (ADR) |

This skill owns *process and reporting*; it must not duplicate their content.

## Red flags

- "Phase done, moving on" with no report.
- Marking `PASS` because the remaining item "will obviously work".
- Starting the next phase while the previous one awaits approval.
- Creating a second report file instead of updating the canonical one.
- Committing a secret "temporarily".
- Pushing to a remote because it "seemed cleaner".
