import { and, desc, eq } from 'drizzle-orm';

import {
  computeCashRegisterSummary,
  computeInventoryValuationAndCriticalCount,
  computePaymentBreakdown,
  computePeriodMetrics,
  computeTopSellingProducts,
  computeVatSummary,
  type AnalyticsInventoryBalanceRow,
  type AnalyticsSaleItemRow,
  type AnalyticsSalePaymentRow,
  type AnalyticsSaleRow,
  type AnalyticsStockInRow,
  type AnalyticsSupplierPaymentRow,
} from '@/features/finance/domain/analytics';
import {
  type CustomerCollectionRecord,
  type DashboardSnapshot,
  type FinanceEntryRecord,
  type ReportPeriod,
  type ReportsSnapshot,
} from '@/features/finance/domain/entities';
import {
  type FinanceRepository,
  type RecordFinanceEntryInput,
} from '@/features/finance/domain/ports';
import { computeSupplierDebtBalance } from '@/features/suppliers/domain/analytics';
import { createUuidV7 } from '@/shared/domain/ids';
import { addMinor, type MinorUnits, subtractMinor } from '@/shared/domain/money';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import {
  customerCollections,
  financeEntries,
  inventoryBalances,
  products,
  purchaseOrderItems,
  purchaseOrders,
  saleItems,
  salePayments,
  sales,
  stockMovements,
  supplierPayments,
  syncOutbox,
} from '@/shared/infrastructure/db/schema';

function mapFinanceEntry(row: typeof financeEntries.$inferSelect): FinanceEntryRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    entryType: row.entryType,
    category: row.category,
    amountMinor: row.amountMinor,
    method: row.method,
    note: row.note,
    occurredAt: row.occurredAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

function mapCollection(row: typeof customerCollections.$inferSelect): CustomerCollectionRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    customerId: row.customerId,
    saleId: row.saleId,
    amountMinor: row.amountMinor,
    method: row.method,
    note: row.note,
    collectedAt: row.collectedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

export class DrizzleFinanceRepository implements FinanceRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  recordEntry(input: RecordFinanceEntryInput): FinanceEntryRecord {
    const trimmedCategory = input.category.trim();
    if (!trimmedCategory) {
      throw new Error('Kategori boş bırakılamaz.');
    }
    if (input.amountMinor <= 0) {
      throw new Error('Tutar sıfırdan büyük olmalıdır.');
    }

    const nowMs = this.now();
    const occurredAt = input.occurredAt ?? nowMs;
    const entryId = createUuidV7(nowMs);

    const record: FinanceEntryRecord = {
      id: entryId,
      organizationId: input.organizationId,
      entryType: input.entryType,
      category: trimmedCategory,
      amountMinor: input.amountMinor,
      method: input.method,
      note: input.note?.trim() || null,
      occurredAt,
      createdBy: input.createdBy ?? null,
      createdAt: nowMs,
    };

    this.db.transaction((tx) => {
      tx.insert(financeEntries).values(record).run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'finance_entry',
          aggregateId: entryId,
          operationType: 'finance.entry',
          payloadJson: JSON.stringify(record),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();
    });

