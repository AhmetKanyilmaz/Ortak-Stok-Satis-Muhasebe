---
name: multi-tenant-security
description: Use when adding or changing authentication, session handling, organization/tenant scoping, role-based access, Row Level Security policies, database constraints that span tenants, audit logging, local database protection, or when reviewing a query/screen for cross-tenant data exposure. Triggers on "RLS", "tenant_id", "yetki", "rol", "service role", "başka firmanın verisi", "audit log", "oturum süresi".
license: Proprietary
---

# Multi-Tenant Security

**Core principle:** tenant isolation is enforced by the database and the server, not by the client.
The client is a rendering device, not a security boundary.

## Isolation model

- T1. Every tenant-owned row carries `tenant_id` (NOT NULL) and it is part of every unique key and
  every composite index used for lookups.
- T2. `tenant_id` is derived from the verified session/claim, never from a request body, route param
  or user-editable field.
- T3. No cross-tenant foreign key exists. Any table that legitimately references shared data (e.g.
  a global catalog) must be explicitly marked as platform-level and read-only to tenants (ADR).
- T4. Client-side local SQLite holds **only** the signed-in tenant's data; signing out or switching
  tenants must purge or logically partition the local store.

## Supabase / Postgres enforcement

- RLS is enabled on **every** tenant table. A table without RLS is a defect, not a TODO.
- Policies use `auth.uid()`-derived membership (e.g. `EXISTS (SELECT 1 FROM memberships m WHERE
  m.user_id = auth.uid() AND m.tenant_id = <table>.tenant_id)`) — verify the exact idiom against
  Context7 (`/supabase/supabase`, `/websites/supabase`) before writing it, since helper functions
  and claim names change between versions.
- Separate policies for `SELECT`, `INSERT`, `UPDATE`, `DELETE`; `UPDATE` also needs a `WITH CHECK`
  that preserves `tenant_id`.
- Composite FKs should include `tenant_id` so a row can never point at another tenant's parent.
- `ALTER TABLE ... FORCE ROW LEVEL SECURITY` where the table owner must also be constrained.

## RBAC and least privilege

- Roles are tenant-scoped (e.g. owner, manager, cashier, warehouse) and map to *capability checks
  in use cases*, not to UI visibility alone.
- Deny by default: an unknown role has no capability.
- Permission changes are server-verified; the device cache may only *narrow* permissions.
- Escalation requires an explicit, auditable action; no self-grant paths.

## Sessions

- Tokens/secrets live in Expo SecureStore / OS keystore, never in SQLite, AsyncStorage or logs.
- Session refresh is server-driven; a device clock change must not extend validity.
- Offline grace: the app may operate on a cached session for a bounded window; server-required
  checks (entitlements, role change, cross-tenant access) **fail closed** offline.
- Sign-out clears local credentials **and** tenant-scoped cached data.

## Service-role and secrets

- **Never ship a service-role key, JWT signing secret or admin token to a mobile client.** Only the
  anon/public key may be in the app, protected by RLS.
- Secrets never enter the repository; `.env*` is git-ignored and CI secrets are provided by the
  platform.
- Any code path that needs elevated rights runs on the server (Edge Function/RPC) with its own
  authorization check.

## Audit logging

- Record: actor, tenant, action, entity type/id, before/after summary, device id, result.
- Audit rows are append-only and not editable by tenant users.
- Log *decisions* (deny/allow) for authorization-sensitive actions, not full payloads containing PII.
- Never log tokens, credentials, full card data or full customer PII — see `turkey-compliance`.

## Verification

1. Cross-tenant probe: authenticated as tenant A, attempt to read/update tenant B rows by id —
   zero rows returned, mutation rejected. Cover at least: select-by-id, list, update, delete,
   aggregate/count, and a join through a child table.
2. RLS lint: enumerate tenant tables and confirm RLS enabled + policies exist for all four verbs.
3. Client bundle scan: no service-role key, no admin token, no secret in any bundle or asset.
4. Sign-out test: local DB contains no rows for the previous tenant; secure storage cleared.
5. Role matrix test: each role × each capability has an asserted outcome.
6. Offline test: with the network down, a server-required authorization decision fails closed.

Run these as automated tests with `mobile-quality-assurance`; report evidence per
`verification-before-completion`.

## Delegation

`supabase` (client/SSR idioms) · `supabase-postgres-best-practices` (policy/query performance) ·
`drizzle-sqlite-expert` (local partitioning) · `saas-entitlements` (plan-based gates) ·
`turkey-compliance` (PII handling, retention).

## Red flags

- Filtering by tenant only in the UI.
- `tenant_id` read from navigation params or request body.
- Disabling RLS "temporarily" on a table.
- A policy using `USING (true)`.
- Storing the service-role key in the app "for admin screens".
- Logging a full customer record to diagnose a bug.
