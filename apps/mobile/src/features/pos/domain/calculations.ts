import { addMinor, type MinorUnits, money, MoneyError, subtractMinor } from '@/shared/domain/money';
import { multiplyByPrice } from '@/shared/domain/quantity';

import { type CartLine } from './entities';

export interface ComputedCartLine {
  readonly line: CartLine;
  readonly lineGrossMinor: MinorUnits;
  readonly lineNetMinor: MinorUnits;
}

export interface CartTotals {
  readonly computedLines: readonly ComputedCartLine[];
  readonly subtotalMinor: MinorUnits;
  readonly cartDiscountMinor: MinorUnits;
  readonly totalMinor: MinorUnits;
}

export function computeCartTotals(
  lines: readonly CartLine[],
  cartDiscountMinor: MinorUnits,
): CartTotals {
  const cleanCartDiscount = money(cartDiscountMinor).amount;
  if (cleanCartDiscount < 0) {
    throw new MoneyError('NEGATIVE_NOT_ALLOWED', 'Sepet indirimi negatif olamaz.');
  }

  let subtotalMinor: MinorUnits = 0;
  const computedLines: ComputedCartLine[] = [];

  for (const line of lines) {
    if (line.quantityMilli <= 0) {
      throw new MoneyError('NEGATIVE_NOT_ALLOWED', 'Ürün miktarı sıfırdan büyük olmalıdır.');
    }
    if (line.lineDiscountMinor < 0) {
      throw new MoneyError('NEGATIVE_NOT_ALLOWED', 'Satır indirimi negatif olamaz.');
    }
    const lineGrossMinor = multiplyByPrice(line.quantityMilli, line.unitPriceMinor);
    const lineNetMinor = subtractMinor(lineGrossMinor, line.lineDiscountMinor);
    if (lineNetMinor < 0) {
      throw new MoneyError(
        'NEGATIVE_NOT_ALLOWED',
        `${line.productName} için indirim tutarı satır toplamını aşamaz.`,
      );
    }
    subtotalMinor = addMinor(subtotalMinor, lineNetMinor);
    computedLines.push({
      line,
      lineGrossMinor,
      lineNetMinor,
    });
  }

  const totalMinor = subtractMinor(subtotalMinor, cleanCartDiscount);
  if (totalMinor < 0) {
    throw new MoneyError(
      'NEGATIVE_NOT_ALLOWED',
      'Sepet indirimi ara toplamdan büyük olamaz.',
    );
  }

  return {
    computedLines,
    subtotalMinor,
    cartDiscountMinor: cleanCartDiscount,
    totalMinor,
  };
}

export function computeCashChange(
  totalMinor: MinorUnits,
  tenderedMinor: MinorUnits,
): MinorUnits {
  const total = money(totalMinor).amount;
  const tendered = money(tenderedMinor).amount;
  if (tendered < total) {
    throw new MoneyError('NEGATIVE_NOT_ALLOWED', 'Alınan nakit tutarı satış toplamından az olamaz.');
  }
  return subtractMinor(tendered, total);
}
