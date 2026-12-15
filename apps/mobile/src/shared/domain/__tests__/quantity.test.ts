import {
  MAX_QUANTITY_MILLI,
  MILLI_PER_UNIT,
  QuantityError,
  addQuantity,
  formatQuantity,
  multiplyByPrice,
  parseQuantity,
  subtractQuantity,
} from '@/shared/domain/quantity';

describe('quantity — parsing', () => {
  it('parses whole numbers', () => {
    expect(parseQuantity('3')).toBe(3 * MILLI_PER_UNIT);
  });

  it('parses up to three decimals', () => {
    expect(parseQuantity('0.750')).toBe(750);
    expect(parseQuantity('1.5')).toBe(1500);
    expect(parseQuantity('2.005')).toBe(2005);
  });

  it('accepts a comma as the decimal separator (Turkish input)', () => {
    expect(parseQuantity('0,75')).toBe(750);
  });

  it('rejects more than three decimals', () => {
    expect(() => parseQuantity('0.1234')).toThrow(QuantityError);
  });

  it('rejects garbage', () => {
    expect(() => parseQuantity('abc')).toThrow(QuantityError);
    expect(() => parseQuantity('')).toThrow(QuantityError);
    expect(() => parseQuantity('1.2.3')).toThrow(QuantityError);
  });

  it('rejects values beyond the range', () => {
    expect(() => parseQuantity(String(MAX_QUANTITY_MILLI / MILLI_PER_UNIT + 1))).toThrow(QuantityError);
  });
});

describe('quantity — arithmetic', () => {
  it('adds and subtracts exactly', () => {
    expect(addQuantity(750, 250)).toBe(1000);
    expect(subtractQuantity(1000, 250)).toBe(750);
  });

  it('survives the classic float trap: 0.1 + 0.2', () => {
    const a = parseQuantity('0.1');
    const b = parseQuantity('0.2');
    expect(addQuantity(a, b)).toBe(300); // exactly 0.300, not 0.30000000000000004
  });
});

describe('quantity — formatting', () => {
  it('formats milli-quantities back to trimmed decimals', () => {
    expect(formatQuantity(1500)).toBe('1.5');
    expect(formatQuantity(1000)).toBe('1');
    expect(formatQuantity(750)).toBe('0.75');
    expect(formatQuantity(1)).toBe('0.001');
    expect(formatQuantity(-750)).toBe('-0.75');
  });
});

describe('quantity × price (BigInt path)', () => {
  it('multiplies exactly for integral quantities', () => {
    expect(multiplyByPrice(3 * MILLI_PER_UNIT, 1250)).toBe(3750);
  });

  it('multiplies weighed goods with half-up rounding', () => {
    // 0.750 kg × 12.50 TL = 9.375 → 937.5 kuruş → 938 (half-up)
    expect(multiplyByPrice(750, 1250)).toBe(938);
  });

  it('stays exact for a large but valid line', () => {
    // 10.000 units × 1.000,00 TL = 10.000.000 TL = 1.000.000.000 kuruş
    expect(multiplyByPrice(10_000 * MILLI_PER_UNIT, 100_000)).toBe(1_000_000_000);
  });

  it('rejects a line amount that exceeds the money range', () => {
    expect(() => multiplyByPrice(MAX_QUANTITY_MILLI, 100_000_000)).toThrow();
  });

  it('rejects a non-integer unit price', () => {
    expect(() => multiplyByPrice(1000, 12.5)).toThrow();
  });
});
