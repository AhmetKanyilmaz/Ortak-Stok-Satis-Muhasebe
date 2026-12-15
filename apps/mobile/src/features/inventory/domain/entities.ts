import { type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

export const STOCK_MOVEMENT_TYPES = [
  'stock_in',
  'stock_out',
  'adjustment',
  'count',
  'sale',
  'sale_return',
] as const;

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const STOCK_MOVEMENT_LABELS_TR: Record<StockMovementType, string> = {
  stock_in: 'Stok Girişi',
  stock_out: 'Stok Çıkışı',
  adjustment: 'Düzeltme',
  count: 'Stok Sayımı',
  sale: 'Satış',
  sale_return: 'Satış İadesi',
};

export interface InventoryBalance {
  readonly organizationId: string;
  readonly productId: string;
  readonly currentStockMilli: MilliQuantity;
  readonly avgCostMinor: MinorUnits;
  readonly updatedAt: number;
}

export interface StockMovement {
  readonly id: string;
  readonly organizationId: string;
  readonly productId: string;
  readonly movementType: StockMovementType;
  readonly quantityDeltaMilli: MilliQuantity;
  readonly unitCostMinor: MinorUnits;
  readonly referenceType: string | null;
  readonly referenceId: string | null;
  readonly note: string | null;
  readonly createdBy: string | null;
  readonly createdAt: number;
}
