import { type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

import {
  type CartLine,
  type PaymentRowMethod,
  type SaleDetail,
  type SalePaymentMethod,
  type SaleSummary,
} from './entities';

export interface SalePaymentInput {
  readonly method: PaymentRowMethod;
  readonly amountMinor: MinorUnits;
}

export interface CompleteSaleInput {
  readonly organizationId: string;
  readonly lines: readonly CartLine[];
  readonly cartDiscountMinor: MinorUnits;
  readonly paymentMethod: SalePaymentMethod;
  readonly payments: readonly SalePaymentInput[];
  readonly tenderedCashMinor?: MinorUnits;
  readonly customerId?: string | null;
  readonly customerName?: string | null;
  readonly customerPhone?: string | null;
  readonly note?: string | null;
  readonly createdBy?: string | null;
}

export interface ReturnSaleLineInput {
  readonly saleItemId: string;
  readonly returnQuantityMilli: MilliQuantity;
}

export interface ReturnSaleInput {
  readonly organizationId: string;
  readonly saleId: string;
  readonly lines: readonly ReturnSaleLineInput[];
  readonly reason?: string | null;
  readonly createdBy?: string | null;
}

export interface PosRepository {
  completeSale(input: CompleteSaleInput): SaleDetail;
  returnSaleItems(input: ReturnSaleInput): SaleDetail;
  listSales(organizationId: string, limit?: number): SaleSummary[];
  getSaleDetail(organizationId: string, saleId: string): SaleDetail | null;
}
