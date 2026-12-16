import {
  addMinor,
  divRoundHalfUp,
  type MinorUnits,
  subtractMinor,
  toSafeMinor,
} from '@/shared/domain/money';
import {
  MILLI_PER_UNIT,
  type MilliQuantity,
  addQuantity,
  multiplyByPrice,
  subtractQuantity,
} from '@/shared/domain/quantity';

import {
  type CashRegisterSummary,
  type CustomerCollectionRecord,
  type FinanceEntryRecord,
  type PaymentBreakdown,
  type PeriodSalesMetrics,
  type ReportPeriod,
  type TopSellingProductMetric,
  type VatRateBreakdownItem,
  type VatSummary,
} from './entities';

export interface AnalyticsSaleRow {
  readonly id: string;
  readonly status: 'completed' | 'partially_returned' | 'returned';
  readonly totalMinor: MinorUnits;
  readonly paymentMethod: 'cash' | 'card' | 'credit' | 'mixed';
  readonly customerId: string | null;
  readonly createdAt: number;
}

export interface AnalyticsSaleItemRow {
  readonly saleId: string;
  readonly productId: string;
  readonly productNameSnapshot: string;
  readonly quantityMilli: MilliQuantity;
  readonly returnedQuantityMilli: MilliQuantity;
  readonly unitPriceMinor: MinorUnits;
  readonly unitCostSnapshotMinor: MinorUnits;
  readonly discountMinor: MinorUnits;
  readonly lineTotalMinor: MinorUnits;
  readonly vatRatePercent: number;
}

export interface AnalyticsStockInRow {
  readonly productId: string;
  readonly quantityDeltaMilli: MilliQuantity;
  readonly unitCostMinor: MinorUnits;
  readonly vatRatePercent: number;
  readonly createdAt: number;
}

export interface AnalyticsSalePaymentRow {
  readonly saleId: string;
  readonly method: 'cash' | 'card' | 'credit';
  readonly amountMinor: MinorUnits;
}

export interface AnalyticsInventoryBalanceRow {
  readonly productId: string;
  readonly currentStockMilli: MilliQuantity;
  readonly avgCostMinor: MinorUnits;
  readonly minStockMilli: MilliQuantity;
}

export interface AnalyticsSupplierPaymentRow {
  readonly amountMinor: MinorUnits;
  readonly method: 'cash' | 'bank_transfer' | 'card' | 'other';
  readonly paidAt: number;
}

export function getPeriodBoundsMs(period: ReportPeriod, nowMs: number): {
  startMs: number;
  endMs: number;
} {
  const d = new Date(nowMs);
  const startOfToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;

  if (period === 'daily') {
    return { startMs: startOfToday, endMs: endOfToday };
  }
  if (period === 'weekly') {
    const startMs = startOfToday - 6 * 24 * 60 * 60 * 1000;
    return { startMs, endMs: endOfToday };
  }
  const startOfMonth = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return { startMs: startOfMonth, endMs: endOfToday };
}

function computeLineProportionalAmount(
  totalAmountMinor: MinorUnits,
  netQtyMilli: MilliQuantity,
  originalQtyMilli: MilliQuantity,
): MinorUnits {
  if (originalQtyMilli <= 0 || netQtyMilli <= 0) {
    return 0;
  }
  if (netQtyMilli >= originalQtyMilli) {
    return totalAmountMinor;
  }
  const result = divRoundHalfUp(
    BigInt(totalAmountMinor) * BigInt(netQtyMilli),
    BigInt(originalQtyMilli),
  );
  return toSafeMinor(result, 'Orantılı satır tutarı');
}

function computeLineCostMinor(
  netQtyMilli: MilliQuantity,
  unitCostSnapshotMinor: MinorUnits,
): MinorUnits {
  if (netQtyMilli <= 0 || unitCostSnapshotMinor <= 0) {
    return 0;
  }
  const result = divRoundHalfUp(
    BigInt(netQtyMilli) * BigInt(unitCostSnapshotMinor),
    BigInt(MILLI_PER_UNIT),
  );
  return toSafeMinor(result, 'Satır maliyeti');
}