    return record;
  }

  listEntries(organizationId: string, limit = 100): FinanceEntryRecord[] {
    return this.db
      .select()
      .from(financeEntries)
      .where(eq(financeEntries.organizationId, organizationId))
      .orderBy(desc(financeEntries.occurredAt))
      .limit(limit)
      .all()
      .map(mapFinanceEntry);
  }

  getDashboardSnapshot(organizationId: string): DashboardSnapshot {
    const snapshot = this.getReportsSnapshot(organizationId, 'daily');
    return {
      todayRevenueMinor: snapshot.metrics.netRevenueMinor,
      todayGrossProfitMinor: snapshot.metrics.grossProfitMinor,
      todaySaleCount: snapshot.metrics.saleCount,
      criticalStockCount: snapshot.criticalStockCount,
      totalInventoryValuationMinor: snapshot.totalInventoryValuationMinor,
      totalReceivablesMinor: snapshot.totalReceivablesMinor,
      totalSupplierDebtMinor: snapshot.totalSupplierDebtMinor,
      cashRegisterNetMinor: snapshot.cashRegister.netCashBalanceMinor,
    };
  }

  getReportsSnapshot(organizationId: string, period: ReportPeriod): ReportsSnapshot {
    const nowMs = this.now();

    const saleRows: AnalyticsSaleRow[] = this.db
      .select({
        id: sales.id,
        status: sales.status,
        totalMinor: sales.totalMinor,
        paymentMethod: sales.paymentMethod,
        customerId: sales.customerId,
        createdAt: sales.createdAt,
      })
      .from(sales)
      .where(eq(sales.organizationId, organizationId))
      .all();

    const saleItemRows: AnalyticsSaleItemRow[] = this.db
      .select({
        saleId: saleItems.saleId,
        productId: saleItems.productId,
        productNameSnapshot: saleItems.productNameSnapshot,
        quantityMilli: saleItems.quantityMilli,
        returnedQuantityMilli: saleItems.returnedQuantityMilli,
        unitPriceMinor: saleItems.unitPriceMinor,
        unitCostSnapshotMinor: saleItems.unitCostSnapshotMinor,
        discountMinor: saleItems.discountMinor,
        lineTotalMinor: saleItems.lineTotalMinor,
        vatRatePercent: saleItems.vatRatePercent,
      })
      .from(saleItems)
      .where(eq(saleItems.organizationId, organizationId))
      .all();

    const allProductVatRows = this.db
      .select({
        id: products.id,
        vatRatePercent: products.vatRatePercent,
      })
      .from(products)
      .where(eq(products.organizationId, organizationId))
      .all();
    const productVatMap = new Map(allProductVatRows.map((p) => [p.id, p.vatRatePercent]));

    const stockInRows: AnalyticsStockInRow[] = this.db
      .select({
        productId: stockMovements.productId,
        quantityDeltaMilli: stockMovements.quantityDeltaMilli,
        unitCostMinor: stockMovements.unitCostMinor,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.organizationId, organizationId),
          eq(stockMovements.movementType, 'stock_in'),
        ),
      )
      .all()
      .map((row) => ({
        ...row,
        vatRatePercent: productVatMap.get(row.productId) ?? 20,
      }));

    const paymentRows: AnalyticsSalePaymentRow[] = this.db
      .select({
        saleId: salePayments.saleId,
        method: salePayments.method,
        amountMinor: salePayments.amountMinor,
      })
      .from(salePayments)
      .where(eq(salePayments.organizationId, organizationId))
      .all();

    const entryRows = this.db
      .select()
      .from(financeEntries)
      .where(eq(financeEntries.organizationId, organizationId))
      .all()
      .map(mapFinanceEntry);

    const collectionRows = this.db
      .select()
      .from(customerCollections)
      .where(eq(customerCollections.organizationId, organizationId))
      .all()
      .map(mapCollection);

    const supplierPaymentRows: AnalyticsSupplierPaymentRow[] = this.db
      .select({
        amountMinor: supplierPayments.amountMinor,
        method: supplierPayments.method,
        paidAt: supplierPayments.paidAt,
      })
      .from(supplierPayments)
      .where(eq(supplierPayments.organizationId, organizationId))
      .all();

    const metrics = computePeriodMetrics({
      period,
      nowMs,
      sales: saleRows,
      saleItems: saleItemRows,
      financeEntries: entryRows,
    });

    const paymentBreakdown = computePaymentBreakdown({
      startMs: metrics.startMs,
      endMs: metrics.endMs,
      sales: saleRows,
      payments: paymentRows,
    });

    const cashRegister = computeCashRegisterSummary({
      payments: paymentRows,
      collections: collectionRows,
      financeEntries: entryRows,
      supplierPayments: supplierPaymentRows,
    });

    const topProducts = computeTopSellingProducts({
      startMs: metrics.startMs,
      endMs: metrics.endMs,
      sales: saleRows,
      saleItems: saleItemRows,
      limit: 5,
    });

    const productRows = this.db
      .select({
        id: products.id,
        minStockMilli: products.minStockMilli,
        isArchived: products.isArchived,
      })
      .from(products)
      .where(and(eq(products.organizationId, organizationId), eq(products.isArchived, false)))
      .all();

    const balanceRows = this.db
      .select({
        productId: inventoryBalances.productId,
        currentStockMilli: inventoryBalances.currentStockMilli,
        avgCostMinor: inventoryBalances.avgCostMinor,
      })
      .from(inventoryBalances)
      .where(eq(inventoryBalances.organizationId, organizationId))
      .all();

    const balanceMap = new Map(balanceRows.map((b) => [b.productId, b]));
    const analyticsBalances: AnalyticsInventoryBalanceRow[] = productRows.map((p) => {
      const bal = balanceMap.get(p.id);
      return {
        productId: p.id,
        currentStockMilli: bal?.currentStockMilli ?? 0,
        avgCostMinor: bal?.avgCostMinor ?? 0,
        minStockMilli: p.minStockMilli,
      };
    });

    const { totalValuationMinor, criticalStockCount } =
      computeInventoryValuationAndCriticalCount(analyticsBalances);

    const poRows = this.db
      .select({
        id: purchaseOrders.id,
        status: purchaseOrders.status,
      })
      .from(purchaseOrders)
      .where(eq(purchaseOrders.organizationId, organizationId))
      .all();

    const poStatusMap = new Map(poRows.map((po) => [po.id, po.status]));
    const poItemRows = this.db
      .select({
        purchaseOrderId: purchaseOrderItems.purchaseOrderId,
        receivedQuantityMilli: purchaseOrderItems.receivedQuantityMilli,
        unitCostMinor: purchaseOrderItems.unitCostMinor,
      })
      .from(purchaseOrderItems)
      .where(eq(purchaseOrderItems.organizationId, organizationId))
      .all();

    const activeReceivedItems = poItemRows.filter((item) => {
      const status = poStatusMap.get(item.purchaseOrderId);
      return status !== 'cancelled';
    });

    const supplierDebt = computeSupplierDebtBalance({
      receivedItems: activeReceivedItems,
      payments: supplierPaymentRows.map((p) => ({ amountMinor: p.amountMinor })),
    });

    let totalCreditMinor: MinorUnits = 0;
    for (const p of paymentRows) {
      if (p.method === 'credit') {
        totalCreditMinor = addMinor(totalCreditMinor, p.amountMinor);
      }
    }
    let totalCollectionsMinor: MinorUnits = 0;
    for (const c of collectionRows) {
      totalCollectionsMinor = addMinor(totalCollectionsMinor, c.amountMinor);
    }

    const vatSummary = computeVatSummary({
      startMs: metrics.startMs,
      endMs: metrics.endMs,
      sales: saleRows,
      saleItems: saleItemRows,
      stockInMovements: stockInRows,
    });

    return {
      metrics,
      paymentBreakdown,
      cashRegister,
      topProducts,
      totalInventoryValuationMinor: totalValuationMinor,
      criticalStockCount,
      totalSupplierDebtMinor: supplierDebt.remainingDebtMinor,
      totalReceivablesMinor: subtractMinor(totalCreditMinor, totalCollectionsMinor),
      vatSummary,
    };
  }
}
