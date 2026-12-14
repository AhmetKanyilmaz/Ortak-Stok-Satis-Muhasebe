# 08 — Security

## Multi-tenant isolation
- `tenant_id` on every tenant-owned row, derived from the **verified session**, never from input.
- RLS enabled on every tenant table; policies for all four verbs; `WITH CHECK` on UPDATE.
- Composite FKs with `tenant_id`; no cross-tenant references.
- Local SQLite holds only the signed-in tenant's data.

## Supabase RLS
- Policies derive membership from the authenticated user's claim (verify the exact idiom against
  current Supabase docs before writing it — claims/helpers change).
- `USING (true)` is a defect. A table without RLS is a defect.
- Server functions/RPC enforce the same rules; RLS is not optional defence-in-depth, it is the
  primary gate for direct table access.

## RBAC and least privilege
- Tenant-scoped roles → capability checks in use cases, not UI visibility.
- Deny by default; unknown role = no capability.
- Permission escalation is explicit and audited; no self-grant path.
- Device-cached permissions may only narrow, never widen.

## Server-side authorization
- Every privileged operation re-checks authorization and entitlement server-side.
- Client claims (`isPremium`, `tenantId`, `role`) are never trusted.
- Offline: server-required checks **fail closed**.

## Secure credential storage
- Tokens in **Expo SecureStore** (OS keystore/keychain). Not SQLite, not AsyncStorage, not logs.
- No secrets in analytics, Sentry payloads, console output or error messages.

## Secret management
- `.env*` is git-ignored; only `.env.example` with placeholders is committed.
- CI secrets come from the platform's secret store.
- Rotate on suspicion of exposure; never "temporarily" commit a key.

## Dependency security
- No unvetted packages; check maintenance, license and advisories before adding.
- Lockfile committed; audits run in CI.
- Prefer Expo SDK packages for native capabilities over random community forks.

## Audit logging
- Record actor, tenant, action, entity, result, device, timestamp.
- Append-only; tenant users cannot edit audit rows.
- Log authorization decisions, not payloads containing PII or secrets.

## Personal data protection
- Collect the minimum; justify each field; define retention and deletion paths.
- No real customer data in fixtures, tests, logs or screenshots.
- KVKK specifics: `turkey-compliance` (workflow, not assumptions).

## Secure API design
- Validate and reject unknown shapes at the boundary (Zod).
- Idempotency keys on write endpoints; rate limits per tenant.
- Errors reveal no internals (stack traces, SQL, ids of other tenants).

## Cross-tenant access tests (mandatory)
For every tenant-scoped table: as tenant A, attempt select-by-id, list, update, delete, aggregate and a
join through a child table against tenant B → zero rows or rejection.

## Never
- **Expose Supabase service-role credentials to mobile clients.** Only the anon key ships, protected by RLS.
- **Commit API keys, tokens or passwords.**
- Filter by tenant only in the UI.
- Log PII for debugging convenience.
