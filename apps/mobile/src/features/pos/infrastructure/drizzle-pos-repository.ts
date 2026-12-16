import { and, desc, eq } from 'drizzle-orm';

import { type VatRatePercent } from '@/features/catalog/domain/entities';
import { computeCartTotals, computeCashChange } from '@/features/pos/domain/calculations';
import {
  type SaleDetail,
  type SaleItemRecord,
  type SalePaymentRecord,
  type SaleSummary,
} from '@/features/pos/domain/entities';
import {
  type CompleteSaleInput,
  type PosRepository,
  type ReturnSaleInput,
} from '@/features/pos/domain/ports';
import { createUuidV7 } from '@/shared/domain/ids';
import { addMinor, type MinorUnits } from '@/shared/domain/money';
import { addQuantity, subtractQuantity } from '@/shared/domain/quantity';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import {
  customers,
  inventoryBalances,
  saleItems,
  salePayments,
  sales,
  stockMovements,
  syncOutbox,
} from '@/shared/infrastructure/db/schema';

function mapVatRate(rate: number): VatRatePercent {
  if (Number.isInteger(rate) && rate >= 0 && rate <= 100) {
    return rate;
  }
  return 20;
}

function mapSale(row: typeof sales.$inferSelect): SaleSummary {
  return {
    id: row.id,
    organizationId: row.organizationId,
    saleNumber: row.saleNumber,
    status: row.status,
    subtotalMinor: row.subtotalMinor,
    discountMinor: row.discountMinor,
    totalMinor: row.totalMinor,
    paymentMethod: row.paymentMethod,
    paidMinor: row.paidMinor,
    changeMinor: row.changeMinor,
    customerId: row.customerId,
    customerName: row.customerName,
    note: row.note,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

function mapSaleItem(row: typeof saleItems.$inferSelect): SaleItemRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    saleId: row.saleId,
    productId: row.productId,
    productNameSnapshot: row.productNameSnapshot,
    quantityMilli: row.quantityMilli,
    returnedQuantityMilli: row.returnedQuantityMilli,
    unitPriceMinor: row.unitPriceMinor,
    unitCostSnapshotMinor: row.unitCostSnapshotMinor,
    discountMinor: row.discountMinor,
    lineTotalMinor: row.lineTotalMinor,
    vatRatePercent: mapVatRate(row.vatRatePercent),
  };
}

function mapSalePayment(row: typeof salePayments.$inferSelect): SalePaymentRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    saleId: row.saleId,
    method: row.method,
    amountMinor: row.amountMinor,
    createdAt: row.createdAt,
  };
}

function buildSaleNumber(nowMs: number, saleId: string): string {
  const date = new Date(nowMs);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const suffix = saleId.slice(-6).toUpperCase();
  return `S-${y}${m}${d}-${suffix}`;
}

export class DrizzlePosRepository implements PosRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  completeSale(input: CompleteSaleInput): SaleDetail {
    if (input.lines.length === 0) {
      throw new Error('Sepet boşken satış tamamlanamaz.');
    }

    const totals = computeCartTotals(input.lines, input.cartDiscountMinor);
    const totalMinor = totals.totalMinor;

    let paymentsTotalMinor: MinorUnits = 0;
    for (const p of input.payments) {
      if (p.amountMinor <= 0) {
        throw new Error('Ödeme tutarı sıfırdan büyük olmalıdır.');
      }
      paymentsTotalMinor = addMinor(paymentsTotalMinor, p.amountMinor);
    }

    if (totalMinor > 0 && paymentsTotalMinor !== totalMinor) {
      throw new Error('Ödeme toplamı satış toplamına eşit olmalıdır.');
    }

    const paidMinor =
      input.paymentMethod === 'cash' && input.tenderedCashMinor !== undefined
        ? input.tenderedCashMinor
        : paymentsTotalMinor;

    const changeMinor =
      input.paymentMethod === 'cash' && input.tenderedCashMinor !== undefined
        ? computeCashChange(totalMinor, input.tenderedCashMinor)
        : 0;

    const nowMs = this.now();
    const saleId = createUuidV7(nowMs);
    const saleNumber = buildSaleNumber(nowMs, saleId);
    const hasCreditPayment =
      input.paymentMethod === 'credit' || input.payments.some((p) => p.method === 'credit');
    const trimmedCustomerName = input.customerName?.trim() || null;