export function computePeriodMetrics(params: {
  period: ReportPeriod;
  nowMs: number;
  sales: readonly AnalyticsSaleRow[];
  saleItems: readonly AnalyticsSaleItemRow[];
  financeEntries: readonly FinanceEntryRecord[];
}): PeriodSalesMetrics {
  const { startMs, endMs } = getPeriodBoundsMs(params.period, params.nowMs);
  const periodSales = params.sales.filter((s) => s.createdAt >= startMs && s.createdAt <= endMs);
  const saleIdSet = new Set(periodSales.map((s) => s.id));

  let grossRevenueMinor: MinorUnits = 0;
  for (const sale of periodSales) {
    grossRevenueMinor = addMinor(grossRevenueMinor, sale.totalMinor);
  }

  let netItemRevenueMinor: MinorUnits = 0;
  let originalItemRevenueMinor: MinorUnits = 0;
  let cogsMinor: MinorUnits = 0;

  for (const item of params.saleItems) {
    if (!saleIdSet.has(item.saleId)) {
      continue;
    }
    const netQtyMilli = Math.max(0, subtractQuantity(item.quantityMilli, item.returnedQuantityMilli));
    originalItemRevenueMinor = addMinor(originalItemRevenueMinor, item.lineTotalMinor);
    const netLineRev = computeLineProportionalAmount(
      item.lineTotalMinor,
      netQtyMilli,
      item.quantityMilli,
    );
    netItemRevenueMinor = addMinor(netItemRevenueMinor, netLineRev);
    cogsMinor = addMinor(cogsMinor, computeLineCostMinor(netQtyMilli, item.unitCostSnapshotMinor));
  }

  const returnRefundMinor = Math.max(0, subtractMinor(originalItemRevenueMinor, netItemRevenueMinor));
  const netRevenueMinor = Math.max(0, subtractMinor(grossRevenueMinor, returnRefundMinor));
  const grossProfitMinor = subtractMinor(netRevenueMinor, cogsMinor);

  let otherIncomeMinor: MinorUnits = 0;
  let operatingExpenseMinor: MinorUnits = 0;
  for (const entry of params.financeEntries) {
    if (entry.occurredAt < startMs || entry.occurredAt > endMs) {
      continue;
    }
    if (entry.entryType === 'income') {
      otherIncomeMinor = addMinor(otherIncomeMinor, entry.amountMinor);
    } else {
      operatingExpenseMinor = addMinor(operatingExpenseMinor, entry.amountMinor);
    }
  }

  const netOperatingResultMinor = subtractMinor(
    addMinor(grossProfitMinor, otherIncomeMinor),
    operatingExpenseMinor,
  );

  return {
    period: params.period,
    startMs,
    endMs,
    saleCount: periodSales.length,
    grossRevenueMinor,
    returnRefundMinor,
    netRevenueMinor,
    cogsMinor,
    grossProfitMinor,
    otherIncomeMinor,
    operatingExpenseMinor,
    netOperatingResultMinor,
  };
}

export function computePaymentBreakdown(params: {
  startMs: number;
  endMs: number;
  sales: readonly AnalyticsSaleRow[];
  payments: readonly AnalyticsSalePaymentRow[];
}): PaymentBreakdown {
  const saleIds = new Set(
    params.sales
      .filter((s) => s.createdAt >= params.startMs && s.createdAt <= params.endMs)
      .map((s) => s.id),
  );

  let cashMinor: MinorUnits = 0;
  let cardMinor: MinorUnits = 0;
  let creditMinor: MinorUnits = 0;

  for (const p of params.payments) {
    if (!saleIds.has(p.saleId)) {
      continue;
    }
    if (p.method === 'cash') {
      cashMinor = addMinor(cashMinor, p.amountMinor);
    } else if (p.method === 'card') {
      cardMinor = addMinor(cardMinor, p.amountMinor);
    } else {
      creditMinor = addMinor(creditMinor, p.amountMinor);
    }
  }

  return {
    cashMinor,
    cardMinor,
    creditMinor,
    totalMinor: addMinor(addMinor(cashMinor, cardMinor), creditMinor),
  };
}

