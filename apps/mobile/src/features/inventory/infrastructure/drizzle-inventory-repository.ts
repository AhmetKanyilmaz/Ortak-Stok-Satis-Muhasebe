import { and, desc, eq } from 'drizzle-orm';

import { type InventoryBalance, type StockMovement } from '@/features/inventory/domain/entities';
import {
  type InventoryRepository,
  type ManualStockMovementInput,
} from '@/features/inventory/domain/ports';
import { recalculateMovingWeightedAverageCost } from '@/features/inventory/domain/valuation';
import { createUuidV7 } from '@/shared/domain/ids';
import { addQuantity, subtractQuantity } from '@/shared/domain/quantity';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import { inventoryBalances, stockMovements, syncOutbox } from '@/shared/infrastructure/db/schema';

function mapBalance(row: typeof inventoryBalances.$inferSelect): InventoryBalance {
  return {
    organizationId: row.organizationId,
    productId: row.productId,
    currentStockMilli: row.currentStockMilli,
    avgCostMinor: row.avgCostMinor,
    updatedAt: row.updatedAt,
  };
}

function mapMovement(row: typeof stockMovements.$inferSelect): StockMovement {
  return {
    id: row.id,
    organizationId: row.organizationId,
    productId: row.productId,
    movementType: row.movementType,
    quantityDeltaMilli: row.quantityDeltaMilli,
    unitCostMinor: row.unitCostMinor,
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    note: row.note,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

export class DrizzleInventoryRepository implements InventoryRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  getBalance(organizationId: string, productId: string): InventoryBalance | null {
    const row = this.db
      .select()
      .from(inventoryBalances)
      .where(
        and(
          eq(inventoryBalances.organizationId, organizationId),
          eq(inventoryBalances.productId, productId),
        ),
      )
      .get();
    return row ? mapBalance(row) : null;
  }

  listBalancesForOrganization(organizationId: string): Record<string, InventoryBalance> {
    const rows = this.db
      .select()
      .from(inventoryBalances)
      .where(eq(inventoryBalances.organizationId, organizationId))
      .all();

    const result: Record<string, InventoryBalance> = {};
    for (const row of rows) {
      result[row.productId] = mapBalance(row);
    }
    return result;
  }

  listMovements(organizationId: string, productId?: string, limit = 100): StockMovement[] {
    const conditions = [eq(stockMovements.organizationId, organizationId)];
    if (productId) {
      conditions.push(eq(stockMovements.productId, productId));
    }

    const rows = this.db
      .select()
      .from(stockMovements)
      .where(and(...conditions))
      .orderBy(desc(stockMovements.createdAt))
      .limit(limit)
      .all();

    return rows.map(mapMovement);
  }

  recordMovement(input: ManualStockMovementInput): {
    readonly balance: InventoryBalance;
    readonly movement: StockMovement;
  } {
    const nowMs = this.now();
    const movementId = createUuidV7(nowMs);

    return this.db.transaction((tx) => {
      const existingBalance = tx
        .select()
        .from(inventoryBalances)
        .where(
          and(
            eq(inventoryBalances.organizationId, input.organizationId),
            eq(inventoryBalances.productId, input.productId),
          ),
        )
        .get();

      const currentStockMilli = existingBalance?.currentStockMilli ?? 0;
      const currentAvgCostMinor = existingBalance?.avgCostMinor ?? 0;

      let nextStockMilli = currentStockMilli;
      let nextAvgCostMinor = currentAvgCostMinor;
      let quantityDeltaMilli = 0;
      let unitCostMinor = currentAvgCostMinor;

      switch (input.kind) {
        case 'stock_in': {
          if (input.quantityMilli <= 0) {
            throw new Error('Stok giriş miktarı sıfırdan büyük olmalıdır.');
          }
          const avgResult = recalculateMovingWeightedAverageCost({
            currentStockMilli,
            currentAvgCostMinor,
            inboundQtyMilli: input.quantityMilli,
            inboundUnitCostMinor: input.unitCostMinor,
          });
          nextStockMilli = avgResult.nextStockMilli;
          nextAvgCostMinor = avgResult.nextAvgCostMinor;
          quantityDeltaMilli = input.quantityMilli;
          unitCostMinor = input.unitCostMinor;
          break;
        }
        case 'stock_out': {
          if (input.quantityMilli <= 0) {
            throw new Error('Stok çıkış miktarı sıfırdan büyük olmalıdır.');
          }
          quantityDeltaMilli = -input.quantityMilli;
          nextStockMilli = subtractQuantity(currentStockMilli, input.quantityMilli);
          unitCostMinor = currentAvgCostMinor;
          break;
        }
        case 'adjustment': {
          if (input.quantityDeltaMilli === 0) {
            throw new Error('Düzeltme miktarı sıfır olamaz.');
          }
          quantityDeltaMilli = input.quantityDeltaMilli;
          nextStockMilli = addQuantity(currentStockMilli, input.quantityDeltaMilli);
          unitCostMinor = currentAvgCostMinor;
          break;
        }
        case 'count': {
          if (input.countedStockMilli < 0) {
            throw new Error('Sayım sonucu negatif olamaz.');
          }
          quantityDeltaMilli = subtractQuantity(input.countedStockMilli, currentStockMilli);
          nextStockMilli = input.countedStockMilli;
          unitCostMinor = currentAvgCostMinor;
          break;
        }
      }

      const cleanNote = input.note?.trim() || null;

      tx.insert(stockMovements)
        .values({
          id: movementId,
          organizationId: input.organizationId,
          productId: input.productId,
          movementType: input.kind,
          quantityDeltaMilli,
          unitCostMinor,
          referenceType: 'manual',
          referenceId: movementId,
          note: cleanNote,
          createdBy: input.createdBy ?? null,
          createdAt: nowMs,
        })
        .run();

      tx.insert(inventoryBalances)
        .values({
          organizationId: input.organizationId,
          productId: input.productId,
          currentStockMilli: nextStockMilli,
          avgCostMinor: nextAvgCostMinor,
          updatedAt: nowMs,
        })
        .onConflictDoUpdate({
          target: [inventoryBalances.organizationId, inventoryBalances.productId],
          set: {
            currentStockMilli: nextStockMilli,
            avgCostMinor: nextAvgCostMinor,
            updatedAt: nowMs,
          },
        })
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'stock_movement',
          aggregateId: movementId,
          operationType: 'stock.movement',
          payloadJson: JSON.stringify({
            id: movementId,
            organizationId: input.organizationId,
            productId: input.productId,
            movementType: input.kind,
            quantityDeltaMilli,
            unitCostMinor,
            note: cleanNote,
            createdAt: nowMs,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      const insertedMovement = tx
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.id, movementId))
        .get();

      if (!insertedMovement) {
        throw new Error('Stok hareketi kaydedilemedi.');
      }

      return {
        balance: {
          organizationId: input.organizationId,
          productId: input.productId,
          currentStockMilli: nextStockMilli,
          avgCostMinor: nextAvgCostMinor,
          updatedAt: nowMs,
        },
        movement: mapMovement(insertedMovement),
      };
    });
  }
}
