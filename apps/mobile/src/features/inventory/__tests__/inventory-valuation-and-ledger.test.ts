import { DrizzleProductRepository } from '@/features/catalog';
import {
  DrizzleInventoryRepository,
  recalculateMovingWeightedAverageCost,
} from '@/features/inventory';
import { DrizzleSyncOutboxRepository } from '@/features/sync';
import { createUuidV7 } from '@/shared/domain/ids';
import { MoneyError } from '@/shared/domain/money';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

describe('Inventory Valuation & Movement Ledger Reconciliation (FT-04, T-07)', () => {
  it('computes moving weighted average cost with BigInt precision and rejects overflow/negative', () => {
    // 10 @ 1000 kuruş (10,00 TL) + 10 @ 2000 kuruş (20,00 TL) => 1500 kuruş
    const step1 = recalculateMovingWeightedAverageCost({
      currentStockMilli: 10_000,
      currentAvgCostMinor: 1000,
      inboundQtyMilli: 10_000,
      inboundUnitCostMinor: 2000,
    });
    expect(step1).toEqual({ nextStockMilli: 20_000, nextAvgCostMinor: 1500 });

    // Weighted half-up rounding: 1 @ 1000 + 2 @ 1001 => (1000 + 2002) / 3 = 1000.666... => 1001
    const step2 = recalculateMovingWeightedAverageCost({
      currentStockMilli: 1_000,
      currentAvgCostMinor: 1000,
      inboundQtyMilli: 2_000,
      inboundUnitCostMinor: 1001,
    });
    expect(step2).toEqual({ nextStockMilli: 3_000, nextAvgCostMinor: 1001 });

    // When prior stock was negative (-2), incoming cost resets average cleanly
    const step3 = recalculateMovingWeightedAverageCost({
      currentStockMilli: -2_000,
      currentAvgCostMinor: 500,
      inboundQtyMilli: 5_000,
      inboundUnitCostMinor: 1200,
    });
    expect(step3).toEqual({ nextStockMilli: 3_000, nextAvgCostMinor: 1200 });

    // Overflow guard
    expect(() =>
      recalculateMovingWeightedAverageCost({
        currentStockMilli: 1_000_000,
        currentAvgCostMinor: 9_007_199_254_741,
        inboundQtyMilli: 1_000,
        inboundUnitCostMinor: 100,
      }),
    ).toThrow(MoneyError);
  });

  it('reconciles inventory_balances with sum of stock_movements across stock_in, stock_out, adjustment, and count', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      await runStartupMigrations({ sqlite: handle.sqlite, db: handle.db });

      const orgId = createUuidV7();
      handle.db
        .insert(organizations)
        .values({
          id: orgId,
          name: 'Bereket Market',
          taxOffice: null,
          taxNumber: null,
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
          createdAt: 1_765_000_000_000,
          updatedAt: 1_765_000_000_000,
        })
        .run();

      let clock = 1_765_000_001_000;
      const productRepo = new DrizzleProductRepository(handle.db, () => (clock += 100));
      const inventoryRepo = new DrizzleInventoryRepository(handle.db, () => (clock += 100));
      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);

      const sugar = productRepo.create({
        organizationId: orgId,
        categoryId: null,
        name: 'Toz Şeker 1kg',
        barcode: '8690000000012',
        sku: 'SEK-1',
        purchasePriceMinor: 3000,
        salePriceMinor: 4200,
        vatRatePercent: 1,
        unit: 'kg',
        minStockMilli: 5_000,
      });

      // 1. stock_in 10 kg @ 30,00 TL
      inventoryRepo.recordMovement({
        kind: 'stock_in',
        organizationId: orgId,
        productId: sugar.id,
        quantityMilli: 10_000,
        unitCostMinor: 3000,
      });

      // 2. stock_in 10 kg @ 40,00 TL => avg = 35,00 TL (3500)
      const secondIn = inventoryRepo.recordMovement({
        kind: 'stock_in',
        organizationId: orgId,
        productId: sugar.id,
        quantityMilli: 10_000,
        unitCostMinor: 4000,
      });
      expect(secondIn.balance.currentStockMilli).toBe(20_000);
      expect(secondIn.balance.avgCostMinor).toBe(3500);

      // 3. stock_out 2.5 kg => balance 17.5 kg
      inventoryRepo.recordMovement({
        kind: 'stock_out',
        organizationId: orgId,
        productId: sugar.id,
        quantityMilli: 2_500,
      });

      // 4. adjustment -0.5 kg => balance 17 kg
      inventoryRepo.recordMovement({
        kind: 'adjustment',
        organizationId: orgId,
        productId: sugar.id,
        quantityDeltaMilli: -500,
      });

      // 5. count = 16.25 kg => delta -0.75 kg
      const afterCount = inventoryRepo.recordMovement({
        kind: 'count',
        organizationId: orgId,
        productId: sugar.id,
        countedStockMilli: 16_250,
      });
      expect(afterCount.movement.quantityDeltaMilli).toBe(-750);
      expect(afterCount.balance.currentStockMilli).toBe(16_250);

      // Ledger reconciliation: balance === sum(stock_movements.quantityDeltaMilli)
      const movements = inventoryRepo.listMovements(orgId, sugar.id, 100);
      const ledgerSum = movements.reduce((acc, m) => acc + m.quantityDeltaMilli, 0);
      expect(ledgerSum).toBe(afterCount.balance.currentStockMilli);

      const outbox = outboxRepo.listReadyForOrganization(orgId, clock + 10_000, 50);
      expect(outbox.filter((o) => o.operationType === 'stock.movement').length).toBe(5);
    } finally {
      handle.close();
    }
  });
});