export function computeCashRegisterSummary(params: {
  payments: readonly AnalyticsSalePaymentRow[];
  collections: readonly CustomerCollectionRecord[];
  financeEntries: readonly FinanceEntryRecord[];
  supplierPayments: readonly AnalyticsSupplierPaymentRow[];
}): CashRegisterSummary {
  let cashSalesMinor: MinorUnits = 0;
  for (const p of params.payments) {
    if (p.method === 'cash') {
      cashSalesMinor = addMinor(cashSalesMinor, p.amountMinor);
    }
  }

  let cashCollectionsMinor: MinorUnits = 0;
  for (const c of params.collections) {
    if (c.method === 'cash') {
      cashCollectionsMinor = addMinor(cashCollectionsMinor, c.amountMinor);
    }
  }

  let cashOtherIncomeMinor: MinorUnits = 0;
  let cashExpensesMinor: MinorUnits = 0;
  for (const e of params.financeEntries) {
    if (e.method !== 'cash') {
      continue;
    }
    if (e.entryType === 'income') {
      cashOtherIncomeMinor = addMinor(cashOtherIncomeMinor, e.amountMinor);
    } else {
      cashExpensesMinor = addMinor(cashExpensesMinor, e.amountMinor);
    }
  }

  let cashSupplierPaymentsMinor: MinorUnits = 0;
  for (const sp of params.supplierPayments) {
    if (sp.method === 'cash') {
      cashSupplierPaymentsMinor = addMinor(cashSupplierPaymentsMinor, sp.amountMinor);
    }
  }

  const totalInflows = addMinor(
    addMinor(cashSalesMinor, cashCollectionsMinor),
    cashOtherIncomeMinor,
  );
  const totalOutflows = addMinor(cashExpensesMinor, cashSupplierPaymentsMinor);

  return {
    cashSalesMinor,
    cashCollectionsMinor,
    cashOtherIncomeMinor,
    cashExpensesMinor,
    cashSupplierPaymentsMinor,
    netCashBalanceMinor: subtractMinor(totalInflows, totalOutflows),
  };
}

export function computeCustomerReceivablesBalance(params: {
  customerId: string;
  sales: readonly AnalyticsSaleRow[];
  payments: readonly AnalyticsSalePaymentRow[];
  collections: readonly CustomerCollectionRecord[];
}): { creditSalesMinor: MinorUnits; collectionsMinor: MinorUnits; balanceMinor: MinorUnits } {
  const customerSaleIds = new Set(
    params.sales.filter((s) => s.customerId === params.customerId).map((s) => s.id),
  );

  let creditSalesMinor: MinorUnits = 0;
  for (const p of params.payments) {
    if (customerSaleIds.has(p.saleId) && p.method === 'credit') {
      creditSalesMinor = addMinor(creditSalesMinor, p.amountMinor);
    }
  }

  let collectionsMinor: MinorUnits = 0;
  for (const c of params.collections) {
    if (c.customerId === params.customerId) {
      collectionsMinor = addMinor(collectionsMinor, c.amountMinor);
    }
  }

  return {
    creditSalesMinor,
    collectionsMinor,
    balanceMinor: subtractMinor(creditSalesMinor, collectionsMinor),
  };
}

export function computeInventoryValuationAndCriticalCount(
  balances: readonly AnalyticsInventoryBalanceRow[],
): { totalValuationMinor: MinorUnits; criticalStockCount: number } {
  let totalValuationMinor: MinorUnits = 0;
  let criticalStockCount = 0;

  for (const b of balances) {
    if (b.currentStockMilli > 0 && b.avgCostMinor > 0) {
      const value = divRoundHalfUp(
        BigInt(b.currentStockMilli) * BigInt(b.avgCostMinor),
        BigInt(MILLI_PER_UNIT),
      );
      totalValuationMinor = addMinor(totalValuationMinor, toSafeMinor(value, 'Stok değerlemesi'));
    }
    if (b.minStockMilli > 0 && b.currentStockMilli <= b.minStockMilli) {
      criticalStockCount += 1;
    }
  }

  return { totalValuationMinor, criticalStockCount };
}

