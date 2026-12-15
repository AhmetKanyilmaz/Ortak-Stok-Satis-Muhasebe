import { type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

import { type InventoryBalance, type StockMovement } from './entities';

export type ManualStockMovementInput =
  | {
      readonly kind: 'stock_in';
      readonly organizationId: string;
      readonly productId: string;
      readonly quantityMilli: MilliQuantity;
      readonly unitCostMinor: MinorUnits;
      readonly note?: string | null;
      readonly createdBy?: string | null;
    }
  | {
      readonly kind: 'stock_out';
      readonly organizationId: string;
      readonly productId: string;
      readonly quantityMilli: MilliQuantity;
      readonly note?: string | null;
      readonly createdBy?: string | null;
    }
  | {
      readonly kind: 'adjustment';
      readonly organizationId: string;
      readonly productId: string;
      readonly quantityDeltaMilli: MilliQuantity;
      readonly note?: string | null;
      readonly createdBy?: string | null;
    }
  | {
      readonly kind: 'count';
      readonly organizationId: string;
      readonly productId: string;
      readonly countedStockMilli: MilliQuantity;
      readonly note?: string | null;
      readonly createdBy?: string | null;
    };

export interface InventoryRepository {
  getBalance(organizationId: string, productId: string): InventoryBalance | null;
  listBalancesForOrganization(organizationId: string): Record<string, InventoryBalance>;
  listMovements(organizationId: string, productId?: string, limit?: number): StockMovement[];
  recordMovement(input: ManualStockMovementInput): {
    readonly balance: InventoryBalance;
    readonly movement: StockMovement;
  };
}
