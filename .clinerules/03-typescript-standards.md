# 03 — TypeScript Standards

## Compiler
- `strict: true` plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes`
  where feasible.
- No `// @ts-ignore`. `@ts-expect-error` only with a comment explaining the unavoidable case.
- No `any`. If a type is genuinely unknown, use `unknown` and narrow it.

## Types
- Explicit domain types for money (`MinorUnits`), quantity (`FixedQuantity`), ids (`BrandedId`).
- Branded/nominal types for ids and money to prevent mix-ups.
- Prefer discriminated unions over boolean flags.
- Derive types from Zod schemas where validation already exists (single source of truth).

## Runtime validation
- All external input is `unknown` until validated: API responses, SQLite rows, deep links,
  stored JSON, user input, scanner payloads.
- Validate with **Zod** at the boundary; convert to domain types once.
- Never trust `as` to cross a boundary.

## Assertions
- No unjustified `as`. Allowed only for: literal narrowing proven by a check, `as const`, or a
  documented interop boundary.
- No non-null assertion `!` on values that can legitimately be absent; handle the case.

## Naming
- `camelCase` values/functions, `PascalCase` types/components, `SCREAMING_SNAKE_CASE` module constants.
- Booleans read as predicates: `isPaid`, `hasStock`, `canRefund`.
- No abbreviations that obscure domain meaning (prefer `quantity` over `qty` in domain code).
- File names kebab-case.

## Error handling
- Typed domain errors (discriminated unions or error classes), not string throws.
- Never swallow errors; no empty `catch`.
- Distinguish retryable vs terminal at the boundary (`offline-sync-engine`).
- User-facing messages are localized; engine messages are stable codes.

## Immutability
- `readonly` for domain entities and DTOs; no mutation of shared state.
- Prefer pure functions for money/stock computation — they must be trivially testable.

## Functions
- Small and focused; one reason to change.
- No hidden I/O in pure helpers; inject time, ids and randomness.
- Avoid unnecessary abstraction: three similar lines beat a premature generic.

## Money and numbers
- Never `number` arithmetic for money; never `toFixed` for rounding (`07-financial-integrity.md`).
- Fixed-point integers with explicit scale conversion helpers.
