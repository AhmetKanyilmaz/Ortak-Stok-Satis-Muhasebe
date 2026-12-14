# 12 — Git Workflow

## Conventional Commits
`type(scope): imperative summary` — types: `feat`, `fix`, `chore`, `docs`, `test`, `refactor`,
`perf`, `build`, `ci`. Scope names the area (`skills`, `governance`, `sync`, `pos`, `db`).
Body explains *why* when it is not obvious; footer references ADRs/phase reports.

## Small atomic commits
- One logical change per commit; docs for the change ship with it.
- Do not mix formatting-only churn with behaviour changes.
- A commit must leave the tree in a coherent state (no "WIP, tests broken" on a shared branch).

## Worktrees where appropriate
- Use `git worktree` for parallel work that needs isolation (`using-git-worktrees`).
- One worktree per feature branch; clean up after merge.

## Clean working tree requirements
- Start and end each phase with a clean tree (or explicitly list and justify uncommitted work).
- Inspect `git status` and `git diff` before committing — no unintended files.
- Build artifacts, `.env*`, keys and local DBs never enter the index.

## Secret scanning
- Run a secret scan before every commit (`sk-`, `ghp_`, JWT, private key blocks, password literals).
- A hit is a stop-the-line event: remove, rotate if exposed, then continue.

## Review before commit
- Self-review the full diff; run the relevant checks.
- For non-trivial work, use `requesting-code-review` before merging.

## Prohibited
- **No remote push without explicit owner approval.**
- **No force-push** or history rewrite on shared branches.
- No tagging, releasing or publishing without approval.
- No committing secrets "temporarily".
- No `git add -A` blind staging of an unfamiliar tree.

## Safe branch management
- Default branch `master`; feature work on short-lived branches.
- Rebase local branches only; never rewrite published history.
- Keep the default branch releasable at all times.
