import { type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

import {
  type ProductSupplierLink,
  type PurchaseOrder,
  type PurchaseOrderDetail,
  type PurchasePriceHistoryEntry,
  type Supplier,
  type SupplierDebtSummary,
  type SupplierPayment,
  type SupplierPaymentMethod,
} from './entities';

export interface UpsertSupplierInput {
  readonly id?: string;
  readonly organizationId: string;
  readonly name: string;
  readonly contactName?: string | null;
  readonly phone?: string | null;
  readonly email?: string | null;
  readonly taxNumber?: string | null;
  readonly address?: string | null;
  readonly note?: string | null;
}

export interface UpsertProductSupplierInput {
  readonly organizationId: string;
  readonly productId: string;
  readonly supplierId: string;
  readonly supplierSku?: string | null;
  readonly lastPurchasePriceMinor: MinorUnits;
  readonly leadTimeDays?: number | null;
  readonly isPreferred?: boolean;
}

export interface RecordSupplierPaymentInput {
  readonly organizationId: string;
  readonly supplierId: string;
  readonly purchaseOrderId?: string | null;
  readonly amountMinor: MinorUnits;
  readonly method: SupplierPaymentMethod;
  readonly note?: string | null;
  readonly createdBy?: string | null;
}

export interface SupplierRepository {
  listSuppliers(organizationId: string, includeArchived?: boolean): Supplier[];
  findSupplierById(organizationId: string, supplierId: string): Supplier | null;
  createSupplier(input: UpsertSupplierInput): Supplier;
  updateSupplier(input: UpsertSupplierInput & { readonly id: string }): Supplier;
  setArchived(organizationId: string, supplierId: string, isArchived: boolean): Supplier;
  upsertProductSupplier(input: UpsertProductSupplierInput): ProductSupplierLink;
  listAllProductSupplierLinks(organizationId: string): ProductSupplierLink[];
  listProductSuppliersForProduct(organizationId: string, productId: string): ProductSupplierLink[];
  listProductSuppliersForSupplier(organizationId: string, supplierId: string): ProductSupplierLink[];
  listPriceHistoryForProduct(
    organizationId: string,
    productId: string,
    limit?: number,
  ): PurchasePriceHistoryEntry[];
  listPriceHistoryForSupplier(
    organizationId: string,
    supplierId: string,
    limit?: number,
  ): PurchasePriceHistoryEntry[];
  recordSupplierPayment(input: RecordSupplierPaymentInput): SupplierPayment;
  listPaymentsForSupplier(organizationId: string, supplierId: string): SupplierPayment[];
  getSupplierDebtSummary(organizationId: string, supplierId: string): SupplierDebtSummary;
  listDebtSummariesForOrganization(organizationId: string): Record<string, SupplierDebtSummary>;
}

export interface CreatePurchaseOrderItemInput {
  readonly productId: string;
  readonly orderedQuantityMilli: MilliQuantity;
  readonly unitCostMinor: MinorUnits;
}

export interface CreatePurchaseOrderInput {
  readonly organizationId: string;
  readonly supplierId: string;
  readonly items: readonly CreatePurchaseOrderItemInput[];
  readonly note?: string | null;
  readonly createdBy?: string | null;
}

export interface ReceivePurchaseOrderLineInput {
  readonly purchaseOrderItemId: string;
  readonly receivedQuantityMilli: MilliQuantity;
  readonly unitCostMinor: MinorUnits;
}

export interface ReceivePurchaseOrderInput {
  readonly organizationId: string;
  readonly purchaseOrderId: string;
  readonly lines: readonly ReceivePurchaseOrderLineInput[];
  readonly note?: string | null;
  readonly createdBy?: string | null;
}

export interface PurchaseOrderRepository {
  listPurchaseOrders(organizationId: string, limit?: number): PurchaseOrder[];
  getPurchaseOrderDetail(organizationId: string, purchaseOrderId: string): PurchaseOrderDetail | null;
  createPurchaseOrder(input: CreatePurchaseOrderInput): PurchaseOrderDetail;
  receivePurchaseOrderItems(input: ReceivePurchaseOrderInput): PurchaseOrderDetail;
  cancelPurchaseOrder(organizationId: string, purchaseOrderId: string): PurchaseOrder;
}
