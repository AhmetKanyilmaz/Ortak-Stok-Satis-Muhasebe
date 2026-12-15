/**
 * Money — integer minor units (kuruş) + ISO-4217 currency.
 *
 * Rules (rule 07 / ADR 0002):
 *  - Never floating point. Never toFixed. One rounding helper.
 *  - Intermediates that could exceed 2^53 use BigInt internally and are range-checked.
 */

export type CurrencyCode = 'TRY';

/** Amount in minor units (1 TRY = 100 kuruş). Always an integer. */
export type MinorUnits = number;

export const MINOR_UNITS_PER_MAJOR = 100;

/** Hard bounds: a single line/document may not exceed this (≈9B TL, ADR 0002). */
export const MAX_MINOR_UNITS: MinorUnits = 9_007_199_254_740; // < Number.MAX_SAFE_INTEGER

export type MoneyErrorCode =
  | 'NOT_AN_INTEGER'
  | 'OUT_OF_RANGE'
  | 'CURRENCY_MISMATCH'
  | 'NEGATIVE_NOT_ALLOWED';

export class MoneyError extends Error {
  readonly code: MoneyErrorCode;
  constructor(code: MoneyErrorCode, message: string) {
    super(message);
    this.name = 'MoneyError';
    this.code = code;
  }
}

export interface Money {
  readonly amount: MinorUnits;
  readonly currency: CurrencyCode;
}

function assertInteger(value: number, label: string): void {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new MoneyError('NOT_AN_INTEGER', `${label} must be an integer minor-unit value, got ${value}`);
  }
}

function assertInRange(value: number, label: string): void {
  if (Math.abs(value) > MAX_MINOR_UNITS) {
    throw new MoneyError('OUT_OF_RANGE', `${label} exceeds the supported range (${MAX_MINOR_UNITS})`);
  }
}

export function money(amount: MinorUnits, currency: CurrencyCode = 'TRY'): Money {
  assertInteger(amount, 'amount');
  assertInRange(amount, 'amount');
  return { amount, currency };
}

export function zero(currency: CurrencyCode = 'TRY'): Money {
  return money(0, currency);
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new MoneyError('CURRENCY_MISMATCH', `Cannot combine ${a.currency} with ${b.currency}`);
  }
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(addMinor(a.amount, b.amount), a.currency);
}

export function addMinor(a: MinorUnits, b: MinorUnits): MinorUnits {
  assertInteger(a, 'a');
  assertInteger(b, 'b');
  const result = a + b;
  assertInRange(result, 'sum');
  return result;
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(subtractMinor(a.amount, b.amount), a.currency);
}

export function subtractMinor(a: MinorUnits, b: MinorUnits): MinorUnits {
  assertInteger(a, 'a');
  assertInteger(b, 'b');
  const result = a - b;
  assertInRange(result, 'result');
  return result;
}

export function negate(a: Money): Money {
  return money(-a.amount, a.currency);
}

export function sum(values: readonly Money[], currency: CurrencyCode = 'TRY'): Money {
  let total: MinorUnits = 0;
  for (const value of values) {
    if (value.currency !== currency) {
      throw new MoneyError('CURRENCY_MISMATCH', `Cannot sum ${value.currency} into ${currency}`);
    }
    total = addMinor(total, value.amount);
  }
  return money(total);
}

export function isZero(a: Money): boolean {
  return a.amount === 0;
}

export function isNegative(a: Money): boolean {
  return a.amount < 0;
}

export function assertNonNegative(a: Money, label = 'value'): Money {
  if (a.amount < 0) {
    throw new MoneyError('NEGATIVE_NOT_ALLOWED', `${label} must not be negative (${a.amount})`);
  }
  return a;
}

/**
 * Rounding — THE single authoritative helper (ADR 0001: half-up on the minor unit).
 * `numerator / denominator` with half-up rounding, exact, no float division of money.
 */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new MoneyError('OUT_OF_RANGE', 'Division by zero');
  }
  const negative = numerator < 0n !== denominator < 0n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const quotient = absNum / absDen;
  const remainder = absNum % absDen;
  const rounded = remainder * 2n >= absDen ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

/** Percentage in basis points (1% = 100 bps) applied to an amount, half-up rounded. */
export function applyBasisPoints(amount: MinorUnits, basisPoints: number): MinorUnits {
  assertInteger(amount, 'amount');
  assertInteger(basisPoints, 'basisPoints');
  const result = divRoundHalfUp(BigInt(amount) * BigInt(basisPoints), 10_000n);
  return toSafeMinor(result, 'percentage result');
}

/** Converts a BigInt result into a safe minor-unit number, rejecting overflow. */
export function toSafeMinor(value: bigint, label = 'result'): MinorUnits {
  if (value > BigInt(MAX_MINOR_UNITS) || value < BigInt(-MAX_MINOR_UNITS)) {
    throw new MoneyError('OUT_OF_RANGE', `${label} exceeds the supported range (${MAX_MINOR_UNITS})`);
  }
  return Number(value);
}

export function toMajorString(a: Money): string {
  const negative = a.amount < 0;
  const abs = Math.abs(a.amount);
  const whole = Math.floor(abs / MINOR_UNITS_PER_MAJOR);
  const fraction = abs % MINOR_UNITS_PER_MAJOR;
  const fractionText = fraction.toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${fractionText}`;
}
