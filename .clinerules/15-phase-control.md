# 15 — Phase Control

## Roadmap and current position

**MODE: FAST TRACK** — owner-authorized 2026-12-15 (§"Fast-track authorization" below).

| Phase | Scope | Status |
| --- | --- | --- |
| 00.1 | Environment setup | **PASS** (owner-approved) |
| 00.2 | Project skills | **PASS** (owner-approved) |
| 00.3 | Governance & engineering standards | **PASS** (owner-approved) |
| 00.4–00.8 | PRD / Architecture / Database / UI-UX / Roadmap | **MERGED** into `docs/` planning checkpoint (owner-approved) |
| FT-01…FT-10 | Application implementation | in progress |

## Fast-track authorization (narrow, explicit)

The owner authorized continuous implementation through checkpoints **without** approval after each
routine checkpoint. This changes **only** the cadence, never the safeguards:

- Work proceeds checkpoint→checkpoint; each ends with evidence + local commit.
- **Still requires explicit approval before:** destructive operation · major architectural deviation ·
  paid service · production deployment · anything needing missing credentials · resolving an
  unresolved critical security/financial issue · any hard blocker.
- Still forbidden: remote push, secrets in the client, fabricated results, weakening safety rules.

## Entry criteria (per checkpoint)

- Previous checkpoint reported with evidence and committed.
- Working tree clean (or uncommitted work listed and justified).
- Required tooling present; missing tooling declared as a blocker *before* starting.

## Acceptance criteria discipline
- Criteria are binary observations with a verification command or artefact.
- Anything not executed is **NOT VERIFIED** — never assumed.
- A mandatory criterion without evidence ⇒ `PARTIAL`. No rounding up.

## PASS / PARTIAL / FAIL
| Status | Meaning |
| --- | --- |
| PASS | every mandatory criterion verified with evidence in this checkpoint |
| PARTIAL | work complete but ≥1 mandatory criterion unverified or deferred with owner knowledge |
| FAIL | objective not met, or evidence contradicts the claim |

Never report PASS with an open blocker. Never report FAIL without stating what would be needed.

## Blocker reporting
- Record: description, evidence, impact, workaround, owner, next action.
- Escalate what cannot be resolved; do not silently work around it.
- Environmental blockers (auth, subscription, network) are labelled as such.

## Verification evidence
- Command run + actual output, or an artefact path.
- Manual checks state the steps performed.
- Screenshots/dumps are dated and tied to the commit.

## Regression checks
- Re-run prior-checkpoint checks touching what changed.
- Re-invoke an affected skill / re-parse config when governance or skills change.
- Record both the command and the result.

## Git checkpoints
- One commit per completed work unit with a conventional message.
- Checkpoint log records the commit SHA.
- No push to remote without approval.

## Explicit project owner approval
- **Never automatically advance to the next *phase* (00.x / 01).**
- Within the fast-track implementation checkpoints (FT-xx), continue automatically per the
  authorization above.
- Ending a governance/planning phase means: report written, status stated, work committed, then **stop**.
- Approval is explicit; silence is not approval.

## Anti-patterns
- "Done, moving on" with no evidence.
- PASS because the rest "will obviously work".
- Starting a new *phase* (00.x/01) while awaiting approval.
- Using fast-track authorization as an excuse to skip tests, security checks or destructive-op approval.
- Parallel phase reports for the same phase.

