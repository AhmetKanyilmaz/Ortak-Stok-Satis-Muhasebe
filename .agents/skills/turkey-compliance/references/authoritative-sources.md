# Authoritative sources — verification status

Maintained by Phase 00.2. This file records **where** to verify, and **whether it was actually
verified from the development environment**. Never promote an unverified source to "confirmed".

| Institution / topic | URL | Environment check | Notes |
| --- | --- | --- | --- |
| Gelir İdaresi Başkanlığı (GİB) — tax, e-Belge, ÖKC | https://www.gib.gov.tr/ | **Reachable** (HTTP 200, 2026-12-13) | Landing page confirmed as "Gelir İdaresi Başkanlığı". Specific e-Fatura / e-Arşiv / YN ÖKC sub-pages were **not** enumerated in this phase — locate them from the site's menus when the task requires a claim. |
| Kişisel Verileri Koruma Kurumu (KVKK) | https://www.kvkk.gov.tr/ | **Fetch failed** (network/TLS error from this environment, 2026-12-13) | Existence and official status **not** verified here. Must be opened manually in a browser before any KVKK claim. |
| Mevzuat portalı (legislation text) | https://www.mevzuat.gov.tr/ | Not checked | Use for the actual text of laws/communiqués. |
| Resmî Gazete | https://www.resmigazete.gov.tr/ | Not checked | Use to confirm publication dates of amendments. |

## Rules for using this file

1. Update the "Environment check" column only with a real result and the date.
2. A claim in code, docs or a report must name: institution, page title, access date.
3. If a source is unreachable, the claim must be flagged **unverified** in the phase report — never
   softened into an assumption.
4. Do not record thresholds, rates or deadlines here unless copied verbatim from the source with a
   date; prefer linking to the living page instead of caching numbers.

## Known-unverified areas (must be confirmed before implementation)

- Applicability thresholds for e-Fatura / e-Arşiv per taxpayer profile.
- Current KDV rate table and any reduced-rate lists (rates are runtime configuration, never constants).
- YN ÖKC requirements for new businesses and the permitted software/hardware combinations.
- VERBİS registration thresholds and exemptions.
- Breach-notification timing and the official notification form.
- Retention periods per document/data category.
