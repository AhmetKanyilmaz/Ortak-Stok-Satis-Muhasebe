import { type ProductUnit } from '@/features/catalog/domain/entities';
import { type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

export type FinanceEntryType = 'income' | 'expense';
export type FinancePaymentMethod = 'cash' | 'card' | 'bank_transfer';
export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

export const FINANCE_ENTRY_TYPE_LABELS_TR: Record<FinanceEntryType, string> = {
  income: 'Gelir',
  expense: 'Gider',
};

export const FINANCE_PAYMENT_METHOD_LABELS_TR: Record<FinancePaymentMethod, string> = {
  cash: 'Nakit',
  card: 'Kart',
  bank_transfer: 'Havale / EFT',
};

export const REPORT_PERIOD_LABELS_TR: Record<ReportPeriod, string> = {
  daily: 'Günlük',
  weekly: 'Haftalık',
  monthly: 'Aylık',
};

export interface CustomerRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly phone: string | null;
  readonly note: string | null;
  readonly isArchived: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface CustomerCreditSaleItem {
  readonly id: string;
  readonly productId: string;
  readonly productName: string;
  readonly unit: ProductUnit;
  readonly quantityMilli: MilliQuantity;
  readonly returnedQuantityMilli: MilliQuantity;
  readonly unitPriceMinor: MinorUnits;
  readonly lineTotalMinor: MinorUnits;
}

export interface CustomerCreditSaleEntry {
  readonly kind: 'credit_sale';
  readonly saleId: string;
  readonly saleNumber: string;
  readonly status: 'completed' | 'partially_returned' | 'returned';
  readonly creditAmountMinor: MinorUnits;
  readonly occurredAt: number;
  readonly items: readonly CustomerCreditSaleItem[];
}

export interface CustomerCollectionLedgerEntry {
  readonly kind: 'collection';
  readonly collection: CustomerCollectionRecord;
  readonly occurredAt: number;
}

export type CustomerLedgerEntry = CustomerCreditSaleEntry | CustomerCollectionLedgerEntry;

export interface CustomerWithBalance {
  readonly customer: CustomerRecord;
  readonly creditSalesMinor: MinorUnits;
  readonly collectionsMinor: MinorUnits;
  readonly balanceMinor: MinorUnits;
  readonly lastCreditItemsPreview?: string | null;
}

export interface CustomerCollectionRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly customerId: string;
  readonly saleId: string | null;
  readonly amountMinor: MinorUnits;
  readonly method: FinancePaymentMethod;
  readonly note: string | null;
  readonly collectedAt: number;
  readonly createdBy: string | null;
  readonly createdAt: number;
}

export interface FinanceEntryRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly entryType: FinanceEntryType;
  readonly category: string;
  readonly amountMinor: MinorUnits;
  readonly method: FinancePaymentMethod;
  readonly note: string | null;
  readonly occurredAt: number;
  readonly createdBy: string | null;
  readonly createdAt: number;
}

export interface PeriodSalesMetrics {
  readonly period: ReportPeriod;
  readonly startMs: number;
  readonly endMs: number;
  readonly saleCount: number;
  readonly grossRevenueMinor: MinorUnits;
  readonly returnRefundMinor: MinorUnits;
  readonly netRevenueMinor: MinorUnits;
  readonly cogsMinor: MinorUnits;
  readonly grossProfitMinor: MinorUnits;
  readonly otherIncomeMinor: MinorUnits;
  readonly operatingExpenseMinor: MinorUnits;
  readonly netOperatingResultMinor: MinorUnits;
}

export interface PaymentBreakdown {
  readonly cashMinor: MinorUnits;
  readonly cardMinor: MinorUnits;
  readonly creditMinor: MinorUnits;
  readonly totalMinor: MinorUnits;
}

export interface CashRegisterSummary {
  readonly cashSalesMinor: MinorUnits;
  readonly cashCollectionsMinor: MinorUnits;
  readonly cashOtherIncomeMinor: MinorUnits;
  readonly cashExpensesMinor: MinorUnits;
  readonly cashSupplierPaymentsMinor: MinorUnits;
  readonly netCashBalanceMinor: MinorUnits;
}

export interface TopSellingProductMetric {
  readonly productId: string;
  readonly productName: string;
  readonly netQuantityMilli: MilliQuantity;
  readonly netRevenueMinor: MinorUnits;
  readonly grossProfitMinor: MinorUnits;
}

export interface DashboardSnapshot {
  readonly todayRevenueMinor: MinorUnits;
  readonly todayGrossProfitMinor: MinorUnits;
  readonly todaySaleCount: number;
  readonly criticalStockCount: number;
  readonly totalInventoryValuationMinor: MinorUnits;
  readonly totalReceivablesMinor: MinorUnits;
  readonly totalSupplierDebtMinor: MinorUnits;
  readonly cashRegisterNetMinor: MinorUnits;
}

export interface VatRateBreakdownItem {
  readonly vatRatePercent: number;
  readonly outputVatMinor: MinorUnits;
  readonly inputVatMinor: MinorUnits;
}

export interface VatSummary {
  readonly outputVatMinor: MinorUnits;
  readonly inputVatMinor: MinorUnits;
  readonly netVatMinor: MinorUnits;
  readonly breakdown: readonly VatRateBreakdownItem[];
}

export interface ReportsSnapshot {
  readonly metrics: PeriodSalesMetrics;
  readonly paymentBreakdown: PaymentBreakdown;
  readonly cashRegister: CashRegisterSummary;
  readonly topProducts: readonly TopSellingProductMetric[];
  readonly totalInventoryValuationMinor: MinorUnits;
  readonly criticalStockCount: number;
  readonly totalSupplierDebtMinor: MinorUnits;
  readonly totalReceivablesMinor: MinorUnits;
  readonly vatSummary: VatSummary;
}
