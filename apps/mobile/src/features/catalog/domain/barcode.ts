import { type Product } from './entities';

export const SUPPORTED_BARCODE_SYMBOLOGIES = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
] as const;

export type SupportedBarcodeSymbology = (typeof SUPPORTED_BARCODE_SYMBOLOGIES)[number];
export type BarcodeInputSource = SupportedBarcodeSymbology | 'manual';

export class BarcodeValidationError extends Error {
  readonly code: 'EMPTY' | 'TOO_LONG' | 'INVALID_FORMAT' | 'INVALID_CHECK_DIGIT';

  constructor(
    code: 'EMPTY' | 'TOO_LONG' | 'INVALID_FORMAT' | 'INVALID_CHECK_DIGIT',
    message: string,
  ) {
    super(message);
    this.name = 'BarcodeValidationError';
    this.code = code;
  }
}

/**
 * Computes GS1/GTIN check digit for EAN-8 (7 data digits), UPC-A (11), or EAN-13 (12).
 * Weights alternate 3 and 1 from right to left on the data digits.
 */
export function computeGtinCheckDigit(dataDigits: string): number {
  let sum = 0;
  let weight = 3;
  for (let i = dataDigits.length - 1; i >= 0; i -= 1) {
    const digit = Number(dataDigits[i]);
    sum += digit * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidGtinCheckDigit(digits: string): boolean {
  if (!/^\d+$/.test(digits) || digits.length < 2) {
    return false;
  }
  const body = digits.slice(0, -1);
  const expected = computeGtinCheckDigit(body);
  const actual = Number(digits[digits.length - 1]);
  return expected === actual;
}

export interface NormalizedBarcode {
  readonly canonical: string;
  readonly symbology: BarcodeInputSource;
}

/**
 * Single authoritative barcode normalization function (barcode-scanner B1..B4).
 *
 * Rules:
 *  - Stored as trimmed text (leading zeros are preserved).
 *  - UPC-A (12 digits) is canonicalized to 13-digit EAN-13 with a leading '0'.
 *  - EAN-13 and EAN-8 enforce GS1 check-digit validation.
 *  - Code 128 and UPC-E preserve trimmed text up to 64 chars.
 *  - Manual entry validates GTIN check digits if 8, 12, or 13 digits are entered,
 *    and accepts general alphanumeric SKU/Code-128 barcodes cleanly.
 */
export function normalizeBarcode(
  raw: string,
  source: BarcodeInputSource = 'manual',
): NormalizedBarcode {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new BarcodeValidationError('EMPTY', 'Barkod boş olamaz.');
  }
  if (trimmed.length > 64) {
    throw new BarcodeValidationError('TOO_LONG', 'Barkod en fazla 64 karakter olabilir.');
  }

  if (source === 'ean13') {
    if (!/^\d{13}$/.test(trimmed)) {
      throw new BarcodeValidationError('INVALID_FORMAT', 'EAN-13 barkodu 13 rakam olmalıdır.');
    }
    if (!isValidGtinCheckDigit(trimmed)) {
      throw new BarcodeValidationError(
        'INVALID_CHECK_DIGIT',
        'EAN-13 barkod kontrol hanesi geçersiz.',
      );
    }
    return { canonical: trimmed, symbology: source };
  }

  if (source === 'ean8') {
    if (!/^\d{8}$/.test(trimmed)) {
      throw new BarcodeValidationError('INVALID_FORMAT', 'EAN-8 barkodu 8 rakam olmalıdır.');
    }
    if (!isValidGtinCheckDigit(trimmed)) {
      throw new BarcodeValidationError(
        'INVALID_CHECK_DIGIT',
        'EAN-8 barkod kontrol hanesi geçersiz.',
      );
    }
    return { canonical: trimmed, symbology: source };
  }

  if (source === 'upc_a') {
    if (!/^\d{12}$/.test(trimmed)) {
      throw new BarcodeValidationError('INVALID_FORMAT', 'UPC-A barkodu 12 rakam olmalıdır.');
    }
    if (!isValidGtinCheckDigit(trimmed)) {
      throw new BarcodeValidationError(
        'INVALID_CHECK_DIGIT',
        'UPC-A barkod kontrol hanesi geçersiz.',
      );
    }
    return { canonical: `0${trimmed}`, symbology: source };
  }

  if (source === 'upc_e') {
    if (!/^\d{6,8}$/.test(trimmed)) {
      throw new BarcodeValidationError('INVALID_FORMAT', 'UPC-E barkod biçimi geçersiz.');
    }
    return { canonical: trimmed, symbology: source };
  }

  if (source === 'code128') {
    if (/[\r\n\t]/.test(trimmed)) {
      throw new BarcodeValidationError('INVALID_FORMAT', 'Barkod geçersiz kontrol karakteri içeriyor.');
    }
    return { canonical: trimmed, symbology: source };
  }

  // Manual / generic lookup normalization:
  if (/[\r\n\t]/.test(trimmed)) {
    throw new BarcodeValidationError('INVALID_FORMAT', 'Barkod geçersiz karakter içeriyor.');
  }
  if (/^\d{12}$/.test(trimmed)) {
    if (!isValidGtinCheckDigit(trimmed)) {
      throw new BarcodeValidationError(
        'INVALID_CHECK_DIGIT',
        '12 haneli UPC-A barkod kontrol hanesi geçersiz.',
      );
    }
    return { canonical: `0${trimmed}`, symbology: 'upc_a' };
  }
  if (/^\d{13}$/.test(trimmed) || /^\d{8}$/.test(trimmed)) {
    if (!isValidGtinCheckDigit(trimmed)) {
      throw new BarcodeValidationError(
        'INVALID_CHECK_DIGIT',
        'Barkod kontrol hanesi geçersiz. Rakamları kontrol edin.',
      );
    }
    return { canonical: trimmed, symbology: trimmed.length === 13 ? 'ean13' : 'ean8' };
  }

  return { canonical: trimmed, symbology: 'manual' };
}

/**
 * Duplicate-scan suppression (barcode-scanner L1):
 * ignores identical normalized codes within `cooldownMs` (default 900ms).
 */
export class BarcodeScanDebouncer {
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private lastCode: string | null = null;
  private lastAcceptedAt: number | null = null;
  private isProcessing = false;

  constructor(cooldownMs = 900, now: () => number = Date.now) {
    this.cooldownMs = cooldownMs;
    this.now = now;
  }

  shouldAccept(canonicalCode: string): boolean {
    if (this.isProcessing) {
      return false;
    }
    const current = this.now();
    if (
      this.lastCode === canonicalCode &&
      this.lastAcceptedAt !== null &&
      current - this.lastAcceptedAt < this.cooldownMs
    ) {
      return false;
    }
    this.lastCode = canonicalCode;
    this.lastAcceptedAt = current;
    return true;
  }

  setProcessing(processing: boolean): void {
    this.isProcessing = processing;
  }

  reset(): void {
    this.lastCode = null;
    this.lastAcceptedAt = null;
    this.isProcessing = false;
  }
}

export type ScannedBarcodeOutcome =
  | { readonly kind: 'found'; readonly product: Product }
  | { readonly kind: 'unknown'; readonly barcode: string };

export function resolveScannedBarcodeOutcome(
  product: Product | null,
  canonicalBarcode: string,
): ScannedBarcodeOutcome {
  if (product) {
    return { kind: 'found', product };
  }
  return { kind: 'unknown', barcode: canonicalBarcode };
}
