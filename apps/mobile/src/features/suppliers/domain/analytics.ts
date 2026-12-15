import { type Product } from '@/features/catalog/domain/entities';
import { type InventoryBalance } from '@/features/inventory/domain/entities';
import { addMinor, type MinorUnits, subtractMinor } from '@/shared/domain/money';
import { type MilliQuantity, MILLI_PER_UNIT, multiplyByPrice } from '@/shared/domain/quantity';

import {
  type ProductSupplierLink,
  type PurchaseOrderItem,
  type SupplierDebtSummary,
  type SupplierPayment,
} from './entities';

/**
 * Computes supplier debt from received purchase order lines minus recorded payments.
 * Pure integer kuruş arithmetic (no floats).
 */
export function computeSupplierDebtBalance(params: {
  readonly receivedItems: readonly Pick<
    PurchaseOrderItem,
    'receivedQuantityMilli' | 'unitCostMinor'
  >[];
  readonly payments: readonly Pick<SupplierPayment, 'amountMinor'>[];
}): SupplierDebtSummary {
  let totalReceivedMinor: MinorUnits = 0;
  for (const item of params.receivedItems) {
    if (item.receivedQuantityMilli <= 0) {
      continue;
    }
    const lineReceivedMinor = multiplyByPrice(item.receivedQuantityMilli, item.unitCostMinor);
    totalReceivedMinor = addMinor(totalReceivedMinor, lineReceivedMinor);
  }

  let totalPaidMinor: MinorUnits = 0;
  for (const payment of params.payments) {
    totalPaidMinor = addMinor(totalPaidMinor, payment.amountMinor);
  }

  const remainingDebtMinor = subtractMinor(totalReceivedMinor, totalPaidMinor);
  return {
    totalReceivedMinor,
    totalPaidMinor,
    remainingDebtMinor,
  };
}

export interface SupplierPriceComparisonEntry {
  readonly supplierId: string;
  readonly supplierName: string;
  readonly lastPurchasePriceMinor: MinorUnits;
  readonly isPreferred: boolean;
  readonly isLowestPrice: boolean;
  readonly updatedAt: number;
}

/**
 * Compares latest purchase prices for a product across mapped suppliers,
 * sorted lowest-cost first and flagging the cheapest supplier(s).
 */
export function compareSupplierPricesForProduct(
  links: readonly ProductSupplierLink[],
  supplierNamesById: Readonly<Record<string, string>>,
): SupplierPriceComparisonEntry[] {
  if (links.length === 0) {
    return [];
  }

  let minPriceMinor = links[0]?.lastPurchasePriceMinor ?? 0;
  for (const link of links) {
    if (link.lastPurchasePriceMinor < minPriceMinor) {
      minPriceMinor = link.lastPurchasePriceMinor;
    }
  }

  return [...links]
    .sort((a, b) => a.lastPurchasePriceMinor - b.lastPurchasePriceMinor)
    .map((link) => ({
      supplierId: link.supplierId,
      supplierName: supplierNamesById[link.supplierId] ?? 'Tedarikçi',
      lastPurchasePriceMinor: link.lastPurchasePriceMinor,
      isPreferred: link.isPreferred,
      isLowestPrice: link.lastPurchasePriceMinor === minPriceMinor,
      updatedAt: link.updatedAt,
    }));
}

export interface ReorderSuggestion {
  readonly product: Product;
  readonly currentStockMilli: MilliQuantity;
  readonly minStockMilli: MilliQuantity;
  readonly suggestedQuantityMilli: MilliQuantity;
  readonly suggestedSupplierId: string | null;
  readonly suggestedSupplierName: string | null;
  readonly suggestedUnitCostMinor: MinorUnits;
}

/**
 * Suggests reorder quantities for active products at or below `minStockMilli`,
 * targeting `2 × minStockMilli` (or at least `minStockMilli` when stock is <= 0),
 * and picking the lowest-cost (or preferred) mapped supplier when available.
 */
export function suggestReorderQuantities(params: {
  readonly products: readonly Product[];
  readonly balancesByProductId: Readonly<Record<string, InventoryBalance>>;
  readonly productSupplierLinks: readonly ProductSupplierLink[];
  readonly supplierNamesById: Readonly<Record<string, string>>;
}): ReorderSuggestion[] {
  const linksByProduct = new Map<string, ProductSupplierLink[]>();
  for (const link of params.productSupplierLinks) {
    const existing = linksByProduct.get(link.productId);
    if (existing) {
      existing.push(link);
    } else {
      linksByProduct.set(link.productId, [link]);
    }
  }

  const suggestions: ReorderSuggestion[] = [];

  for (const product of params.products) {
    if (product.isArchived || product.minStockMilli <= 0) {
      continue;
    }
    const currentStockMilli =
      params.balancesByProductId[product.id]?.currentStockMilli ?? 0;
    if (currentStockMilli > product.minStockMilli) {
      continue;
    }

    const targetStockMilli = product.minStockMilli * 2;
    const rawNeededMilli = Math.max(
      targetStockMilli - currentStockMilli,
      product.minStockMilli,
    );

    const isDiscreteUnit =
      product.unit === 'piece' || product.unit === 'pack' || product.unit === 'box';
    const suggestedQuantityMilli = isDiscreteUnit
      ? Math.ceil(rawNeededMilli / MILLI_PER_UNIT) * MILLI_PER_UNIT
      : rawNeededMilli;

    const productLinks = linksByProduct.get(product.id) ?? [];
    const sortedLinks = [...productLinks].sort((a, b) => {
      if (a.lastPurchasePriceMinor !== b.lastPurchasePriceMinor) {
        return a.lastPurchasePriceMinor - b.lastPurchasePriceMinor;
      }
      if (a.isPreferred !== b.isPreferred) {
        return a.isPreferred ? -1 : 1;
      }
      return 0;
    });
    const bestLink = sortedLinks[0] ?? null;

    suggestions.push({
      product,
      currentStockMilli,
      minStockMilli: product.minStockMilli,
      suggestedQuantityMilli,
      suggestedSupplierId: bestLink?.supplierId ?? null,
      suggestedSupplierName: bestLink
        ? (params.supplierNamesById[bestLink.supplierId] ?? null)
        : null,
      suggestedUnitCostMinor:
        bestLink?.lastPurchasePriceMinor ?? product.purchasePriceMinor,
    });
  }

  return suggestions;
}
