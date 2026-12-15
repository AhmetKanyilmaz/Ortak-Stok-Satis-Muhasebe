import {
  MAX_MINOR_UNITS,
  MoneyError,
  add,
  applyBasisPoints,
  divRoundHalfUp,
  money,
  negate,
  subtract,
  sum,
  toMajorString,
  toSafeMinor,
  zero,
} from '@/shared/domain/money';

describe('money — construction and guards', () => {
  it('accepts an integer minor amount', () => {
    expect(money(1250).amount).toBe(1250);
  });

  it('rejects a non-integer amount', () => {
    expect(() => money(12.5)).toThrow(MoneyError);
  });

  it('rejects NaN and Infinity', () => {
    expect(() => money(Number.NaN)).toThrow(MoneyError);
    expect(() => money(Number.POSITIVE_INFINITY)).toThrow(MoneyError);
  });

  it('rejects values beyond the supported range', () => {
    expect(() => money(MAX_MINOR_UNITS + 1)).toThrow(MoneyError);
  });

  it('defaults to TRY', () => {
    expect(money(1).currency).toBe('TRY');
  });
});

describe('money — arithmetic', () => {
  it('adds and subtracts exactly', () => {
    expect(add(money(1000), money(250)).amount).toBe(1250);
    expect(subtract(money(1000), money(250)).amount).toBe(750);
  });

  it('negates', () => {
    expect(negate(money(500)).amount).toBe(-500);
  });

  it('sums a list without drift', () => {
    const values = [money(10), money(20), money(30)];
    expect(sum(values).amount).toBe(60);
  });

  it('sums 0.1 + 0.2 style values exactly (the float trap)', () => {
    // 10 kuruş + 20 kuruş = 30 kuruş; float math would give 30.000000000000004
    expect(sum([money(10), money(20)]).amount).toBe(30);
    expect(zero().amount).toBe(0);
  });

  it('rejects currency mixing', () => {
    const trTry = money(100, 'TRY');
    const other = { amount: 100, currency: 'USD' as unknown as 'TRY' };
    expect(() => add(trTry, other)).toThrow(MoneyError);
  });

  it('rejects a sum that overflows the range', () => {
    expect(() => add(money(MAX_MINOR_UNITS), money(1))).toThrow(MoneyError);
  });
});

describe('money — rounding (the single authoritative helper)', () => {
  it('rounds half up on positives', () => {
    expect(divRoundHalfUp(5n, 10n)).toBe(1n);
    expect(divRoundHalfUp(4n, 10n)).toBe(0n);
    expect(divRoundHalfUp(15n, 10n)).toBe(2n);
  });

  it('rounds half away from zero on negatives', () => {
    expect(divRoundHalfUp(-5n, 10n)).toBe(-1n);
    expect(divRoundHalfUp(-4n, 10n)).toBe(0n);
  });

  it('throws on division by zero', () => {
    expect(() => divRoundHalfUp(1n, 0n)).toThrow(MoneyError);
  });

  it('applies basis points exactly (18% of 100.00 TL)', () => {
    // 10000 kuruş * 1800 bps / 10000 = 1800 kuruş
    expect(applyBasisPoints(10_000, 1800)).toBe(1800);
  });

  it('applies basis points with half-up rounding (18% of 333 kuruş)', () => {
    // 333 * 1800 / 10000 = 59.94 → 60
    expect(applyBasisPoints(333, 1800)).toBe(60);
  });

  it('converts BigInt results safely and rejects overflow', () => {
    expect(toSafeMinor(123n)).toBe(123);
    expect(() => toSafeMinor(BigInt(MAX_MINOR_UNITS) + 1n)).toThrow(MoneyError);
  });
});

describe('money — formatting', () => {
  it('formats major units with two decimals', () => {
    expect(toMajorString(money(1250))).toBe('12.50');
    expect(toMajorString(money(5))).toBe('0.05');
    expect(toMajorString(money(-1250))).toBe('-12.50');
  });
});
