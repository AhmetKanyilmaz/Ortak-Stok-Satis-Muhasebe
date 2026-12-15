export {
  type InventoryBalance,
  STOCK_MOVEMENT_LABELS_TR,
  STOCK_MOVEMENT_TYPES,
  type StockMovement,
  type StockMovementType,
} from './domain/entities';
export {
  type InventoryRepository,
  type ManualStockMovementInput,
} from './domain/ports';
export {
  type MovingAverageInput,
  type MovingAverageResult,
  recalculateMovingWeightedAverageCost,
} from './domain/valuation';
export { DrizzleInventoryRepository } from './infrastructure/drizzle-inventory-repository';
export { InventoryProvider, useInventoryRepository } from './ui/inventory-provider';
export { StockMovementsScreen } from './ui/stock-movements-screen';
