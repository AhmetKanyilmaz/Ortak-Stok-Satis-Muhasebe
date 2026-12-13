---
name: turkey-compliance
description: Use when a task touches Turkish legal or fiscal obligations — KVKK personal-data handling, retention/deletion, consent, VERBİS, KDV rates and rounding on documents, e-Fatura/e-Arşiv, fiscal receipt (ÖKC/YN ÖKC) requirements, or the boundary between an internal sales document and a legally valid fiscal document. Triggers on "KVKK", "kişisel veri", "e-fatura", "e-arşiv", "mali fiş", "ÖKC", "KDV oranı", "yasal saklama".
license: Proprietary
---

# Turkey Compliance

**Core principle:** this skill defines a **verification workflow**, not a body of law. Legal
requirements change and carry thresholds; the agent must never state an obligation as fact from
memory. Every claim must be traceable to a current authoritative source quoted in the task record.

## Absolute rules

- C1. **Do not invent legal requirements.** No thresholds, dates, formats or obligations from
  memory. If a source was not consulted in this task, say "unverified".
- C2. Cite the source (institution + page title + access date) next to every compliance claim.
- C3. Distinguish three document classes and never blur them:
  1. **Internal sales document** — our app's own sale record / non-fiscal receipt.
  2. **Fiscal receipt** — produced by a fiscal device (ÖKC/YN ÖKC) or an authorised integration.
  3. **e-Belge** (e-Fatura / e-Arşiv) — issued through GİB-authorised channels with their own
     format, signing and submission rules.
  Our app may *record* a sale; it does not become a fiscal document just because it prints.
- C4. Payment recording is not payment authorization; we never claim to be a payment institution or
  to provide licensed payment services (`pos-engine`).
- C5. No PII in logs, fixtures, analytics or error reports.
- C6. Any legal-text change requires an ADR and project-owner approval; never silently "fix" a
  compliance rule in code.

## KVKK workflow (personal data)

1. **Minimize**: collect only what a sale/customer record legally needs. Customer phone/email is
   optional and justified; a full identity is not collected by default.
2. **Purpose & basis**: document the purpose and the lawful basis per data category in
   `docs/compliance/data-map.md` (to be created in a later phase).
3. **Retention**: define a retention period per category and where it is configured; deletion must
   be technically possible (soft-delete + purge job), not merely promised.
4. **Data-subject requests** (access/correction/deletion): the app needs an export and an erasure
   path per customer/tenant. Design them with the record; do not bolt them on later.
5. **Breach notification**: define an internal escalation path and the fields to collect; the actual
   legal deadline must be confirmed from the authority's current guidance, not from memory.
6. **VERBİS**: whether registration applies depends on thresholds and exemptions — verify on the
   authority's site for the tenant profile; do not assert applicability.
7. **Processors/transfers**: Supabase region and any third-party AI/OCR usage are data-processor
   questions. Record them; require explicit approval before sending personal data to a new processor
   (`ai-integration`).

## Fiscal workflow (KDV and e-Belge)

1. Identify the tenant's obligation profile from current official guidance (GİB), not from examples.
2. VAT (KDV): rates and any reduced-rate/at-source rules must be read from the current official
   list; the *arithmetic* is owned by `financial-integrity` (integers, documented rounding).
   Rates are configuration data, never constants in code.
3. e-Fatura vs e-Arşiv: which applies depends on the taxpayer and document type; the integration
   point (GİB portal vs private integrator) is a vendor decision requiring approval.
4. Fiscal device (ÖKC / YN ÖKC): if the requirement applies, the device or an authorised
   integration produces the fiscal receipt. Our printed output is an internal document unless the
   integration explicitly states otherwise.
5. Never generate a document that *looks* fiscal (fake fiscal logo, QR, GİB-style barcode) from an
   unverified implementation.

## Verification

1. Every compliance statement in the change has a cited source with an access date.
2. `grep` the change for hardcoded VAT rates, thresholds or legal text → none outside configuration.
3. Data map updated for any new personal-data field; retention defined.
4. Logs/fixtures/analytics contain no PII (spot-check the diff).
5. Receipt output clearly labelled as internal unless produced by a verified fiscal integration.
6. Open questions recorded in the phase report as **unverified**, with the source that must be
   consulted.

## Delegation

`financial-integrity` (money/tax arithmetic) · `multi-tenant-security` (access, audit logs) ·
`ai-integration` (OCR/LLM data flows) · `native-hardware-integration` (fiscal printer boundaries) ·
`saas-entitlements` (subscription invoices).

## Red flags

- "KVKK requires X days" without a cited source.
- Hardcoded `KDV = 20` in code or a test fixture presented as current.
- Printing a document styled like a fiscal receipt from our own layout.
- Sending customer data to an LLM/OCR provider because it "improves accuracy".
- Storing full customer identity "just in case".
- Deleting a tenant's data irreversibly with no legal-retention reasoning.

See `references/authoritative-sources.md` for the source list and its verification status.