export function computeTopSellingProducts(params: {
  startMs: number;
  endMs: number;
  sales: readonly AnalyticsSaleRow[];
  saleItems: readonly AnalyticsSaleItemRow[];
  limit?: number;
}): TopSellingProductMetric[] {
  const saleIds = new Set(
    params.sales
      .filter((s) => s.createdAt >= params.startMs && s.createdAt <= params.endMs)
      .map((s) => s.id),
  );

  const map = new Map<
    string,
    {
      productId: string;
      productName: string;
      netQuantityMilli: MilliQuantity;
      netRevenueMinor: MinorUnits;
      grossProfitMinor: MinorUnits;
    }
  >();

  for (const item of params.saleItems) {
    if (!saleIds.has(item.saleId)) {
      continue;
    }
    const netQtyMilli = Math.max(0, subtractQuantity(item.quantityMilli, item.returnedQuantityMilli));
    if (netQtyMilli <= 0) {
      continue;
    }
    const netRev = computeLineProportionalAmount(
      item.lineTotalMinor,
      netQtyMilli,
      item.quantityMilli,
    );
    const cost = computeLineCostMinor(netQtyMilli, item.unitCostSnapshotMinor);
    const profit = subtractMinor(netRev, cost);

    const existing = map.get(item.productId);
    if (existing) {
      existing.netQuantityMilli = addQuantity(existing.netQuantityMilli, netQtyMilli);
      existing.netRevenueMinor = addMinor(existing.netRevenueMinor, netRev);
      existing.grossProfitMinor = addMinor(existing.grossProfitMinor, profit);
    } else {
      map.set(item.productId, {
        productId: item.productId,
        productName: item.productNameSnapshot,
        netQuantityMilli: netQtyMilli,
        netRevenueMinor: netRev,
        grossProfitMinor: profit,
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.netRevenueMinor - a.netRevenueMinor)
    .slice(0, params.limit ?? 5);
}

/**
 * Extracts Turkish inclusive ("iç yüzde") VAT from a tax-inclusive gross amount
 * using exact BigInt arithmetic with round-half-up.
 */
export function extractInclusiveVatMinor(
  grossMinor: MinorUnits,
  vatRatePercent: number,
): MinorUnits {
  if (grossMinor <= 0 || vatRatePercent <= 0) {
    return 0;
  }
  const vat = divRoundHalfUp(
    BigInt(grossMinor) * BigInt(vatRatePercent),
    BigInt(100 + vatRatePercent),
  );
  return toSafeMinor(vat, 'İç yüzde KDV');
}

export function computeVatSummary(params: {
  startMs: number;
  endMs: number;
  sales: readonly AnalyticsSaleRow[];
  saleItems: readonly AnalyticsSaleItemRow[];
  stockInMovements: readonly AnalyticsStockInRow[];
}): VatSummary {
  const saleIds = new Set(
    params.sales
      .filter((s) => s.createdAt >= params.startMs && s.createdAt <= params.endMs)
      .map((s) => s.id),
  );

  const byRate = new Map<number, { outputVatMinor: MinorUnits; inputVatMinor: MinorUnits }>();
  let outputVatMinor: MinorUnits = 0;

  for (const item of params.saleItems) {
    if (!saleIds.has(item.saleId)) {
      continue;
    }
    const netQtyMilli = Math.max(0, subtractQuantity(item.quantityMilli, item.returnedQuantityMilli));
    if (netQtyMilli <= 0) {
      continue;
    }
    const netLineRev = computeLineProportionalAmount(
      item.lineTotalMinor,
      netQtyMilli,
      item.quantityMilli,
    );
    const vat = extractInclusiveVatMinor(netLineRev, item.vatRatePercent);
    outputVatMinor = addMinor(outputVatMinor, vat);

    if (vat > 0) {
      const existing = byRate.get(item.vatRatePercent) ?? { outputVatMinor: 0, inputVatMinor: 0 };
      existing.outputVatMinor = addMinor(existing.outputVatMinor, vat);
      byRate.set(item.vatRatePercent, existing);
    }
  }

  let inputVatMinor: MinorUnits = 0;
  for (const movement of params.stockInMovements) {
    if (movement.createdAt < params.startMs || movement.createdAt > params.endMs) {
      continue;
    }
    if (movement.quantityDeltaMilli <= 0 || movement.unitCostMinor <= 0) {
      continue;
    }
    const grossPurchaseMinor = multiplyByPrice(movement.quantityDeltaMilli, movement.unitCostMinor);
    const vat = extractInclusiveVatMinor(grossPurchaseMinor, movement.vatRatePercent);
    inputVatMinor = addMinor(inputVatMinor, vat);

    if (vat > 0) {
      const existing = byRate.get(movement.vatRatePercent) ?? {
        outputVatMinor: 0,
        inputVatMinor: 0,
      };
      existing.inputVatMinor = addMinor(existing.inputVatMinor, vat);
      byRate.set(movement.vatRatePercent, existing);
    }
  }

  const breakdown: VatRateBreakdownItem[] = Array.from(byRate.entries())
    .sort(([a], [b]) => a - b)
    .map(([vatRatePercent, totals]) => ({
      vatRatePercent,
      outputVatMinor: totals.outputVatMinor,
      inputVatMinor: totals.inputVatMinor,
    }));

  return {
    outputVatMinor,
    inputVatMinor,
    netVatMinor: subtractMinor(outputVatMinor, inputVatMinor),
    breakdown,
  };
}
