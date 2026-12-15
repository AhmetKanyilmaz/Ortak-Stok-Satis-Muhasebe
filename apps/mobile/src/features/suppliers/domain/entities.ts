import { type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

export const PURCHASE_ORDER_STATUSES = [
  'draft',
  'ordered',
  'partially_received',
  'received',
  'cancelled',
] as const;

export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const PURCHASE_ORDER_STATUS_LABELS_TR: Record<PurchaseOrderStatus, string> = {
  draft: 'Taslak',
  ordered: 'Sipariş Verildi',
  partially_received: 'Kısmi Teslim Alındı',
  received: 'Teslim Alındı',
  cancelled: 'İptal Edildi',
};

export const SUPPLIER_PAYMENT_METHODS = [
  'cash',
  'bank_transfer',
  'card',
  'other',
] as const;

export type SupplierPaymentMethod = (typeof SUPPLIER_PAYMENT_METHODS)[number];

export const SUPPLIER_PAYMENT_METHOD_LABELS_TR: Record<SupplierPaymentMethod, string> = {
  cash: 'Nakit',
  bank_transfer: 'Havale / EFT',
  card: 'Kart',
  other: 'Diğer',
};

export interface Supplier {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly taxNumber: string | null;
  readonly address: string | null;
  readonly note: string | null;
  readonly isArchived: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface ProductSupplierLink {
  readonly id: string;
  readonly organizationId: string;
  readonly productId: string;
  readonly supplierId: string;
  readonly supplierSku: string | null;
  readonly lastPurchasePriceMinor: MinorUnits;
  readonly leadTimeDays: number | null;
  readonly isPreferred: boolean;
  readonly updatedAt: number;
}

export interface PurchaseOrder {
  readonly id: string;
  readonly organizationId: string;
  readonly supplierId: string;
  readonly orderNumber: string;
  readonly status: PurchaseOrderStatus;
  readonly totalMinor: MinorUnits;
  readonly note: string | null;
  readonly orderedAt: number | null;
  readonly receivedAt: number | null;
  readonly createdBy: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface PurchaseOrderItem {
  readonly id: string;
  readonly organizationId: string;
  readonly purchaseOrderId: string;
  readonly productId: string;
  readonly orderedQuantityMilli: MilliQuantity;
  readonly receivedQuantityMilli: MilliQuantity;
  readonly unitCostMinor: MinorUnits;
  readonly lineTotalMinor: MinorUnits;
}

export interface PurchaseOrderDetail {
  readonly order: PurchaseOrder;
  readonly items: readonly PurchaseOrderItem[];
}

export interface PurchasePriceHistoryEntry {
  readonly id: string;
  readonly organizationId: string;
  readonly productId: string;
  readonly supplierId: string;
  readonly purchaseOrderId: string | null;
  readonly unitCostMinor: MinorUnits;
  readonly quantityMilli: MilliQuantity;
  readonly recordedAt: number;
}

export interface SupplierPayment {
  readonly id: string;
  readonly organizationId: string;
  readonly supplierId: string;
  readonly purchaseOrderId: string | null;
  readonly amountMinor: MinorUnits;
  readonly method: SupplierPaymentMethod;
  readonly note: string | null;
  readonly paidAt: number;
  readonly createdBy: string | null;
  readonly createdAt: number;
}

export interface SupplierDebtSummary {
  readonly totalReceivedMinor: MinorUnits;
  readonly totalPaidMinor: MinorUnits;
  readonly remainingDebtMinor: MinorUnits;
}
