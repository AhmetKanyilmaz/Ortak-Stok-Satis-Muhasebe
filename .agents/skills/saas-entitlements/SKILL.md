---
name: saas-entitlements
description: Use when implementing or reviewing plans, subscriptions, feature gating, trial/grace periods, seat or device limits, or when the app must behave differently for free vs paid tenants — including offline entitlement decisions and store-billing compliance questions. Triggers on "plan", "abonelik", "ücretsiz sürüm", "limit", "trial", "grace period", "feature flag", "App Store billing", "Play Billing".
license: Proprietary
---

# SaaS Entitlements

**Core principle:** entitlements are decided by the server and enforced by the server; the client
only *mirrors* them to render UI and to degrade gracefully offline. No billing implementation and no
paid resource creation is part of this phase.

## Model

- **Plan** (free / paid tiers) → **Entitlement** (named capability + optional limit) → **Grant**
  (tenant-scoped, time-bounded, with source: `plan`, `trial`, `manual`, `promo`).
- Capabilities are named, versioned strings (e.g. `multi_location`, `e_invoice`, `ai_ocr`) with
  explicit limits (`max_devices`, `max_users`, `monthly_documents`).
- Never gate behaviour on a plan *name*; gate on a capability. Plan names change, capabilities don't.
- Entitlement state is versioned (`entitlements_version`) so a client can detect staleness.

## Server-side validation (mandatory)

- Every privileged server operation re-checks the entitlement; the client's claim is never trusted.
- Denials return a stable, machine-readable code so the UI can explain *why* and *what to upgrade*.
- Usage counters that back limits are server-authoritative; client counters are display-only
  estimates.

## Offline policy (explicit, per capability)

| Capability class | Offline behaviour |
| --- | --- |
| Core selling (checkout, local stock, receipts) | Always allowed — never gate the till on billing |
| Sync for already-granted features | Allowed within the grace window |
| New premium features | Fail **closed** offline (require a fresh entitlement) |
| Reporting/analytics beyond free tier | Serve cached results only; no new computation that requires server validation |

- Grace period: a documented, configurable window (days) after expiry during which the tenant keeps
  working read+write locally, with a persistent banner. Grace expiry never deletes data.
- Repository rule: entitlement checks live in a use case/guard, not in components.

## Subscription lifecycle (states to design for)

`trialing` → `active` → `past_due` → `grace` → `restricted` → `canceled` → `expired`.
Every state has a defined UX and a defined offline behaviour. `restricted` means: core selling works,
premium capabilities are read-only or blocked, nothing is destroyed.

## Billing provider abstraction

- Define a `BillingProvider` port (verify purchase, list products, restore purchases, handle
  webhooks) with no vendor types leaking into domain code.
- Store: provider, external subscription id, product id, period start/end, state, last verified time.
- Webhook/receipt verification is server-side only. The client never writes entitlement rows.
- App Store / Google Play compliance: digital goods must use the platform billing flow; the app must
  provide "restore purchases"; prices shown must come from the store, not hardcoded; receipt
  validation happens on the server. Confirm current store policy text before implementing — do not
  rely on memory.

## Security

- Entitlement rows are tenant-scoped and RLS-protected (`multi-tenant-security`).
- Client bundles contain no secret keys; store server credentials never ship to the app.
- Manual grants require an audited admin action with actor + reason.

## Verification

1. Server rejects a premium operation for a free tenant even when the client sends an "allowed" flag.
2. Offline expiry: after grace, core selling still works; premium features fail closed with a clear
   message; no data loss.
3. State machine test: each lifecycle state → expected capability matrix.
4. Restore-purchases flow returns the correct entitlements without client-side writes.
5. Cross-tenant: tenant A cannot see or alter tenant B's subscription.
6. Usage limit: the (n+1)th operation is rejected server-side, and the client message is accurate.
7. No hardcoded prices anywhere in the app bundle.

## Delegation

`multi-tenant-security` (RLS, roles) · `offline-sync-engine` (grace, fail-closed) ·
`supabase` (server functions) · `mobile-ui-ux` (upgrade prompts, banners) ·
`turkey-compliance` (consumer/legal text, invoices for subscriptions).

## Red flags

- Gating the checkout screen on a billing check.
- Reading the plan name in the UI and inferring capabilities.
- Trusting a client-supplied `isPremium` flag.
- Deleting tenant data when a subscription expires.
- Hardcoded store prices or a custom payment link for digital goods.
- Creating real subscriptions or paid resources "for testing" without approval.

## Provisional decisions (Phase 00.2 — not yet ratified)

- Plan tiers and exact limits (product decision, not an engineering one).
- Whether entitlement snapshots are cached in SQLite or only in memory + SecureStore.
- Provider choice (RevenueCat-style abstraction vs direct StoreKit/Play Billing adapters).
