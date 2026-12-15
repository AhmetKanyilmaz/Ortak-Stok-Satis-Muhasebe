/**
 * Quantity — fixed-point integers at scale 3 (ADR 0002, accepted).
 *
 * 1 unit = 1000 milli-units. Never floats. Multiplication with money goes through
 * `multiplyByPrice` which uses BigInt internally and range-checks the result.
 */

import { type MinorUnits, MoneyError, toSafeMinor } from './money';

export const QUANTITY_SCALE = 3;
export const MILLI_PER_UNIT = 1000;

/** Maximum stored quantity (milli-units) accepted for a single line: 1,000,000 units. */
export const MAX_QUANTITY_MILLI = 1_000_000 * MILLI_PER_UNIT;

export type MilliQuantity = number;

export type QuantityErrorCode = 'NOT_AN_INTEGER' | 'OUT_OF_RANGE' | 'INVALID_DECIMAL';

export class QuantityError extends Error {
  readonly code: QuantityErrorCode;
  constructor(code: QuantityErrorCode, message: string) {
    super(message);
    this.name = 'QuantityError';
    this.code = code;
  }
}

function assertMilli(value: number, label: string): void {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new QuantityError('NOT_AN_INTEGER', `${label} must be an integer milli-quantity, got ${value}`);
  }
  if (Math.abs(value) > MAX_QUANTITY_MILLI) {
    throw new QuantityError('OUT_OF_RANGE', `${label} exceeds the supported range (${MAX_QUANTITY_MILLI})`);
  }
}

/** Parses a user-entered decimal string ("0.750") into milli-units without floats. */
export function parseQuantity(input: string): MilliQuantity {
  const trimmed = input.trim().replace(',', '.');
  const match = /^(-)?(\d+)(?:\.(\d{1,3}))?$/.exec(trimmed);
  if (!match) {
    throw new QuantityError('INVALID_DECIMAL', `Invalid quantity: "${input}"`);
  }
  const sign = match[1] === '-' ? -1 : 1;
  const whole = match[2] ?? '0';
  const fractionRaw = match[3] ?? '';
  const fraction = fractionRaw.padEnd(QUANTITY_SCALE, '0');
  const milli = Number(whole) * MILLI_PER_UNIT + Number(fraction);
  assertMilli(milli, 'quantity');
  return sign * milli;
}

export function quantity(milli: MilliQuantity): MilliQuantity {
  assertMilli(milli, 'quantity');
  return milli;
}

export function zeroQuantity(): MilliQuantity {
  return 0;
}

export function addQuantity(a: MilliQuantity, b: MilliQuantity): MilliQuantity {
  assertMilli(a, 'a');
  assertMilli(b, 'b');
  const result = a + b;
  assertMilli(result, 'sum');
  return result;
}

export function subtractQuantity(a: MilliQuantity, b: MilliQuantity): MilliQuantity {
  assertMilli(a, 'a');
  assertMilli(b, 'b');
  const result = a - b;
  assertMilli(result, 'result');
  return result;
}

export function isZeroQuantity(a: MilliQuantity): boolean {
  return a === 0;
}

export function isPositiveQuantity(a: MilliQuantity): boolean {
  return a > 0;
}

/** Displays milli-quantity as a decimal string with up to 3 decimals, trimmed. */
export function formatQuantity(milli: MilliQuantity): string {
  const negative = milli < 0;
  const abs = Math.abs(milli);
  const whole = Math.floor(abs / MILLI_PER_UNIT);
  const fraction = (abs % MILLI_PER_UNIT).toString().padStart(QUANTITY_SCALE, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

/**
 * quantity(milli) × price(minor per whole unit) → minor units, half-up rounded.
 * Exact: uses BigInt internally, then range-checks.
 */
export function multiplyByPrice(milliQuantity: MilliQuantity, unitPriceMinor: MinorUnits): MinorUnits {
  assertMilli(milliQuantity, 'quantity');
  if (!Number.isInteger(unitPriceMinor)) {
    throw new MoneyError('NOT_AN_INTEGER', `unit price must be integer minor units, got ${unitPriceMinor}`);
  }
  const numerator = BigInt(milliQuantity) * BigInt(unitPriceMinor);
  // divide by 1000 with half-up rounding
  const negative = numerator < 0n;
  const absNum = negative ? -numerator : numerator;
  const quotient = absNum / BigInt(MILLI_PER_UNIT);
  const remainder = absNum % BigInt(MILLI_PER_UNIT);
  const rounded = remainder * 2n >= BigInt(MILLI_PER_UNIT) ? quotient + 1n : quotient;
  return toSafeMinor(negative ? -rounded : rounded, 'line amount');
}