    if (hasCreditPayment && !input.customerId && !trimmedCustomerName) {
      throw new Error('Veresiye satış için müşteri seçin veya müşteri adı girin.');
    }

    return this.db.transaction((tx) => {
      let resolvedCustomerId: string | null = input.customerId ?? null;
      let resolvedCustomerName: string | null = trimmedCustomerName;

      if (hasCreditPayment && !resolvedCustomerId && trimmedCustomerName) {
        const existingCustomers = tx
          .select()
          .from(customers)
          .where(and(eq(customers.organizationId, input.organizationId), eq(customers.isArchived, false)))
          .all();
        const normalizedTarget = trimmedCustomerName.toLocaleLowerCase('tr-TR');
        const matched = existingCustomers.find(
          (c) => c.name.trim().toLocaleLowerCase('tr-TR') === normalizedTarget,
        );

        if (matched) {
          resolvedCustomerId = matched.id;
          resolvedCustomerName = matched.name;
        } else {
          const newCustomerId = createUuidV7(nowMs);
          const newCustomerRow = {
            id: newCustomerId,
            organizationId: input.organizationId,
            name: trimmedCustomerName,
            phone: input.customerPhone?.trim() || null,
            note: null,
            isArchived: false,
            createdAt: nowMs,
            updatedAt: nowMs,
          };
          tx.insert(customers).values(newCustomerRow).run();
          tx.insert(syncOutbox)
            .values({
              id: createUuidV7(nowMs),
              operationId: createUuidV7(nowMs),
              organizationId: input.organizationId,
              aggregateType: 'customer',
              aggregateId: newCustomerId,
              operationType: 'customer.upsert',
              payloadJson: JSON.stringify(newCustomerRow),
              status: 'pending',
              retryCount: 0,
              nextRetryAt: null,
              lastError: null,
              createdAt: nowMs,
              updatedAt: nowMs,
            })
            .run();
          resolvedCustomerId = newCustomerId;
        }
      }

      tx.insert(sales)
        .values({
          id: saleId,
          organizationId: input.organizationId,
          customerId: resolvedCustomerId,
          saleNumber,
          status: 'completed',
          subtotalMinor: totals.subtotalMinor,
          discountMinor: totals.cartDiscountMinor,
          totalMinor,
          paymentMethod: input.paymentMethod,
          paidMinor,
          changeMinor,
          customerName: resolvedCustomerName,
          note: input.note?.trim() || null,
          createdBy: input.createdBy ?? null,
          createdAt: nowMs,
        })
        .run();

      const itemPayloadList: Record<string, unknown>[] = [];
      const movementPayloadList: Record<string, unknown>[] = [];

      for (const computed of totals.computedLines) {
        const balanceRow = tx
          .select()
          .from(inventoryBalances)
          .where(
            and(
              eq(inventoryBalances.organizationId, input.organizationId),
              eq(inventoryBalances.productId, computed.line.productId),
            ),
          )
          .get();

        const currentStockMilli = balanceRow?.currentStockMilli ?? 0;
        // Snapshot cost at sale time so future stock_in never rewrites past profit (ADR 0005).
        const unitCostSnapshotMinor = balanceRow?.avgCostMinor ?? 0;
        const nextStockMilli = subtractQuantity(currentStockMilli, computed.line.quantityMilli);
        const saleItemId = createUuidV7(nowMs);
        const movementId = createUuidV7(nowMs);

        tx.insert(saleItems)
          .values({
            id: saleItemId,
            organizationId: input.organizationId,
            saleId,
            productId: computed.line.productId,
            productNameSnapshot: computed.line.productName,
            quantityMilli: computed.line.quantityMilli,
            returnedQuantityMilli: 0,
            unitPriceMinor: computed.line.unitPriceMinor,
            unitCostSnapshotMinor,
            discountMinor: computed.line.lineDiscountMinor,
            lineTotalMinor: computed.lineNetMinor,
            vatRatePercent: computed.line.vatRatePercent,
          })
          .run();

        const deltaMilli = -computed.line.quantityMilli;
        tx.insert(stockMovements)
          .values({
            id: movementId,
            organizationId: input.organizationId,
            productId: computed.line.productId,
            movementType: 'sale',
            quantityDeltaMilli: deltaMilli,
            unitCostMinor: unitCostSnapshotMinor,
            referenceType: 'sale',
            referenceId: saleId,
            note: saleNumber,
            createdBy: input.createdBy ?? null,
            createdAt: nowMs,
          })
          .run();

        tx.insert(inventoryBalances)
          .values({
            organizationId: input.organizationId,
            productId: computed.line.productId,
            currentStockMilli: nextStockMilli,
            avgCostMinor: unitCostSnapshotMinor,
            updatedAt: nowMs,
          })
          .onConflictDoUpdate({
            target: [inventoryBalances.organizationId, inventoryBalances.productId],
            set: {
              currentStockMilli: nextStockMilli,
              updatedAt: nowMs,
            },
          })
          .run();

        itemPayloadList.push({
          id: saleItemId,
          productId: computed.line.productId,
          quantityMilli: computed.line.quantityMilli,
          unitPriceMinor: computed.line.unitPriceMinor,
          unitCostSnapshotMinor,
          discountMinor: computed.line.lineDiscountMinor,
          lineTotalMinor: computed.lineNetMinor,
          vatRatePercent: computed.line.vatRatePercent,
        });

        movementPayloadList.push({
          id: movementId,
          productId: computed.line.productId,
          quantityDeltaMilli: deltaMilli,
          unitCostMinor: unitCostSnapshotMinor,
        });
      }

      for (const payment of input.payments) {
        tx.insert(salePayments)
          .values({
            id: createUuidV7(nowMs),
            organizationId: input.organizationId,
            saleId,
            method: payment.method,
            amountMinor: payment.amountMinor,
            createdAt: nowMs,
          })
          .run();
      }

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'sale',
          aggregateId: saleId,
          operationType: 'sale.create',
          payloadJson: JSON.stringify({
            sale: {
              id: saleId,
              organizationId: input.organizationId,
              saleNumber,
              subtotalMinor: totals.subtotalMinor,
              discountMinor: totals.cartDiscountMinor,
              totalMinor,
              paymentMethod: input.paymentMethod,
              paidMinor,
              changeMinor,
              customerId: resolvedCustomerId,
              customerName: resolvedCustomerName,
              createdAt: nowMs,
            },
            items: itemPayloadList,
            payments: input.payments,
            movements: movementPayloadList,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      const detail = this.getSaleDetailInTx(tx, input.organizationId, saleId);
      if (!detail) {
        throw new Error('Satış kaydı okunamadı.');
      }
      return detail;
    });
  }

  returnSaleItems(input: ReturnSaleInput): SaleDetail {
    if (input.lines.length === 0) {
      throw new Error('İade edilecek en az bir ürün seçilmelidir.');
    }

    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const existingSale = tx
        .select()
        .from(sales)
        .where(and(eq(sales.organizationId, input.organizationId), eq(sales.id, input.saleId)))
        .get();

      if (!existingSale) {
        throw new Error('İade edilecek satış bulunamadı.');
      }
      if (existingSale.status === 'returned') {
        throw new Error('Bu satışın tamamı zaten iade edilmiş.');
      }

      const currentItems = tx
        .select()
        .from(saleItems)
        .where(
          and(
            eq(saleItems.organizationId, input.organizationId),
            eq(saleItems.saleId, input.saleId),
          ),
        )
        .all();

      const itemsById = new Map(currentItems.map((item) => [item.id, item]));
      const returnMovementsPayload: Record<string, unknown>[] = [];

      for (const reqLine of input.lines) {
        if (reqLine.returnQuantityMilli <= 0) {
          throw new Error('İade miktarı sıfırdan büyük olmalıdır.');
        }
        const saleItem = itemsById.get(reqLine.saleItemId);
        if (!saleItem) {
          throw new Error('İade satırı bu satışa ait değil.');
        }
        const remainingQtyMilli = subtractQuantity(
          saleItem.quantityMilli,
          saleItem.returnedQuantityMilli,
        );
        if (reqLine.returnQuantityMilli > remainingQtyMilli) {
          throw new Error(
            `${saleItem.productNameSnapshot} için iade miktarı kalan miktarı aşamaz.`,
          );
        }

        const nextReturnedMilli = addQuantity(
          saleItem.returnedQuantityMilli,
          reqLine.returnQuantityMilli,
        );

        tx.update(saleItems)
          .set({ returnedQuantityMilli: nextReturnedMilli })
          .where(
            and(
              eq(saleItems.organizationId, input.organizationId),
              eq(saleItems.id, saleItem.id),
            ),
          )
          .run();

        const balanceRow = tx
          .select()
          .from(inventoryBalances)
          .where(
            and(
              eq(inventoryBalances.organizationId, input.organizationId),
              eq(inventoryBalances.productId, saleItem.productId),
            ),
          )
          .get();

        const currentStockMilli = balanceRow?.currentStockMilli ?? 0;
        const nextStockMilli = addQuantity(currentStockMilli, reqLine.returnQuantityMilli);
        const movementId = createUuidV7(nowMs);

        tx.insert(stockMovements)
          .values({
            id: movementId,
            organizationId: input.organizationId,
            productId: saleItem.productId,
            movementType: 'sale_return',
            quantityDeltaMilli: reqLine.returnQuantityMilli,
            unitCostMinor: saleItem.unitCostSnapshotMinor,
            referenceType: 'sale_return',
            referenceId: input.saleId,
            note: input.reason?.trim() || `${existingSale.saleNumber} iadesi`,
            createdBy: input.createdBy ?? null,
            createdAt: nowMs,
          })
          .run();

        tx.insert(inventoryBalances)
          .values({
            organizationId: input.organizationId,
            productId: saleItem.productId,
            currentStockMilli: nextStockMilli,
            avgCostMinor: balanceRow?.avgCostMinor ?? saleItem.unitCostSnapshotMinor,
            updatedAt: nowMs,
          })
          .onConflictDoUpdate({
            target: [inventoryBalances.organizationId, inventoryBalances.productId],
            set: {
              currentStockMilli: nextStockMilli,
              updatedAt: nowMs,
            },
          })
          .run();

        returnMovementsPayload.push({
          movementId,
          saleItemId: saleItem.id,
          productId: saleItem.productId,
          returnQuantityMilli: reqLine.returnQuantityMilli,
        });
      }

      const updatedItems = tx
        .select()
        .from(saleItems)
        .where(
          and(
            eq(saleItems.organizationId, input.organizationId),
            eq(saleItems.saleId, input.saleId),
          ),
        )
        .all();

      const allReturned = updatedItems.every(
        (item) => item.returnedQuantityMilli >= item.quantityMilli,
      );
      const nextStatus = allReturned ? 'returned' : 'partially_returned';

      tx.update(sales)
        .set({ status: nextStatus })
        .where(and(eq(sales.organizationId, input.organizationId), eq(sales.id, input.saleId)))
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'sale',
          aggregateId: input.saleId,
          operationType: 'sale.return',
          payloadJson: JSON.stringify({
            saleId: input.saleId,
            organizationId: input.organizationId,
            status: nextStatus,
            reason: input.reason?.trim() || null,
            returns: returnMovementsPayload,
            returnedAt: nowMs,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      const detail = this.getSaleDetailInTx(tx, input.organizationId, input.saleId);
      if (!detail) {
        throw new Error('İade sonrası satış kaydı okunamadı.');
      }
      return detail;
    });
  }

  listSales(organizationId: string, limit = 100): SaleSummary[] {
    const rows = this.db
      .select()
      .from(sales)
      .where(eq(sales.organizationId, organizationId))
      .orderBy(desc(sales.createdAt))
      .limit(limit)
      .all();

    return rows.map(mapSale);
  }

  getSaleDetail(organizationId: string, saleId: string): SaleDetail | null {
    return this.getSaleDetailInTx(this.db, organizationId, saleId);
  }

  private getSaleDetailInTx(
    tx: Pick<LocalDrizzleDb, 'select'>,
    organizationId: string,
    saleId: string,
  ): SaleDetail | null {
    const saleRow = tx
      .select()
      .from(sales)
      .where(and(eq(sales.organizationId, organizationId), eq(sales.id, saleId)))
      .get();

    if (!saleRow) {
      return null;
    }

    const itemRows = tx
      .select()
      .from(saleItems)
      .where(and(eq(saleItems.organizationId, organizationId), eq(saleItems.saleId, saleId)))
      .all();

    const paymentRows = tx
      .select()
      .from(salePayments)
      .where(and(eq(salePayments.organizationId, organizationId), eq(salePayments.saleId, saleId)))
      .all();

    return {
      sale: mapSale(saleRow),
      items: itemRows.map(mapSaleItem),
      payments: paymentRows.map(mapSalePayment),
    };
  }
}
