# PRD — Mobile POS, Inventory & Business Management

**Status:** Fast-track MVP scope, owner-approved 2026-12-15.
**Market:** Turkey. **Platforms:** Android first (iOS deferred). **Language:** TR primary, EN infrastructure.

## 1. Target users

Small retail businesses run by an owner who is also the operator:

| Segment | Typical size | Core pain |
| --- | --- | --- |
| Grocery / bakkal | 1–3 staff, 500–3.000 SKU | Weighed goods, cash flow, out-of-stock surprises |
| Clothing | 1–4 staff, 200–2.000 SKU (variants) | Stock by size/colour, seasonal pricing |
| Stationery | 1–2 staff, 1.000–5.000 SKU | Tiny margins, fast checkout |
| Cosmetics | 1–3 staff | Batch/expiry awareness, supplier prices |
| Pet shop | 1–2 staff | Reorder recommendations |
| Small wholesaler | 2–10 staff | Credit sales, receivables, supplier debt |

Common constraints: unreliable internet, an inexpensive Android phone, one-handed operation behind a
counter, no patience for configuration.

## 2. Jobs to be done

1. "Sell something in under 10 seconds without the internet."
2. "Know what I have and what I need to reorder."
3. "Know what I earned today, this week, this month."
4. "Know who owes me money and whom I owe."
5. "Get an answer to a business question in plain Turkish."

## 3. MVP scope (mandatory)

### 3.1 Identity & business
Registration, login/logout, business creation, business profile, secure session, organization-level
isolation, owner/employee role foundation.

### 3.2 Product catalog
CRUD + archive, name, barcode, SKU, category, purchase price, sale price, tax config, unit of measure,
photo, minimum stock threshold, search, barcode lookup, create-from-unknown-barcode.

### 3.3 Barcode scanning
Camera scan (EAN-13, EAN-8, UPC-A/E, Code 128 as supported), permissions, duplicate-scan prevention,
fast local lookup, manual entry, unknown-code flow.

### 3.4 Inventory
Stock in/out/adjustment, movement history, stock count, current balance, critical & out-of-stock
warnings, moving weighted average cost.

### 3.5 POS
Barcode checkout, manual search, cart, quantity edit, discounts, cash/card/credit recording, change
calculation, sale history, returns & reversals, automatic stock movements, atomic completion.

### 3.6 Suppliers
Supplier cards, contacts, supplier–product links, purchase orders, goods receiving (auto stock entry),
purchase price history, supplier debt, supplier payments, basic price comparison, suggested reorder
quantities.

### 3.7 Finance
Daily revenue, gross profit, income/expense records, cash register movements, cash vs card breakdown,
supplier payables, customer receivables, customer cards, credit sales & collections, financial history.

### 3.8 Reports & dashboard
Daily/weekly/monthly sales, gross profit, expense-adjusted result, best sellers, low stock, sales
history, inventory valuation, supplier debt summary, simple charts.

### 3.9 Offline-first
Local lookup, offline stock, offline checkout, durable local transaction storage, transactional
outbox, idempotent server ops, retry, sync status, crash recovery, explicit conflict handling.

### 3.10 AI assistant
Chat screen; daily/weekly/monthly sales analysis; gross profit; low stock; best sellers; supplier price
comparison; reorder recommendations; natural-language questions. Provider-independent gateway,
server-side secrets, deterministic SQL for numbers, read-only tenant-scoped tools, validated output.

## 4. Explicit non-goals (MVP)

iOS release · paid subscriptions/billing · multi-branch UI · advanced employee management · Bluetooth
receipt printing · invoice OCR · e-Fatura/e-Arşiv · real payment processing · e-commerce integrations ·
web admin panel · forecasting models.

## 5. Critical business rules

| Rule | Statement |
| --- | --- |
| R-01 | A completed sale is never lost, never silently discarded, never edited. |
| R-02 | Corrections are reversing records referencing the original. |
| R-03 | Money = integer minor units (kuruş). Quantity = integer at scale 3. |
| R-04 | No float arithmetic on money or quantity; intermediates use BigInt with bounds. |
| R-05 | Stock balance = Σ movements, per (tenant, location, variant). |
| R-06 | Sale completion is one atomic local transaction including its outbox row. |
| R-07 | Recording a payment ≠ processing a payment. No card data stored. |
| R-08 | Tenant isolation is enforced by RLS + server checks, never by the UI. |
| R-09 | AI never writes data; it proposes and explains. Numbers come from SQL. |
| R-10 | No fiscal/legal claim until `turkey-compliance` verification is recorded. |

## 6. Acceptance criteria for the MVP

1. A new user can register, create a business, add 10 products, and complete a sale with the network
   disabled — then see it sync when the network returns.
2. Selling a product decrements stock; the movement ledger reconciles to the displayed balance.
3. A duplicated submit produces exactly one sale.
4. Killing the app mid-checkout leaves no partial sale.
5. Daily report total equals the sum of that day's completed sales, per integer arithmetic.
6. A second tenant cannot see the first tenant's products, sales or supplier data.
7. The AI assistant answers "bu hafta en çok ne sattım?" using server-side aggregates.
8. An Android APK installs on a real device and passes the smoke script.

## 7. Success signals (pilot)

Time-to-first-sale under 5 minutes from install · checkout under 10 s · zero lost sales in pilot ·
zero cross-tenant findings in security review.

## 8. Open product questions (do not block FT-01…FT-04)

Variant model depth (size/colour vs free attributes) · multi-location for MVP or single default
location · receipt printing timing · whether AI is free-tier in the pilot.
