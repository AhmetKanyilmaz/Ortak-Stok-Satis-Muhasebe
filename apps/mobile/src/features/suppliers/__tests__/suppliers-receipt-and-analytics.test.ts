import { DrizzleProductRepository } from '@/features/catalog';
import { DrizzleInventoryRepository } from '@/features/inventory';
import {
  compareSupplierPricesForProduct,
  DrizzlePurchaseOrderRepository,
  DrizzleSupplierRepository,
  suggestReorderQuantities,
} from '@/features/suppliers';
import { DrizzleSyncOutboxRepository } from '@/features/sync';
import { createUuidV7 } from '@/shared/domain/ids';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

describe('Suppliers, Atomic Goods Receipt, Debt, Price Comparison & Reorder Suggestions (FT-05)', () => {
  it('receives purchase orders atomically (stock_in, avg cost, price history, debt, outbox) and tracks payments', async () => {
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
      const supplierRepo = new DrizzleSupplierRepository(handle.db, () => (clock += 100));
      const poRepo = new DrizzlePurchaseOrderRepository(handle.db, () => (clock += 100));
      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);

      const tea = productRepo.create({
        organizationId: orgId,
        categoryId: null,
        name: 'Rize Çayı 1kg',
        barcode: '8690000000012',
        sku: 'CAY-1',
        purchasePriceMinor: 1000,
        salePriceMinor: 2500,
        vatRatePercent: 1,
        unit: 'pack',
        minStockMilli: 5_000,
      });

      // Seed 10 packs @ 1000 kuruş (10,00 TL)
      inventoryRepo.recordMovement({
        kind: 'stock_in',
        organizationId: orgId,
        productId: tea.id,
        quantityMilli: 10_000,
        unitCostMinor: 1000,
      });

      const supplierA = supplierRepo.createSupplier({
        organizationId: orgId,
        name: 'Anadolu Toptan',
        phone: '05551112233',
      });
      const supplierB = supplierRepo.createSupplier({
        organizationId: orgId,
        name: 'Karadeniz Dağıtım',
      });

      // Create PO for 10 packs @ 2000 kuruş (20,00 TL)
      const createdPo = poRepo.createPurchaseOrder({
        organizationId: orgId,
        supplierId: supplierA.id,
        items: [{ productId: tea.id, orderedQuantityMilli: 10_000, unitCostMinor: 2000 }],
      });
      expect(createdPo.order.status).toBe('ordered');
      expect(createdPo.order.totalMinor).toBe(20_000);

      const poItemId = createdPo.items[0]?.id;
      if (!poItemId) {
        throw new Error('Expected PO item');
      }

      // Partial receipt: 5 packs @ 2000 kuruş
      // Moving weighted avg: (10 * 1000 + 5 * 2000) / 15 = 20000 / 15 = 1333
      const partial = poRepo.receivePurchaseOrderItems({
        organizationId: orgId,
        purchaseOrderId: createdPo.order.id,
        lines: [{ purchaseOrderItemId: poItemId, receivedQuantityMilli: 5_000, unitCostMinor: 2000 }],
      });
      expect(partial.order.status).toBe('partially_received');
      expect(partial.items[0]?.receivedQuantityMilli).toBe(5_000);

      const balAfterPartial = inventoryRepo.getBalance(orgId, tea.id);
      expect(balAfterPartial?.currentStockMilli).toBe(15_000);
      expect(balAfterPartial?.avgCostMinor).toBe(1333);

      // Debt after receiving 5 @ 2000 = 10,000 kuruş (100,00 TL)
      expect(supplierRepo.getSupplierDebtSummary(orgId, supplierA.id).remainingDebtMinor).toBe(
        10_000,
      );

      // Remaining receipt: 5 packs @ 2000 kuruş -> total received 10 @ 2000 = 20,000 kuruş
      const completed = poRepo.receivePurchaseOrderItems({
        organizationId: orgId,
        purchaseOrderId: createdPo.order.id,
        lines: [{ purchaseOrderItemId: poItemId, receivedQuantityMilli: 5_000, unitCostMinor: 2000 }],
      });
      expect(completed.order.status).toBe('received');
      expect(inventoryRepo.getBalance(orgId, tea.id)?.currentStockMilli).toBe(20_000);
      expect(supplierRepo.getSupplierDebtSummary(orgId, supplierA.id).remainingDebtMinor).toBe(
        20_000,
      );

      // Purchase price history recorded
      const priceHistory = supplierRepo.listPriceHistoryForProduct(orgId, tea.id, 10);
      expect(priceHistory.length).toBe(2);
      expect(priceHistory[0]?.unitCostMinor).toBe(2000);

      // Record supplier payment of 75,00 TL (7500 kuruş) -> remaining debt 12,500 kuruş
      supplierRepo.recordSupplierPayment({
        organizationId: orgId,
        supplierId: supplierA.id,
        purchaseOrderId: createdPo.order.id,
        amountMinor: 7500,
        method: 'bank_transfer',
        note: 'Kısmi havale',
      });
      const debtAfterPay = supplierRepo.getSupplierDebtSummary(orgId, supplierA.id);
      expect(debtAfterPay).toEqual({
        totalReceivedMinor: 20_000,
        totalPaidMinor: 7500,
        remainingDebtMinor: 12_500,
      });

      // Price comparison across supplierA (2000) and supplierB (1850)
      supplierRepo.upsertProductSupplier({
        organizationId: orgId,
        productId: tea.id,
        supplierId: supplierB.id,
        lastPurchasePriceMinor: 1850,
        isPreferred: true,
      });

      const links = supplierRepo.listProductSuppliersForProduct(orgId, tea.id);
      const comparison = compareSupplierPricesForProduct(links, {
        [supplierA.id]: supplierA.name,
        [supplierB.id]: supplierB.name,
      });
      expect(comparison[0]?.supplierId).toBe(supplierB.id);
      expect(comparison[0]?.isLowestPrice).toBe(true);
      expect(comparison[1]?.isLowestPrice).toBe(false);

      // Reorder suggestion on a critical-stock product (stock 2 <= min 5 => suggest 8 packs from cheapest supplierB)
      const oliveOil = productRepo.create({
        organizationId: orgId,
        categoryId: null,
        name: 'Zeytinyağı 1L',
        barcode: null,
        sku: 'ZEY-1',
        purchasePriceMinor: 12_000,
        salePriceMinor: 16_000,
        vatRatePercent: 1,
        unit: 'piece',
        minStockMilli: 5_000,
      });
      inventoryRepo.recordMovement({
        kind: 'stock_in',
        organizationId: orgId,
        productId: oliveOil.id,
        quantityMilli: 2_000,
        unitCostMinor: 12_000,
      });
      supplierRepo.upsertProductSupplier({
        organizationId: orgId,
        productId: oliveOil.id,
        supplierId: supplierB.id,
        lastPurchasePriceMinor: 11_500,
      });

      const suggestions = suggestReorderQuantities({
        products: [tea, oliveOil],
        balancesByProductId: inventoryRepo.listBalancesForOrganization(orgId),
        productSupplierLinks: supplierRepo.listAllProductSupplierLinks(orgId),
        supplierNamesById: {
          [supplierA.id]: supplierA.name,
          [supplierB.id]: supplierB.name,
        },
      });
      expect(suggestions.length).toBe(1);
      expect(suggestions[0]?.product.id).toBe(oliveOil.id);
      expect(suggestions[0]?.suggestedQuantityMilli).toBe(8_000);
      expect(suggestions[0]?.suggestedSupplierId).toBe(supplierB.id);
      expect(suggestions[0]?.suggestedUnitCostMinor).toBe(11_500);

      const outboxOps = outboxRepo
        .listReadyForOrganization(orgId, clock + 10_000, 50)
        .map((o) => o.operationType);
      expect(outboxOps).toContain('supplier.upsert');
      expect(outboxOps).toContain('purchase_order.create');
      expect(outboxOps).toContain('purchase_order.receive');
      expect(outboxOps).toContain('supplier.payment');
    } finally {
      handle.close();
    }
  });
});
