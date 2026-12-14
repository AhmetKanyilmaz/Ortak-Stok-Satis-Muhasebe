# ADR NNNN — <Short imperative title>

> Copy this file to `docs/architecture/adr/NNNN-kebab-title.md`, fill every section, add the row to
> `ADR_INDEX.md`, and commit. Do not delete sections; write "N/A — <reason>" if genuinely inapplicable.

| Field | Value |
| --- | --- |
| **ADR ID** | NNNN |
| **Title** | <Short imperative title> |
| **Status** | `proposed` \| `accepted` \| `rejected` \| `superseded by NNNN` |
| **Date proposed** | YYYY-MM-DD |
| **Date decided** | YYYY-MM-DD or `pending` |
| **Deciders** | project owner (required for `accepted`) |
| **Related ADRs** | e.g. `0003`, `0009` |
| **Related rules/skills** | e.g. `.clinerules/07-financial-integrity.md`, `financial-integrity` |
| **Phase** | e.g. 00.3 |

## Context

What situation forces a decision? State the constraints, the forces at play, and what happens if
nothing is decided. Facts only — no advocacy yet.

## Decision

The decision, stated in one or two sentences, in the active voice ("We will …").
Then the specifics: scope, boundaries, and what this explicitly does **not** cover.

## Alternatives considered

| Alternative | Why rejected (or why it may return later) |
| --- | --- |
| A | … |
| B | … |

## Trade-offs

- **Gains:** …
- **Costs:** …
- **Reversibility:** easy / costly / one-way — and what makes it so.
- **Risks:** … (with the mitigation for each)

## Security implications

Tenant isolation, authorization surface, secret handling, data exposure, attack surface added or
removed. State "no change" explicitly if so.

## Operational implications

Migrations, deployment, monitoring, backup/restore, performance envelope, support burden,
local dev/CI impact, cost implications.

## Verification strategy

Concrete, runnable checks that prove the decision is implemented correctly and stays correct.
Test type (unit/integration/e2e/security), the command, and the expected observation.

## Approval status

- Proposed by: <agent/human, date>
- Reviewed by: <owner, date> — or `NOT REVIEWED`
- **Owner approval required before `accepted`.** An agent may not self-approve an ADR.

## Notes / open questions

Anything unresolved. Unresolved questions must not be silently resolved in code.
