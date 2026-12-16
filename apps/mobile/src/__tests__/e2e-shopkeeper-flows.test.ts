import { type SupabaseClient } from '@supabase/supabase-js';
import { eq } from 'drizzle-orm';

import { buildLocalDeterministicReply, SupabaseAiGateway } from '@/features/ai';
import {
  formatMoneyInputLive,
  normalizeBarcode,
  parseMajorMoneyInput,
} from '@/features/catalog';
import { DrizzleProductRepository } from '@/features/catalog/infrastructure/drizzle-product-repository';
import { DrizzleCustomerRepository } from '@/features/finance/infrastructure/drizzle-customer-repository';
import { DrizzleFinanceRepository } from '@/features/finance/infrastructure/drizzle-finance-repository';
import { DrizzleInventoryRepository } from '@/features/inventory/infrastructure/drizzle-inventory-repository';
import { DrizzlePosRepository } from '@/features/pos/infrastructure/drizzle-pos-repository';
import { suggestReorderQuantities } from '@/features/suppliers';
import { DrizzlePurchaseOrderRepository } from '@/features/suppliers/infrastructure/drizzle-purchase-order-repository';
import { DrizzleSupplierRepository } from '@/features/suppliers/infrastructure/drizzle-supplier-repository';
import {
  DrizzleSyncOutboxRepository,
  SyncEngine,
  type SyncTransport,
} from '@/features/sync';
import { MILLI_PER_UNIT } from '@/shared/domain/quantity';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations, syncOutbox } from '@/shared/infrastructure/db/schema';

