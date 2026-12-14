---
name: docker-infrastructure
description: Use when running or changing local backend infrastructure with Docker — Docker Desktop/WSL 2 setup, Supabase CLI local stack, PostgreSQL containers, container networking, volumes and data persistence, health checks, backup/restore, container hardening, image version pinning, GitHub Actions service containers, or resource limits. Triggers on "docker", "supabase start", "postgres container", "volume", "wsl", "healthcheck", "container build failed", "port already in use".
license: Proprietary
---

# Docker Infrastructure

**Core principle:** containers are for the **backend** (Postgres, Supabase local stack, CI services).
The React Native app, Metro bundler and Android emulators run on the host, not in Docker. Every
version is pinned, every volume is named, every service has a health check.

## Scope boundary

| Runs in Docker | Runs on host |
| --- | --- |
| Postgres, Supabase local stack (`supabase start`), mail catcher, storage, migration test DBs, CI service containers | React Native dev server, Expo/Metro, Android emulator, iOS simulator, EAS builds |

Do not containerise the mobile toolchain: emulator acceleration, USB/device access and Metro's LAN
discovery do not survive containerisation. Do not introduce Kubernetes — a local Supabase CLI /
compose stack is the ceiling for this project.

## Windows baseline (this machine)

- Docker Desktop backed by **WSL 2**; verify with `docker version`, `docker info` (server section)
  and `wsl --status`.
- Prefer the Linux filesystem (`\\wsl$\...`) for bind mounts; never put Postgres data on a Windows
  bind mount.
- No Docker version numbers are asserted in this skill; report measured `docker version` output.

## Supabase local development

- Use the **Supabase CLI** (`supabase start|stop|status|db reset|db diff`), not a hand-written compose
  for Supabase services; pin the CLI version and the stack image tags it uses.
- Local ports/secrets come from `supabase/config.toml` and the CLI output — development-only, never
  committed or reused in production.
- `supabase db reset` is destructive by definition: local stack only, never a linked remote project.
- Seed scripts are idempotent and contain **no personal data** (`turkey-compliance`).

## Containers, networking, volumes

- Named volumes for state that must survive `up -d`; never anonymous volumes for database data.
- Explicit container names and an explicit per-project network so two stacks do not collide.
- Publish only required ports, bound to `127.0.0.1` where possible.
- One concern per service; no "everything in one image".

## Health checks and startup ordering

- Every long-running service declares a health check (`pg_isready` for Postgres, HTTP probe for APIs).
- Dependents wait on `condition: service_healthy`, never a `sleep` hack.
- Health interval/timeout/retries are explicit, not accidental defaults.
- A container restarting in a loop is a defect to diagnose (`systematic-debugging`), not a policy.

## Version pinning and reproducibility

- Pin image tags to a specific version; never `latest` in committed files.
- Record exact tags in documentation and CI; bump deliberately with a note.
- Commit lockfiles so a rebuild reproduces the same dependency graph.
- Local dev and CI must use the **same pinned versions**; divergence is a bug.

## Backup and recovery

- Define a local backup command (`pg_dump`, consistent snapshot) and a restore drill.
- A backup never restored is not a backup: record restore evidence with dates.
- Never commit dumps containing real customer data; synthetic seeds only.
- Production backups belong to the managed provider; this skill covers local/CI only.

## Container security

- Run as non-root where the image allows; never `--privileged`.
- No secrets in images, Dockerfiles, compose files or build args — inject at runtime.
- Read-only root filesystem where feasible; mount only what is needed.
- Never mount the Docker socket into a container.
- Add image scanning (e.g. Trivy-style) to CI once real images are built.

## Resource management

- Set memory/CPU limits where flakiness appears (especially CI).
- Document the expected footprint so Metro + emulator + stack do not starve a laptop.
- Watch disk growth from volumes/logs; define a prune procedure that never deletes data volumes blindly.

## CI integration

- Use service containers with the same pinned images as local dev.
- Health-gated waits; no `sleep 30` before tests.
- Ephemeral database per job: migrate from scratch, then test; no shared mutable state.
- Cache dependency directories only, never databases.

## Verification

1. `docker version` + `docker info` prove the daemon is reachable (WSL 2 backend).
2. `supabase start` → `supabase status`: all services healthy; expected port reachable.
3. `down` then `up -d`: data survived (named volume).
4. `supabase db reset` gives a clean, seeded local DB.
5. Backup → restore drill reproduces the same row counts.
6. `docker compose config` shows pinned tags only (`:latest` grep returns nothing).
7. Health checks exist for every long-running service.
8. No secret in Dockerfiles/compose (grep + secret scan).
9. CI reaches "ready" via health check, not a sleep.

## Delegation

`supabase` (CLI, migrations, RLS) · `supabase-postgres-best-practices` (server tuning) ·
`drizzle-sqlite-expert` (mobile local DB — different concern) · `github-actions` (workflow shape) ·
`mobile-quality-assurance` (migration/integration tests) · `phase-manager` (evidence, gates).

## Red flags

- Running the Android emulator inside Docker.
- `image: latest` in a committed file.
- Anonymous volume holding Postgres data.
- `db reset` against a linked production project.
- Secrets in `docker-compose.yml` or a committed `.env`.
- `sleep 30` instead of a health gate in CI.
- Introducing Kubernetes for a single local dev stack.

## Provisional decisions (Phase 00.3 — not ratified)

- Whether server-side test Postgres is the Supabase stack or a standalone pinned image.
- Local backup cadence (manual vs scripted).
- Image scanning tool choice for CI.

