import { divRoundHalfUp, type MinorUnits, money, MoneyError, toSafeMinor } from '@/shared/domain/money';
import { addQuantity, type MilliQuantity, quantity } from '@/shared/domain/quantity';

export interface MovingAverageInput {
  readonly currentStockMilli: MilliQuantity;
  readonly currentAvgCostMinor: MinorUnits;
  readonly inboundQtyMilli: MilliQuantity;
  readonly inboundUnitCostMinor: MinorUnits;
}

export interface MovingAverageResult {
  readonly nextStockMilli: MilliQuantity;
  readonly nextAvgCostMinor: MinorUnits;
}

/**
 * Moving weighted average cost recalculation on inbound stock (ADR 0005).
 *
 * Uses BigInt intermediate multiplication + `divRoundHalfUp` so large stock
 * values never overflow IEEE-754 integers and never touch floating-point math.
 * When `currentStockMilli <= 0`, the new average resets to `inboundUnitCostMinor`.
 */
export function recalculateMovingWeightedAverageCost(
  input: MovingAverageInput,
): MovingAverageResult {
  const currentStock = quantity(input.currentStockMilli);
  const inboundQty = quantity(input.inboundQtyMilli);
  if (inboundQty <= 0) {
    throw new MoneyError('NEGATIVE_NOT_ALLOWED', 'Giriş miktarı sıfırdan büyük olmalıdır.');
  }

  const currentCost = money(input.currentAvgCostMinor).amount;
  const inboundCost = money(input.inboundUnitCostMinor).amount;
  if (currentCost < 0 || inboundCost < 0) {
    throw new MoneyError('NEGATIVE_NOT_ALLOWED', 'Birim maliyet negatif olamaz.');
  }

  const nextStockMilli = addQuantity(currentStock, inboundQty);

  if (currentStock <= 0) {
    return {
      nextStockMilli,
      nextAvgCostMinor: inboundCost,
    };
  }

  const currentValuation = BigInt(currentStock) * BigInt(currentCost);
  const inboundValuation = BigInt(inboundQty) * BigInt(inboundCost);
  const totalQuantity = BigInt(currentStock) + BigInt(inboundQty);
  const nextAvgCostMinor = toSafeMinor(
    divRoundHalfUp(currentValuation + inboundValuation, totalQuantity),
    'moving weighted average cost',
  );

  return {
    nextStockMilli,
    nextAvgCostMinor,
  };
}
