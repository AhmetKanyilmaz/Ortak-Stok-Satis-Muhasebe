import {
  type CurrencyCode,
  MINOR_UNITS_PER_MAJOR,
  type MinorUnits,
  money,
  MoneyError,
} from '@/shared/domain/money';

/**
 * Parses a Turkish or dot-decimal money string (e.g. "1.234,50", "45,9", "12.50", "100")
 * into integer kuruş without any floating-point arithmetic.
 */
export function parseMajorMoneyInput(input: string): MinorUnits {
  const trimmed = input.trim().replace(/\s+/g, '').replace('₺', '');
  if (!trimmed) {
    throw new MoneyError('NOT_AN_INTEGER', 'Tutar boş bırakılamaz.');
  }

  let normalized = trimmed;
  if (normalized.includes(',') && normalized.includes('.')) {
    // Turkish format "1.234,56" -> remove thousand dots, replace decimal comma
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) {
    // Turkish thousand-grouped integer without decimals, e.g. "27.000" -> "27000"
    normalized = normalized.replace(/\./g, '');
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) {
    throw new MoneyError('NOT_AN_INTEGER', `Geçersiz tutar biçimi: "${input}"`);
  }

  const wholePart = Number(match[1] ?? '0');
  const fracRaw = (match[2] ?? '').padEnd(2, '0');
  const fracPart = Number(fracRaw);
  const totalMinor = wholePart * MINOR_UNITS_PER_MAJOR + fracPart;
  return money(totalMinor).amount;
}

function groupThousandsTr(wholeDigits: string): string {
  return wholeDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Formats integer minor units as Turkish currency display ("1.234,50 ₺") without floats. */
export function formatMinorMoneyTr(
  amountMinor: MinorUnits,
  currency: CurrencyCode = 'TRY',
): string {
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  const whole = Math.floor(abs / MINOR_UNITS_PER_MAJOR);
  const fraction = (abs % MINOR_UNITS_PER_MAJOR).toString().padStart(2, '0');
  const symbol = currency === 'TRY' ? '₺' : currency;
  return `${negative ? '-' : ''}${groupThousandsTr(String(whole))},${fraction} ${symbol}`;
}

/** Formats integer minor units for form input editing ("27.000,50"). */
export function formatMinorMoneyInput(amountMinor: MinorUnits): string {
  const abs = Math.abs(amountMinor);
  const whole = Math.floor(abs / MINOR_UNITS_PER_MAJOR);
  const fraction = (abs % MINOR_UNITS_PER_MAJOR).toString().padStart(2, '0');
  return `${groupThousandsTr(String(whole))},${fraction}`;
}

/**
 * Formats live user money input with Turkish thousand separators ('.') and decimal comma (',').
 * Example: "27000" -> "27.000", "27000,5" -> "27.000,5", "27000.50" -> "27.000,50" if dot is decimal.
 */
export function formatMoneyInputLive(raw: string): string {
  const cleaned = raw.replace(/[^\d.,]/g, '');
  if (!cleaned) {
    return '';
  }

  const hasComma = cleaned.includes(',');
  let wholeRaw = '';
  let fracRaw = '';
  let hasDecimalSeparator = false;

  if (hasComma) {
    hasDecimalSeparator = true;
    const firstComma = cleaned.indexOf(',');
    wholeRaw = cleaned.slice(0, firstComma).replace(/\D/g, '');
    fracRaw = cleaned
      .slice(firstComma + 1)
      .replace(/\D/g, '')
      .slice(0, 2);
  } else {
    // No comma: treat dots as thousand separators unless it looks like a 1-2 digit decimal suffix (e.g. "12.5")
    const lastDot = cleaned.lastIndexOf('.');
    const afterLastDot = lastDot >= 0 ? cleaned.slice(lastDot + 1) : '';
    if (lastDot >= 0 && afterLastDot.length > 0 && afterLastDot.length <= 2) {
      hasDecimalSeparator = true;
      wholeRaw = cleaned.slice(0, lastDot).replace(/\D/g, '');
      fracRaw = afterLastDot.replace(/\D/g, '').slice(0, 2);
    } else {
      wholeRaw = cleaned.replace(/\D/g, '');
    }
  }

  const normalizedWhole = wholeRaw.replace(/^0+(?=\d)/, '') || (hasDecimalSeparator ? '0' : '');
  const groupedWhole = normalizedWhole ? groupThousandsTr(normalizedWhole) : '';
  return hasDecimalSeparator ? `${groupedWhole},${fracRaw}` : groupedWhole;
}
