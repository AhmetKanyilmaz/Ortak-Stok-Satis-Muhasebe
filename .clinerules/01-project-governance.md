# 01 — Project Governance

## Ownership
- The **project owner** holds final authority over scope, technology, and phase approval.
- The agent proposes; the owner decides. No decision is ratified by silence.
- No invented approvals: if the owner has not said it, it is not approved.

## Approved scope (current)
- Offline-first mobile POS + inventory + business management SaaS.
- Android and iOS; future web admin panel is out of scope for now.
- Primary market Turkey; international expansion must remain architecturally possible.
- The product name is **not finalized** — no permanent brand name in code or docs.

## Technology decisions
- Baseline is fixed in `AGENTS.md` §3. Flutter/Dart excluded.
- Adding a major technology requires an ADR + owner approval before any code.
- Versions are verified (Context7 / official docs) before implementation, never assumed.

## Change approval process
1. Restate the change and its blast radius.
2. Classify: trivial · standard · architectural · irreversible.
3. Trivial/standard → proceed with tests. Architectural → ADR first. Irreversible → owner approval.
4. Record the decision (ADR or commit message); no oral-only decisions.

## Architecture Decision Records
- Live in `docs/architecture/adr/NNNN-kebab-title.md`; index in `docs/architecture/ADR_INDEX.md`.
- Template: `docs/architecture/ADR_TEMPLATE.md`.
- Accepted ADRs are immutable; supersede with a new ADR.
- Status must be explicit: `proposed` | `accepted` | `superseded by NNNN` | `rejected`.

## Phase boundaries
- Roadmap: 00.1 Environment → 00.2 Skills → 00.3 Governance → 00.4 PRD → 00.5 Architecture →
  00.6 Database → 00.7 UI/UX → 00.8 Roadmap → 01 Foundation.
- Each phase: objective, non-goals, acceptance criteria, report, **stop**.
- Never begin the next phase without explicit owner approval (`15-phase-control.md`).

## Documentation obligations
- Docs ship in the same commit as the change.
- Phase report is mandatory and must distinguish verified from unverified.
- Skill inventory, routing matrix and ADR index stay current — staleness is a defect.
