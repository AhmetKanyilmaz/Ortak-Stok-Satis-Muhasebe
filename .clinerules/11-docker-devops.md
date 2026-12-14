# 11 — Docker & DevOps

## Split of responsibilities
- **Docker hosts the backend**: Postgres, Supabase local stack, storage, mail catcher, CI services.
- **React Native, Metro and Android/iOS emulators run on the host** — never in containers.
- Do not containerise the mobile toolchain; emulator acceleration and device/USB access break.

## Docker Desktop and WSL 2
- Docker Desktop with the WSL 2 backend on Windows; verify with `docker version`, `docker info`,
  `wsl --status` and report actual output.
- Prefer the Linux filesystem for bind mounts; never host Postgres data on a Windows bind mount.

## Supabase CLI container orchestration
- `supabase start|stop|status|db reset|db diff` for the local stack; do not hand-roll Supabase compose.
- Pin the CLI version and the stack image tags.
- `supabase db reset` is local-only; never against a linked remote project.
- Seeds are idempotent and contain no real personal data.

## Reproducible environments
- Lockfiles committed; same pinned images local and in CI.
- New team member path: install → `supabase start` → migrate → run. Documented and tested.

## Version pinning
- No `:latest` in committed files. Bump deliberately with a note and a verified run.
- Record tags in docs and CI config.

## Health checks
- Every long-running service declares one; dependents wait on `service_healthy`.
- No `sleep`-based startup ordering.
- A crash-looping container is a defect to diagnose, not a retry policy.

## Persistent volumes
- Named volumes for state; never anonymous volumes for database data.
- Document what each volume holds and its backup implication.

## Backup procedures
- Local: scripted `pg_dump` + a rehearsed restore; record restore evidence with dates.
- Production: managed provider backups; verify retention and restore drill.

## Development and production separation
- Separate projects/credentials; production secrets never present locally.
- Local `.env` files are dev-only and git-ignored.
- No destructive command may target production by accident (explicit project ref checks).

## GitHub Actions integration
- Service containers with the same pinned images; health-gated waits.
- Ephemeral DB per job; migrate then test; no shared mutable state across jobs.
- Cache dependency directories only.
- Least-privilege `permissions:` in workflows; no secrets in logs.

## Least-privilege container execution
- Non-root where possible; no `--privileged`; no Docker socket mounts; read-only root FS where feasible.
- No secrets in images, Dockerfiles, compose files or build args.

## Never
- Introduce Kubernetes or unnecessary infrastructure.
- Put the mobile app or emulator in a container.
- Run unsandboxed privileged containers for convenience.
