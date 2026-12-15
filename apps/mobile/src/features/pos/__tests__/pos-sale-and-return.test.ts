import { DrizzleProductRepository } from '@/features/catalog';
import { DrizzleInventoryRepository } from '@/features/inventory';
import {
  computeCartTotals,
  computeCashChange,
  createCartStore,
  DrizzlePosRepository,
} from '@/features/pos';
import { DrizzleSyncOutboxRepository } from '@/features/sync';
import { createUuidV7 } from '@/shared/domain/ids';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

describe('Offline POS Engine, Cost Snapshot Immutability & Returns (FT-04, T-01/T-02/T-07/T-08)', () => {
  it('computes cart totals, weighed quantities (0.750 kg), discounts, and cash change without floats', () => {
    const totals = computeCartTotals(
      [
        {
          productId: 'p1',
          productName: 'Peynir',
          barcode: null,
          unit: 'kg',
          vatRatePercent: 1,
          quantityMilli: 750, // 0.750 kg
          unitPriceMinor: 20_000, // 200,00 TL/kg -> 150,00 TL (15000)
          lineDiscountMinor: 500, // -5,00 TL -> 14500
        },
      ],
      450, // -4,50 TL cart discount -> 14050
    );

    expect(totals.subtotalMinor).toBe(14_500);
    expect(totals.totalMinor).toBe(14_050);
    expect(computeCashChange(14_050, 20_000)).toBe(5_950);
  });

  it('completes atomic offline sale, preserves historical cost snapshot after later purchases, and reconciles partial/full returns', async () => {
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
      const posRepo = new DrizzlePosRepository(handle.db, () => (clock += 100));
      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);

      const coffee = productRepo.create({
        organizationId: orgId,
        categoryId: null,
        name: 'Türk Kahvesi 100g',
        barcode: '8690000000012',
        sku: 'KAH-100',
        purchasePriceMinor: 1000,
        salePriceMinor: 2500,
        vatRatePercent: 1,
        unit: 'pack',
        minStockMilli: 2_000,
      });

      // 1. Initial stock_in: 10 units @ 1000 kuruş (10,00 TL)
      inventoryRepo.recordMovement({
        kind: 'stock_in',
        organizationId: orgId,
        productId: coffee.id,
        quantityMilli: 10_000,
        unitCostMinor: 1000,
      });

      // 2. Add 4 units via cart store and complete offline cash sale (tendered 150,00 TL for 100,00 TL)
      const cart = createCartStore();
      cart.getState().addOrIncrementProduct(coffee, 4_000);
      expect(cart.getState().totals.totalMinor).toBe(10_000);

      const saleDetail = posRepo.completeSale({
        organizationId: orgId,
        lines: cart.getState().lines,
        cartDiscountMinor: 0,
        paymentMethod: 'cash',
        payments: [{ method: 'cash', amountMinor: 10_000 }],
        tenderedCashMinor: 15_000,
      });

      expect(saleDetail.sale.status).toBe('completed');
      expect(saleDetail.sale.totalMinor).toBe(10_000);
      expect(saleDetail.sale.changeMinor).toBe(5_000);
      expect(saleDetail.items[0]?.unitCostSnapshotMinor).toBe(1000);

      // Stock dropped from 10 -> 6
      expect(inventoryRepo.getBalance(orgId, coffee.id)?.currentStockMilli).toBe(6_000);

      // 3. Later stock_in: 10 units @ 2000 kuruş (20,00 TL) -> new avg cost = (6*1000 + 10*2000)/16 = 1625
      const afterSecondPurchase = inventoryRepo.recordMovement({
        kind: 'stock_in',
        organizationId: orgId,
        productId: coffee.id,
        quantityMilli: 10_000,
        unitCostMinor: 2000,
      });
      expect(afterSecondPurchase.balance.currentStockMilli).toBe(16_000);
      expect(afterSecondPurchase.balance.avgCostMinor).toBe(1625);

      // Historical profit immutability: earlier sale's unitCostSnapshotMinor is STILL 1000!
      const reloadedBeforeReturn = posRepo.getSaleDetail(orgId, saleDetail.sale.id);
      expect(reloadedBeforeReturn?.items[0]?.unitCostSnapshotMinor).toBe(1000);

      const saleItemId = saleDetail.items[0]?.id;
      if (!saleItemId) {
        throw new Error('Expected saleItemId');
      }

      // 4. Partial return: 2 of 4 units
      const partialReturn = posRepo.returnSaleItems({
        organizationId: orgId,
        saleId: saleDetail.sale.id,
        lines: [{ saleItemId, returnQuantityMilli: 2_000 }],
      });
      expect(partialReturn.sale.status).toBe('partially_returned');
      expect(partialReturn.items[0]?.returnedQuantityMilli).toBe(2_000);
      expect(inventoryRepo.getBalance(orgId, coffee.id)?.currentStockMilli).toBe(18_000);

      // Over-return (> remaining 2 units) must be rejected
      expect(() =>
        posRepo.returnSaleItems({
          organizationId: orgId,
          saleId: saleDetail.sale.id,
          lines: [{ saleItemId, returnQuantityMilli: 3_000 }],
        }),
      ).toThrow();

      // 5. Full return of remaining 2 units
      const fullReturn = posRepo.returnSaleItems({
        organizationId: orgId,
        saleId: saleDetail.sale.id,
        lines: [{ saleItemId, returnQuantityMilli: 2_000 }],
      });
      expect(fullReturn.sale.status).toBe('returned');
      expect(inventoryRepo.getBalance(orgId, coffee.id)?.currentStockMilli).toBe(20_000);

      // Reconcile balance against full movement ledger
      const allMovements = inventoryRepo.listMovements(orgId, coffee.id, 100);
      const ledgerSum = allMovements.reduce((sum, m) => sum + m.quantityDeltaMilli, 0);
      expect(ledgerSum).toBe(20_000);

      const outboxOps = outboxRepo
        .listReadyForOrganization(orgId, clock + 10_000, 50)
        .map((o) => o.operationType);
      expect(outboxOps).toContain('sale.create');
      expect(outboxOps.filter((op) => op === 'sale.return').length).toBe(2);
    } finally {
      handle.close();
    }
  });
});
