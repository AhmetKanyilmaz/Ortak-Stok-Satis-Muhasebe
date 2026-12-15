import { type ProductUnit, type VatRatePercent } from '@/features/catalog/domain/entities';
import { type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

export type SaleStatus = 'completed' | 'partially_returned' | 'returned';

export type SalePaymentMethod = 'cash' | 'card' | 'credit' | 'mixed';

export type PaymentRowMethod = 'cash' | 'card' | 'credit';

export const SALE_STATUS_LABELS_TR: Record<SaleStatus, string> = {
  completed: 'Tamamlandı',
  partially_returned: 'Kısmi İade',
  returned: 'İade Edildi',
};

export const PAYMENT_METHOD_LABELS_TR: Record<SalePaymentMethod, string> = {
  cash: 'Nakit',
  card: 'Kart',
  credit: 'Veresiye',
  mixed: 'Karma',
};

export interface CartLine {
  readonly productId: string;
  readonly productName: string;
  readonly barcode: string | null;
  readonly unit: ProductUnit;
  readonly vatRatePercent: VatRatePercent;
  readonly quantityMilli: MilliQuantity;
  readonly unitPriceMinor: MinorUnits;
  readonly lineDiscountMinor: MinorUnits;
}

export interface SaleSummary {
  readonly id: string;
  readonly organizationId: string;
  readonly saleNumber: string;
  readonly status: SaleStatus;
  readonly subtotalMinor: MinorUnits;
  readonly discountMinor: MinorUnits;
  readonly totalMinor: MinorUnits;
  readonly paymentMethod: SalePaymentMethod;
  readonly paidMinor: MinorUnits;
  readonly changeMinor: MinorUnits;
  readonly customerId: string | null;
  readonly customerName: string | null;
  readonly note: string | null;
  readonly createdBy: string | null;
  readonly createdAt: number;
}

export interface SaleItemRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly saleId: string;
  readonly productId: string;
  readonly productNameSnapshot: string;
  readonly quantityMilli: MilliQuantity;
  readonly returnedQuantityMilli: MilliQuantity;
  readonly unitPriceMinor: MinorUnits;
  readonly unitCostSnapshotMinor: MinorUnits;
  readonly discountMinor: MinorUnits;
  readonly lineTotalMinor: MinorUnits;
  readonly vatRatePercent: VatRatePercent;
}

export interface SalePaymentRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly saleId: string;
  readonly method: PaymentRowMethod;
  readonly amountMinor: MinorUnits;
  readonly createdAt: number;
}

export interface SaleDetail {
  readonly sale: SaleSummary;
  readonly items: readonly SaleItemRecord[];
  readonly payments: readonly SalePaymentRecord[];
}
