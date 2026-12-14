# 15 — Phase Control

## Roadmap and current position
| Phase | Scope | Status |
| --- | --- | --- |
| 00.1 | Environment setup | **PASS** (owner-approved) |
| 00.2 | Project skills | **PASS** (owner-approved) |
| 00.3 | Governance & engineering standards | this phase |
| 00.4 | Product requirements | not started |
| 00.5 | System architecture | not started |
| 00.6 | Database design | not started |
| 00.7 | UI/UX & design system | not started |
| 00.8 | Implementation roadmap | not started |
| 01 | Application foundation | not started |

## Entry criteria (all must be true before starting)
- Previous phase reported **and approved**, commit recorded.
- Working tree clean (or uncommitted work explicitly listed and justified).
- Required tooling present; missing tooling is declared as a blocker *before* starting.
- Objective, non-goals and acceptance criteria written down.

## Acceptance criteria discipline
- Criteria are binary observations with a verification command or artefact.
- Anything not executed is **NOT VERIFIED** — never assumed.
- A mandatory criterion without evidence ⇒ `PARTIAL`. No rounding up.

## PASS / PARTIAL / FAIL
| Status | Meaning |
| --- | --- |
| PASS | every mandatory criterion verified with evidence in this phase |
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
- Re-run prior-phase checks touching what changed.
- Re-invoke an affected skill / re-parse config when governance or skills change.
- Record both the command and the result.

## Git checkpoints
- One commit per completed work unit with a conventional message.
- Phase report records the commit SHA.
- No push to remote without approval.

## Explicit project owner approval
- **Never automatically advance to the next phase.**
- Ending a phase means: report written, status stated, work committed, then **stop**.
- Approval is explicit; silence is not approval.

## Anti-patterns
- "Done, moving on" with no report.
- PASS because the rest "will obviously work".
- Starting the next phase while awaiting approval.
- Parallel phase reports for the same phase.
