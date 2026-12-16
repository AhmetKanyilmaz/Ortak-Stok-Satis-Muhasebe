import { eq } from 'drizzle-orm';

import { DrizzleProductRepository } from '@/features/catalog/infrastructure/drizzle-product-repository';
import { extractInclusiveVatMinor } from '@/features/finance/domain/analytics';
import { DrizzleCustomerRepository } from '@/features/finance/infrastructure/drizzle-customer-repository';
import { DrizzleFinanceRepository } from '@/features/finance/infrastructure/drizzle-finance-repository';
import { DrizzleInventoryRepository } from '@/features/inventory/infrastructure/drizzle-inventory-repository';
import { DrizzlePosRepository } from '@/features/pos/infrastructure/drizzle-pos-repository';
import { DrizzleSupplierRepository } from '@/features/suppliers/infrastructure/drizzle-supplier-repository';
import { DrizzlePurchaseOrderRepository } from '@/features/suppliers/infrastructure/drizzle-purchase-order-repository';
import { MILLI_PER_UNIT } from '@/shared/domain/quantity';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations, syncOutbox } from '@/shared/infrastructure/db/schema';

describe('FT-07 Finance, Receivables & Reporting', () => {
  const orgId = '01950000-0000-7000-8000-000000000701';

  async function setupContext(fixedNowMs: number) {
    const { sqlite, db } = createInMemoryTestDatabase();
    const res = await runStartupMigrations({ sqlite, db });
    expect(res.status).toBe('ready');

    db.insert(organizations)
      .values({
        id: orgId,
        name: 'Finans Test İşletmesi',
        taxOffice: null,
        taxNumber: null,
        currency: 'TRY',
        timezone: 'Europe/Istanbul',
        createdAt: fixedNowMs,
        updatedAt: fixedNowMs,
      })
      .run();

    const clock = () => fixedNowMs;
    return {
      db,
      productRepo: new DrizzleProductRepository(db, clock),
      inventoryRepo: new DrizzleInventoryRepository(db, clock),
      posRepo: new DrizzlePosRepository(db, clock),
      supplierRepo: new DrizzleSupplierRepository(db, clock),
      poRepo: new DrizzlePurchaseOrderRepository(db, clock),
      customerRepo: new DrizzleCustomerRepository(db, clock),
      financeRepo: new DrizzleFinanceRepository(db, clock),
    };
  }

  it('computes gross profit from immutable sale cost snapshot, net result after expenses, cash register balance, and customer receivables', async () => {
    const nowMs = new Date(2026, 11, 15, 14, 0, 0).getTime();
    const ctx = await setupContext(nowMs);

    const tea = ctx.productRepo.create({
      organizationId: orgId,
      categoryId: null,
      name: 'Rize Çayı 1 Kg',
      barcode: '8690000000012',
      sku: 'CAY-1',
      purchasePriceMinor: 10000,
      salePriceMinor: 15000,
      vatRatePercent: 1,
      unit: 'piece',
      minStockMilli: 3 * MILLI_PER_UNIT,
    });

    // 10 units @ 100.00 TRY cost
    ctx.inventoryRepo.recordMovement({
      kind: 'stock_in',
      organizationId: orgId,
      productId: tea.id,
      quantityMilli: 10 * MILLI_PER_UNIT,
      unitCostMinor: 10000,
    });

    // Customer card for credit sales
    const customer = ctx.customerRepo.saveCustomer({
      organizationId: orgId,
      name: 'Mehmet Yılmaz',
      phone: '05321112233',
    });

    // Sale 1: 2 units cash @ 150.00 TRY = 300.00 TRY (COGS = 200.00, gross profit = 100.00)
    ctx.posRepo.completeSale({
      organizationId: orgId,
      lines: [
        {
          productId: tea.id,
          productName: tea.name,
          barcode: tea.barcode,
          unit: tea.unit,
          vatRatePercent: tea.vatRatePercent,
          quantityMilli: 2 * MILLI_PER_UNIT,
          unitPriceMinor: 15000,
          lineDiscountMinor: 0,
        },
      ],
      cartDiscountMinor: 0,
      paymentMethod: 'cash',
      payments: [{ method: 'cash', amountMinor: 30000 }],
    });

    // Later purchase at higher cost: 10 units @ 200.00 TRY
    // Must NOT alter historical gross profit of Sale 1!
    ctx.inventoryRepo.recordMovement({
      kind: 'stock_in',
      organizationId: orgId,
      productId: tea.id,
      quantityMilli: 10 * MILLI_PER_UNIT,
      unitCostMinor: 20000,
    });

    // Sale 2: 1 unit credit (veresiye) @ 150.00 TRY linked to customer
    // Snapshot cost at Sale 2 = (8*10000 + 10*20000)/18 = 280000/18 = 15556 minor
    ctx.posRepo.completeSale({
      organizationId: orgId,
      lines: [
        {
          productId: tea.id,
          productName: tea.name,
          barcode: tea.barcode,
          unit: tea.unit,
          vatRatePercent: tea.vatRatePercent,
          quantityMilli: 1 * MILLI_PER_UNIT,
          unitPriceMinor: 15000,
          lineDiscountMinor: 0,
        },
      ],
      cartDiscountMinor: 0,
      paymentMethod: 'credit',
      payments: [{ method: 'credit', amountMinor: 15000 }],
      customerId: customer.id,
      customerName: customer.name,
    });

    // Partial cash collection from customer: 50.00 TRY
    ctx.customerRepo.recordCollection({
      organizationId: orgId,
      customerId: customer.id,
      amountMinor: 5000,
      method: 'cash',
      note: 'Kısmi tahsilat',
    });

    // Cash operating expense: 40.00 TRY + Cash other income: 20.00 TRY
    ctx.financeRepo.recordEntry({
      organizationId: orgId,
      entryType: 'expense',
      category: 'Fatura',
      amountMinor: 4000,
      method: 'cash',
    });
    ctx.financeRepo.recordEntry({
      organizationId: orgId,
      entryType: 'income',
      category: 'Ek Gelir',
      amountMinor: 2000,
      method: 'cash',
    });

    // Cash supplier payment: 100.00 TRY
    const supplier = ctx.supplierRepo.createSupplier({
      organizationId: orgId,
      name: 'Karadeniz Toptan',
    });
    ctx.supplierRepo.recordSupplierPayment({
      organizationId: orgId,
      supplierId: supplier.id,
      amountMinor: 10000,
      method: 'cash',
    });

    const customerBalance = ctx.customerRepo.getCustomerWithBalance(orgId, customer.id);
    expect(customerBalance?.creditSalesMinor).toBe(15000);
    expect(customerBalance?.collectionsMinor).toBe(5000);
    expect(customerBalance?.balanceMinor).toBe(10000);

    const report = ctx.financeRepo.getReportsSnapshot(orgId, 'daily');
    expect(report.metrics.saleCount).toBe(2);
    expect(report.metrics.netRevenueMinor).toBe(45000);
    // COGS = 20000 (Sale 1) + 15556 (Sale 2) = 35556
    expect(report.metrics.cogsMinor).toBe(35556);
    expect(report.metrics.grossProfitMinor).toBe(45000 - 35556); // 9444
    expect(report.metrics.otherIncomeMinor).toBe(2000);
    expect(report.metrics.operatingExpenseMinor).toBe(4000);
    // Net operating result = 9444 + 2000 - 4000 = 7444
    expect(report.metrics.netOperatingResultMinor).toBe(7444);

    // Cash register: +30000 (cash sale) +5000 (cash collection) +2000 (cash income) -4000 (cash expense) -10000 (supplier cash) = 23000
    expect(report.cashRegister.netCashBalanceMinor).toBe(23000);
    expect(report.totalReceivablesMinor).toBe(10000);

    // Outbox check for finance.entry, customer.upsert, customer.collection
    const outboxRows = ctx.db
      .select()
      .from(syncOutbox)
      .where(eq(syncOutbox.organizationId, orgId))
      .all();
    const opTypes = outboxRows.map((r) => r.operationType);
    expect(opTypes).toContain('customer.upsert');
    expect(opTypes).toContain('customer.collection');
    expect(opTypes).toContain('finance.entry');
  });

  it('extracts Turkish inclusive VAT accurately for %0, %1, %10, %20, and %18', () => {
    expect(extractInclusiveVatMinor(10000, 0)).toBe(0);
    expect(extractInclusiveVatMinor(10100, 1)).toBe(100); // 101,00 TL @ %1 -> 1,00 TL
    expect(extractInclusiveVatMinor(11000, 10)).toBe(1000); // 110,00 TL @ %10 -> 10,00 TL
    expect(extractInclusiveVatMinor(12000, 20)).toBe(2000); // 120,00 TL @ %20 -> 20,00 TL
    expect(extractInclusiveVatMinor(11800, 18)).toBe(1800); // 118,00 TL @ %18 -> 18,00 TL
    expect(extractInclusiveVatMinor(0, 20)).toBe(0);
    expect(extractInclusiveVatMinor(-500, 20)).toBe(0);
  });

  it('computes Devreden KDV, Ödenecek KDV, and deducts returned sale items from output VAT', async () => {
    const nowMs = new Date(2026, 11, 16, 11, 0, 0).getTime();
    const ctx = await setupContext(nowMs);

    const gadget = ctx.productRepo.create({
      organizationId: orgId,
      categoryId: null,
      name: 'Elektronik Aksesuar',
      barcode: null,
      sku: 'ELK-1',
      purchasePriceMinor: 12000, // 120,00 TL (%20 KDV -> 20,00 TL)
      salePriceMinor: 24000, // 240,00 TL (%20 KDV -> 40,00 TL)
      vatRatePercent: 20,
      unit: 'piece',
      minStockMilli: 1000,
    });

    // Stock in 5 units @ 120,00 TL = 600,00 TL -> input VAT = 100,00 TL (10000 minor)
    ctx.inventoryRepo.recordMovement({
      kind: 'stock_in',
      organizationId: orgId,
      productId: gadget.id,
      quantityMilli: 5 * MILLI_PER_UNIT,
      unitCostMinor: 12000,
    });

    // Sell 1 unit @ 240,00 TL -> output VAT = 40,00 TL (4000 minor) => Devreden KDV = 60,00 TL (-6000)
    const sale1 = ctx.posRepo.completeSale({
      organizationId: orgId,
      lines: [
        {
          productId: gadget.id,
          productName: gadget.name,
          barcode: null,
          unit: gadget.unit,
          vatRatePercent: gadget.vatRatePercent,
          quantityMilli: 1 * MILLI_PER_UNIT,
          unitPriceMinor: 24000,
          lineDiscountMinor: 0,
        },
      ],
      cartDiscountMinor: 0,
      paymentMethod: 'cash',
      payments: [{ method: 'cash', amountMinor: 24000 }],
    });

    const devredenReport = ctx.financeRepo.getReportsSnapshot(orgId, 'daily');
    expect(devredenReport.vatSummary.outputVatMinor).toBe(4000);
    expect(devredenReport.vatSummary.inputVatMinor).toBe(10000);
    expect(devredenReport.vatSummary.netVatMinor).toBe(-6000);

    // Sell 3 more units @ 240,00 TL = 720,00 TL (output VAT +120,00 TL -> total 160,00 TL)
    const sale2 = ctx.posRepo.completeSale({
      organizationId: orgId,
      lines: [
        {
          productId: gadget.id,
          productName: gadget.name,
          barcode: null,
          unit: gadget.unit,
          vatRatePercent: gadget.vatRatePercent,
          quantityMilli: 3 * MILLI_PER_UNIT,
          unitPriceMinor: 24000,
          lineDiscountMinor: 0,
        },
      ],
      cartDiscountMinor: 0,
      paymentMethod: 'card',
      payments: [{ method: 'card', amountMinor: 72000 }],
    });

    const odenecekReport = ctx.financeRepo.getReportsSnapshot(orgId, 'daily');
    expect(odenecekReport.vatSummary.outputVatMinor).toBe(16000);
    expect(odenecekReport.vatSummary.inputVatMinor).toBe(10000);
    expect(odenecekReport.vatSummary.netVatMinor).toBe(6000);

    // Return 1 unit from sale2 -> output VAT drops by 40,00 TL to 120,00 TL (net = +20,00 TL)
    const sale2ItemId = sale2.items[0]?.id;
    expect(sale2ItemId).toBeDefined();
    ctx.posRepo.returnSaleItems({
      organizationId: orgId,
      saleId: sale2.sale.id,
      lines: [{ saleItemId: sale2ItemId!, returnQuantityMilli: 1 * MILLI_PER_UNIT }],
    });
    expect(sale1.sale.id).toBeDefined();

    const afterReturnReport = ctx.financeRepo.getReportsSnapshot(orgId, 'daily');
    expect(afterReturnReport.vatSummary.outputVatMinor).toBe(12000);
    expect(afterReturnReport.vatSummary.inputVatMinor).toBe(10000);
    expect(afterReturnReport.vatSummary.netVatMinor).toBe(2000);
    expect(afterReturnReport.vatSummary.breakdown).toEqual([
      { vatRatePercent: 20, outputVatMinor: 12000, inputVatMinor: 10000 },
    ]);
  });

  it('auto-creates customer card on credit sale with typed name and shows owed balance in list and dashboard', async () => {
    const nowMs = new Date(2026, 11, 16, 14, 40, 0).getTime();
    const ctx = await setupContext(nowMs);

    const bread = ctx.productRepo.create({
      organizationId: orgId,
      categoryId: null,
      name: 'Köy Ekmeği',
      barcode: null,
      sku: 'EKM-1',
      purchasePriceMinor: 1000,
      salePriceMinor: 2500,
      vatRatePercent: 1,
      unit: 'piece',
      minStockMilli: 1000,
    });

    ctx.inventoryRepo.recordMovement({
      kind: 'stock_in',
      organizationId: orgId,
      productId: bread.id,
      quantityMilli: 10 * MILLI_PER_UNIT,
      unitCostMinor: 1000,
    });

    const saleDetail = ctx.posRepo.completeSale({
      organizationId: orgId,
      lines: [
        {
          productId: bread.id,
          productName: bread.name,
          barcode: null,
          unit: bread.unit,
          vatRatePercent: bread.vatRatePercent,
          quantityMilli: 4 * MILLI_PER_UNIT,
          unitPriceMinor: 2500,
          lineDiscountMinor: 0,
        },
      ],
      cartDiscountMinor: 0,
      paymentMethod: 'credit',
      payments: [{ method: 'credit', amountMinor: 10000 }],
      customerName: 'Ayşe Kaya',
      customerPhone: '05331234567',
    });

    expect(saleDetail.sale.customerId).toBeTruthy();
    expect(saleDetail.sale.customerName).toBe('Ayşe Kaya');

    const customersList = ctx.customerRepo.listCustomersWithBalances(orgId);
    expect(customersList).toHaveLength(1);
    expect(customersList[0]?.customer.name).toBe('Ayşe Kaya');
    expect(customersList[0]?.customer.phone).toBe('05331234567');
    expect(customersList[0]?.balanceMinor).toBe(10000);

    const dashboard = ctx.financeRepo.getDashboardSnapshot(orgId);
    expect(dashboard.totalReceivablesMinor).toBe(10000);
  });

  it('returns itemized sale_items and collections in chronological customer veresiye ledger', async () => {
    const nowMs = new Date(2026, 11, 16, 15, 0, 0).getTime();
    const ctx = await setupContext(nowMs);

    const water = ctx.productRepo.create({
      organizationId: orgId,
      categoryId: null,
      name: 'Serinoba Maden Suyu Limonlu',
      barcode: null,
      sku: 'SU-1',
      purchasePriceMinor: 600,
      salePriceMinor: 1000,
      vatRatePercent: 10,
      unit: 'piece',
      minStockMilli: 1000,
    });
    const biscuit = ctx.productRepo.create({
      organizationId: orgId,
      categoryId: null,
      name: 'Kakaolu Bisküvi',
      barcode: null,
      sku: 'BSK-2',
      purchasePriceMinor: 1200,
      salePriceMinor: 2000,
      vatRatePercent: 10,
      unit: 'pack',
      minStockMilli: 1000,
    });

    ctx.inventoryRepo.recordMovement({
      kind: 'stock_in',
      organizationId: orgId,
      productId: water.id,
      quantityMilli: 10 * MILLI_PER_UNIT,
      unitCostMinor: 600,
    });
    ctx.inventoryRepo.recordMovement({
      kind: 'stock_in',
      organizationId: orgId,
      productId: biscuit.id,
      quantityMilli: 10 * MILLI_PER_UNIT,
      unitCostMinor: 1200,
    });

    const saleDetail = ctx.posRepo.completeSale({
      organizationId: orgId,
      lines: [
        {
          productId: water.id,
          productName: water.name,
          barcode: null,
          unit: water.unit,
          vatRatePercent: water.vatRatePercent,
          quantityMilli: 2 * MILLI_PER_UNIT,
          unitPriceMinor: 1000,
          lineDiscountMinor: 0,
        },
        {
          productId: biscuit.id,
          productName: biscuit.name,
          barcode: null,
          unit: biscuit.unit,
          vatRatePercent: biscuit.vatRatePercent,
          quantityMilli: 1 * MILLI_PER_UNIT,
          unitPriceMinor: 2000,
          lineDiscountMinor: 0,
        },
      ],
      cartDiscountMinor: 0,
      paymentMethod: 'credit',
      payments: [{ method: 'credit', amountMinor: 4000 }],
      customerName: 'Hasan Demir',
    });

    const customerId = saleDetail.sale.customerId!;
    ctx.customerRepo.recordCollection({
      organizationId: orgId,
      customerId,
      amountMinor: 1500,
      method: 'cash',
      collectedAt: nowMs + 60_000,
    });

    const list = ctx.customerRepo.listCustomersWithBalances(orgId);
    expect(list[0]?.lastCreditItemsPreview).toContain('Serinoba Maden Suyu Limonlu');
    expect(list[0]?.lastCreditItemsPreview).toContain('Kakaolu Bisküvi');

    const ledger = ctx.customerRepo.getCustomerLedger(orgId, customerId);
    expect(ledger).toHaveLength(2);
    expect(ledger[0]?.kind).toBe('collection');
    expect(ledger[1]?.kind).toBe('credit_sale');
    if (ledger[1]?.kind === 'credit_sale') {
      expect(ledger[1].creditAmountMinor).toBe(4000);
      expect(ledger[1].items).toHaveLength(2);
      expect(ledger[1].items[0]).toMatchObject({
        productName: 'Serinoba Maden Suyu Limonlu',
        quantityMilli: 2000,
        unitPriceMinor: 1000,
        lineTotalMinor: 2000,
      });
      expect(ledger[1].items[1]).toMatchObject({
        productName: 'Kakaolu Bisküvi',
        quantityMilli: 1000,
        unitPriceMinor: 2000,
        lineTotalMinor: 2000,
      });
    }
  });
});
