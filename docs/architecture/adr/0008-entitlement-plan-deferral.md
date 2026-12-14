# ADR 0008 — Subscription plans and limits: deferred to the PRD phase

| Field | Value |
| --- | --- |
| **ADR ID** | 0008 |
| **Status** | `proposed` |
| **Date proposed** | 2026-12-13 |
| **Date decided** | `pending` |
| **Deciders** | project owner (pending) |
| **Related** | skill `saas-entitlements`, skill `multi-tenant-security`, `ADR_INDEX` §3 |
| **Phase** | 00.3 |

## Context

Monetisation shapes the data model (what is a tenant, a seat, a device), the UX (upgrade prompts,
grace banners) and the server (entitlement checks). Defining tiers now — before a product
requirements document exists — would encode guesses into schema and code. But *ignoring* monetisation
entirely risks an architecture that cannot gate anything later.

## Decision

We will **defer the definition of subscription plans and limits to the PRD phase (00.4)**, while
committing now only to the *shape* of the mechanism:

- Capability-based entitlements (named capabilities + optional limits), never plan-name checks.
- Server-side validation is authoritative; the client only mirrors for rendering.
- A `BillingProvider` port exists in the architecture; no billing implementation is built.
- Core selling (checkout, local stock, receipts) is **never** gated by billing — with or without a
  paid plan, the till works.

**`proposed`** — the deferral itself is the decision being recorded.

## Alternatives

| Alternative | Assessment |
| --- | --- |
| Define tiers now (free/pro/enterprise with fixed limits) | Commits to numbers with no product evidence; schema and paywalls would be built on guesses. |
| No entitlement mechanism at all | Cheapest now, but retrofitting gating later touches every feature; the capability *shape* is worth fixing early. |
| Usage-based metering from day one | Needs instrumentation and billing infrastructure far beyond current scope. |
| Gate the whole app behind a trial | Contradicts the offline-first, no-surprises principle for a shop that must sell today. |

## Trade-offs

- **Gains:** no guessed limits in schema; monetisation stays a product decision; core selling stays
  ungated (a trust and reliability promise); avoids building billing twice.
- **Costs:** some later work will revisit data model decisions (seats/devices); the `BillingProvider`
  port may need reshaping once a real store integration is chosen.
- **Reversibility:** easy now, expensive later — which is exactly why the *shape* is fixed and the
  *values* are not.
- **Risks:** (a) entitlements arriving late could force tenant-model changes (seats/devices) — the
  tenant model must therefore keep room for "devices" and "users" as first-class entities;
  (b) pressure to ship a paywall before the mechanism exists; (c) store-billing rules (App Store /
  Play) must be verified at implementation time, not assumed.

## Security implications

- Entitlement rows are tenant-scoped and RLS-protected.
- Client-claimed entitlements are never trusted; every privileged operation re-checks server-side.
- Manual grants require an audited admin action (actor + reason).
- No billing secrets in the client; receipt/webhook verification is server-side only.

## Operational implications

- Offline behaviour must be defined per capability class once tiers exist (grace window, fail-closed
  for premium, never fail-closed for selling).
- Support needs a way to inspect and (manually, audited) adjust a tenant's entitlements.
- Subscription lifecycle states (`trialing→active→past_due→grace→restricted→canceled→expired`) will
  need UX copy and offline rules in a later phase.

## Verification strategy

(To be executed when the mechanism is implemented, not now.)

1. Server rejects a premium operation for a free tenant even if the client claims otherwise.
2. After grace expiry: core selling still works; premium features fail closed with a clear message;
   no data loss.
3. Cross-tenant: tenant A cannot read or alter tenant B's subscription.
4. Restore-purchases returns correct entitlements with no client-side writes.
5. No hardcoded store prices in the app bundle.

## Approval status

- Proposed by: agent, 2026-12-13.
- Reviewed by: **NOT REVIEWED**.
- Deferral is intentional; a plan/limit ADR is required in or after Phase 00.4.

## Open questions (to be answered in the PRD)

- What is free forever, and what requires payment?
- Do limits count users, devices, locations, or documents?
- Is AI (`0007`) a paid capability?
- Which store(s) and which revenue model (subscription vs one-time)?
- What happens to a tenant's data on expiry — read-only, or full access with degraded features?