describe('Ortak Pre-Release End-to-End Shopkeeper Flows', () => {
  const orgId = '01950000-0000-7000-8000-000000000999';

  it('executes full catalog -> POS -> veresiye/tahsilat -> return -> supplier -> outbox -> Ortak Asistan flow with exact kuruş math', async () => {
    const handle = createInMemoryTestDatabase();
    const { sqlite, db } = handle;
    try {
      const migrationResult = await runStartupMigrations({ sqlite, db });
      expect(migrationResult.status).toBe('ready');

      let clock = new Date(2026, 11, 16, 10, 0, 0).getTime();
      const now = () => (clock += 100);

      db.insert(organizations)
        .values({
          id: orgId,
          name: 'Ortak Pilot Market',
          taxOffice: 'Kadıköy',
          taxNumber: '1234567890',
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
          createdAt: clock,
          updatedAt: clock,
        })
        .run();

      const productRepo = new DrizzleProductRepository(db, now);
      const inventoryRepo = new DrizzleInventoryRepository(db, now);
      const posRepo = new DrizzlePosRepository(db, now);
      const supplierRepo = new DrizzleSupplierRepository(db, now);
      const poRepo = new DrizzlePurchaseOrderRepository(db, now);
      const customerRepo = new DrizzleCustomerRepository(db, now);
      const financeRepo = new DrizzleFinanceRepository(db, now);
      const outboxRepo = new DrizzleSyncOutboxRepository(db);

      // 1. Ürün & Barkod Akışı (binlik ayraç, özel KDV %18, başlangıç stoğu, mükerrer barkod koruması)
      expect(formatMoneyInputLive('27000')).toBe('27.000');
      const purchaseMinor = parseMajorMoneyInput('100,00'); // 100,00 TL
      const saleMinor = parseMajorMoneyInput('118,00'); // 118,00 TL (%18 KDV -> 18,00 TL KDV)
      const normalizedBarcode = normalizeBarcode('8690000000012', 'ean13').canonical;

      const coffee = productRepo.create({
        organizationId: orgId,
        categoryId: null,
        name: 'Filtre Kahve 250g',
        barcode: normalizedBarcode,
        sku: 'FK-250',
        purchasePriceMinor: purchaseMinor,
        salePriceMinor: saleMinor,
        vatRatePercent: 18,
        unit: 'piece',
        minStockMilli: 3 * MILLI_PER_UNIT,
      });
      expect(coffee.vatRatePercent).toBe(18);

      // Başlangıç stoğu: 10 adet @ 100,00 TL
      inventoryRepo.recordMovement({
        kind: 'stock_in',
        organizationId: orgId,
        productId: coffee.id,
        quantityMilli: 10 * MILLI_PER_UNIT,
        unitCostMinor: purchaseMinor,
        note: 'Başlangıç stoğu',
      });

      // Mükerrer aktif barkod koruması
      expect(() =>
        productRepo.create({
          organizationId: orgId,
          categoryId: null,
          name: 'Başka Kahve',
          barcode: normalizedBarcode,
          sku: null,
          purchasePriceMinor: 5000,
          salePriceMinor: 7000,
          vatRatePercent: 18,
          unit: 'piece',
          minStockMilli: 0,
        }),
      ).toThrow();

      // Stoğu 0 (Tükendi) ikinci bir ürün tanımlayalım
      const outProduct = productRepo.create({
        organizationId: orgId,
        categoryId: null,
        name: 'Soda Limonlu',
        barcode: null,
        sku: 'SD-1',
        purchasePriceMinor: 500,
        salePriceMinor: 1000,
        vatRatePercent: 10,
        unit: 'piece',
        minStockMilli: 5 * MILLI_PER_UNIT,
      });

      // 2. Hızlı Satış (Nakit + Kart) ve İç Yüzde KDV
      const cashSale = posRepo.completeSale({
        organizationId: orgId,
        lines: [
          {
            productId: coffee.id,
            productName: coffee.name,
            barcode: coffee.barcode,
            unit: coffee.unit,
            vatRatePercent: coffee.vatRatePercent,
            quantityMilli: 2 * MILLI_PER_UNIT,
            unitPriceMinor: 11800,
            lineDiscountMinor: 0,
          },
        ],
        cartDiscountMinor: 0,
        paymentMethod: 'cash',
        payments: [{ method: 'cash', amountMinor: 23600 }],
        tenderedCashMinor: 25000,
      });
      expect(cashSale.sale.changeMinor).toBe(1400);

      // 3. Veresiye & Tahsilat Akışı (yeni müşteri adı -> otomatik kart -> kalem dökümü -> kısmi + tam tahsilat)
      const creditSale = posRepo.completeSale({
        organizationId: orgId,
        lines: [
          {
            productId: coffee.id,
            productName: coffee.name,
            barcode: coffee.barcode,
            unit: coffee.unit,
            vatRatePercent: coffee.vatRatePercent,
            quantityMilli: 3 * MILLI_PER_UNIT,
            unitPriceMinor: 11800,
            lineDiscountMinor: 0,
          },
        ],
        cartDiscountMinor: 0,
        paymentMethod: 'credit',
        payments: [{ method: 'credit', amountMinor: 35400 }],
        customerName: 'Mehmet Öz',
        customerPhone: '05321112233',
      });
      const customerId = creditSale.sale.customerId!;
      expect(customerId).toBeTruthy();

      const ledgerBeforePay = customerRepo.getCustomerLedger(orgId, customerId);
      expect(ledgerBeforePay).toHaveLength(1);
      expect(ledgerBeforePay[0]?.kind).toBe('credit_sale');
      if (ledgerBeforePay[0]?.kind === 'credit_sale') {
        expect(ledgerBeforePay[0].items[0]?.productName).toBe('Filtre Kahve 250g');
        expect(ledgerBeforePay[0].items[0]?.quantityMilli).toBe(3000);
      }

      // Kısmi tahsilat: 154,00 TL nakit -> kalan 200,00 TL
      customerRepo.recordCollection({
        organizationId: orgId,
        customerId,
        amountMinor: 15400,
        method: 'cash',
      });
      expect(financeRepo.getDashboardSnapshot(orgId).totalReceivablesMinor).toBe(20000);
      expect(financeRepo.getDashboardSnapshot(orgId).cashRegisterNetMinor).toBe(23600 + 15400);

      // 4. Satış İadesi (Immutability): Nakit satıştan 1 adet iade -> orijinal satır korunur, stok 5'ten 6'ya çıkar
      const cashItemId = cashSale.items[0]!.id;
      const returnedSale = posRepo.returnSaleItems({
        organizationId: orgId,
        saleId: cashSale.sale.id,
        lines: [{ saleItemId: cashItemId, returnQuantityMilli: 1 * MILLI_PER_UNIT }],
      });
      expect(returnedSale.sale.status).toBe('partially_returned');
      expect(inventoryRepo.getBalance(orgId, coffee.id)?.currentStockMilli).toBe(6 * MILLI_PER_UNIT);

      // Net satış = 4 adet * 118,00 = 472,00 TL (47200 minor) -> Hesaplanan KDV = 4 * 18,00 = 72,00 TL (7200)
      const report = financeRepo.getReportsSnapshot(orgId, 'daily');
      expect(report.metrics.netRevenueMinor).toBe(47200);
      expect(report.metrics.cogsMinor).toBe(40000);
      expect(report.metrics.grossProfitMinor).toBe(7200);
      expect(report.vatSummary.outputVatMinor).toBe(7200);

      // 5. Tedarikçi Mal Kabul & Kritik/Biten Stoklar
      const supplier = supplierRepo.createSupplier({
        organizationId: orgId,
        name: 'Anadolu Tedarik',
      });
      const po = poRepo.createPurchaseOrder({
        organizationId: orgId,
        supplierId: supplier.id,
        items: [
          {
            productId: coffee.id,
            orderedQuantityMilli: 5 * MILLI_PER_UNIT,
            unitCostMinor: 10000,
          },
        ],
      });
      poRepo.receivePurchaseOrderItems({
        organizationId: orgId,
        purchaseOrderId: po.order.id,
        lines: [
          {
            purchaseOrderItemId: po.items[0]!.id,
            receivedQuantityMilli: 5 * MILLI_PER_UNIT,
            unitCostMinor: 10000,
          },
        ],
      });
      expect(financeRepo.getDashboardSnapshot(orgId).totalSupplierDebtMinor).toBe(50000);

      // outProduct (0 stok) kritik önerilerde görünmeli
      const reorderSuggestions = suggestReorderQuantities({
        products: productRepo.list(orgId),
        balancesByProductId: inventoryRepo.listBalancesForOrganization(orgId),
        productSupplierLinks: supplierRepo.listAllProductSupplierLinks(orgId),
        supplierNamesById: { [supplier.id]: supplier.name },
      });
      expect(reorderSuggestions.some((s) => s.product.id === outProduct.id)).toBe(true);

      // 6. Çevrimdışı Outbox & SyncEngine Idempotency
      const pendingBeforeSync = db
        .select()
        .from(syncOutbox)
        .where(eq(syncOutbox.organizationId, orgId))
        .all();
      expect(pendingBeforeSync.length).toBeGreaterThanOrEqual(6);

      const sentOpIds = new Set<string>();
      const mockTransport: SyncTransport = {
        pushOperation: async (row) => {
          if (sentOpIds.has(row.operationId)) {
            return { kind: 'already_processed' };
          }
          sentOpIds.add(row.operationId);
          return { kind: 'applied' };
        },
      };
      const syncEngine = new SyncEngine({ outboxRepo, transport: mockTransport, now });
      const syncSummary = await syncEngine.syncOrganization(orgId);
      expect(syncSummary.syncedCount).toBe(pendingBeforeSync.length);
      expect(syncSummary.failedCount).toBe(0);

      // 7. Ortak Asistan Yerel Fallback
      const failingClient = {
        auth: { getSession: async () => ({ data: { session: { access_token: 'jwt' } } }) },
        functions: {
          invoke: async () => ({
            data: null,
            error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code' },
          }),
        },
      } as unknown as SupabaseClient;

      const aiGateway = new SupabaseAiGateway(failingClient, (input) =>
        buildLocalDeterministicReply(input.organizationId, input.question, {
          financeRepository: financeRepo,
          customerRepository: customerRepo,
          productRepository: productRepo,
          inventoryRepository: inventoryRepo,
          supplierRepository: supplierRepo,
        }),
      );

      const aiReply = await aiGateway.askQuestion({
        organizationId: orgId,
        question: 'Bugün ne kadar kazandım?',
      });
      expect(aiReply.isLocalFallback).toBe(true);
      expect(aiReply.answer).toContain('472,00 ₺');
    } finally {
      handle.close();
    }
  });
});
