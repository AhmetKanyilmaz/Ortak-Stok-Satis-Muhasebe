import { and, desc, eq } from 'drizzle-orm';

import { recalculateMovingWeightedAverageCost } from '@/features/inventory';
import {
  type PurchaseOrder,
  type PurchaseOrderDetail,
  type PurchaseOrderItem,
} from '@/features/suppliers/domain/entities';
import {
  type CreatePurchaseOrderInput,
  type PurchaseOrderRepository,
  type ReceivePurchaseOrderInput,
} from '@/features/suppliers/domain/ports';
import { createUuidV7 } from '@/shared/domain/ids';
import { addMinor, type MinorUnits } from '@/shared/domain/money';
import { addQuantity, multiplyByPrice } from '@/shared/domain/quantity';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import {
  inventoryBalances,
  productSuppliers,
  purchaseOrderItems,
  purchaseOrders,
  purchasePriceHistory,
  stockMovements,
  syncOutbox,
} from '@/shared/infrastructure/db/schema';

function mapOrder(row: typeof purchaseOrders.$inferSelect): PurchaseOrder {
  return {
    id: row.id,
    organizationId: row.organizationId,
    supplierId: row.supplierId,
    orderNumber: row.orderNumber,
    status: row.status,
    totalMinor: row.totalMinor,
    note: row.note,
    orderedAt: row.orderedAt,
    receivedAt: row.receivedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapOrderItem(row: typeof purchaseOrderItems.$inferSelect): PurchaseOrderItem {
  return {
    id: row.id,
    organizationId: row.organizationId,
    purchaseOrderId: row.purchaseOrderId,
    productId: row.productId,
    orderedQuantityMilli: row.orderedQuantityMilli,
    receivedQuantityMilli: row.receivedQuantityMilli,
    unitCostMinor: row.unitCostMinor,
    lineTotalMinor: row.lineTotalMinor,
  };
}

function buildOrderNumber(nowMs: number, orderId: string): string {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `PO-${y}${m}${day}-${orderId.slice(-6).toUpperCase()}`;
}

export class DrizzlePurchaseOrderRepository implements PurchaseOrderRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  listPurchaseOrders(organizationId: string, limit = 100): PurchaseOrder[] {
    return this.db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.organizationId, organizationId))
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(limit)
      .all()
      .map(mapOrder);
  }

  getPurchaseOrderDetail(
    organizationId: string,
    purchaseOrderId: string,
  ): PurchaseOrderDetail | null {
    return this.getDetailInTx(this.db, organizationId, purchaseOrderId);
  }

  createPurchaseOrder(input: CreatePurchaseOrderInput): PurchaseOrderDetail {
    if (input.items.length === 0) {
      throw new Error('Satın alma siparişinde en az bir ürün olmalıdır.');
    }

    const nowMs = this.now();
    const orderId = createUuidV7(nowMs);
    const orderNumber = buildOrderNumber(nowMs, orderId);

    let totalMinor: MinorUnits = 0;
    const preparedItems = input.items.map((item) => {
      if (item.orderedQuantityMilli <= 0) {
        throw new Error('Sipariş miktarı sıfırdan büyük olmalıdır.');
      }
      if (item.unitCostMinor < 0) {
        throw new Error('Birim maliyet negatif olamaz.');
      }
      const lineTotalMinor = multiplyByPrice(item.orderedQuantityMilli, item.unitCostMinor);
      totalMinor = addMinor(totalMinor, lineTotalMinor);
      return {
        id: createUuidV7(nowMs),
        productId: item.productId,
        orderedQuantityMilli: item.orderedQuantityMilli,
        unitCostMinor: item.unitCostMinor,
        lineTotalMinor,
      };
    });

    return this.db.transaction((tx) => {
      tx.insert(purchaseOrders)
        .values({
          id: orderId,
          organizationId: input.organizationId,
          supplierId: input.supplierId,
          orderNumber,
          status: 'ordered',
          totalMinor,
          note: input.note?.trim() || null,
          orderedAt: nowMs,
          receivedAt: null,
          createdBy: input.createdBy ?? null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      for (const item of preparedItems) {
        tx.insert(purchaseOrderItems)
          .values({
            id: item.id,
            organizationId: input.organizationId,
            purchaseOrderId: orderId,
            productId: item.productId,
            orderedQuantityMilli: item.orderedQuantityMilli,
            receivedQuantityMilli: 0,
            unitCostMinor: item.unitCostMinor,
            lineTotalMinor: item.lineTotalMinor,
          })
          .run();
      }

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'purchase_order',
          aggregateId: orderId,
          operationType: 'purchase_order.create',
          payloadJson: JSON.stringify({
            order: {
              id: orderId,
              organizationId: input.organizationId,
              supplierId: input.supplierId,
              orderNumber,
              status: 'ordered',
              totalMinor,
              orderedAt: nowMs,
            },
            items: preparedItems,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      const detail = this.getDetailInTx(tx, input.organizationId, orderId);
      if (!detail) {
        throw new Error('Satın alma siparişi okunamadı.');
      }
      return detail;
    });
  }

  /**
   * Atomic Goods Receipt:
   *  1. Updates purchase_order_items.received_quantity_milli & purchase_orders.status.
   *  2. Inserts stock_in into stock_movements & updates inventory_balances via `recalculateMovingWeightedAverageCost`.
   *  3. Upserts product_suppliers.last_purchase_price_minor & appends purchase_price_history.
   *  4. Enqueues `purchase_order.receive` into sync_outbox.
   */
  receivePurchaseOrderItems(input: ReceivePurchaseOrderInput): PurchaseOrderDetail {
    if (input.lines.length === 0) {
      throw new Error('Teslim alınacak en az bir satır girilmelidir.');
    }

    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const orderRow = tx
        .select()
        .from(purchaseOrders)
        .where(
          and(
            eq(purchaseOrders.organizationId, input.organizationId),
            eq(purchaseOrders.id, input.purchaseOrderId),
          ),
        )
        .get();

      if (!orderRow) {
        throw new Error('Satın alma siparişi bulunamadı.');
      }
      if (orderRow.status === 'cancelled' || orderRow.status === 'received') {
        throw new Error('İptal edilmiş veya tamamen teslim alınmış sipariş güncellenemez.');
      }

      const itemRows = tx
        .select()
        .from(purchaseOrderItems)
        .where(
          and(
            eq(purchaseOrderItems.organizationId, input.organizationId),
            eq(purchaseOrderItems.purchaseOrderId, input.purchaseOrderId),
          ),
        )
        .all();

      const itemsById = new Map(itemRows.map((r) => [r.id, r]));
      const receivedPayloadLines: Record<string, unknown>[] = [];

      for (const line of input.lines) {
        if (line.receivedQuantityMilli <= 0) {
          throw new Error('Teslim alınan miktar sıfırdan büyük olmalıdır.');
        }
        if (line.unitCostMinor < 0) {
          throw new Error('Birim maliyet negatif olamaz.');
        }

        const poItem = itemsById.get(line.purchaseOrderItemId);
        if (!poItem) {
          throw new Error('Sipariş kalemi bulunamadı.');
        }

        const nextReceivedMilli = addQuantity(
          poItem.receivedQuantityMilli,
          line.receivedQuantityMilli,
        );
        const updatedLineTotalMinor = multiplyByPrice(
          Math.max(poItem.orderedQuantityMilli, nextReceivedMilli),
          line.unitCostMinor,
        );

        // 1. Update PO item
        tx.update(purchaseOrderItems)
          .set({
            receivedQuantityMilli: nextReceivedMilli,
            unitCostMinor: line.unitCostMinor,
            lineTotalMinor: updatedLineTotalMinor,
          })
          .where(
            and(
              eq(purchaseOrderItems.organizationId, input.organizationId),
              eq(purchaseOrderItems.id, poItem.id),
            ),
          )
          .run();

        // 2. Stock movement + Moving Weighted Average Cost (reusing valuation.ts)
        const balanceRow = tx
          .select()
          .from(inventoryBalances)
          .where(
            and(
              eq(inventoryBalances.organizationId, input.organizationId),
              eq(inventoryBalances.productId, poItem.productId),
            ),
          )
          .get();

        const avgResult = recalculateMovingWeightedAverageCost({
          currentStockMilli: balanceRow?.currentStockMilli ?? 0,
          currentAvgCostMinor: balanceRow?.avgCostMinor ?? 0,
          inboundQtyMilli: line.receivedQuantityMilli,
          inboundUnitCostMinor: line.unitCostMinor,
        });

        const movementId = createUuidV7(nowMs);
        tx.insert(stockMovements)
          .values({
            id: movementId,
            organizationId: input.organizationId,
            productId: poItem.productId,
            movementType: 'stock_in',
            quantityDeltaMilli: line.receivedQuantityMilli,
            unitCostMinor: line.unitCostMinor,
            referenceType: 'purchase_order',
            referenceId: orderRow.id,
            note: input.note?.trim() || `${orderRow.orderNumber} mal kabulü`,
            createdBy: input.createdBy ?? null,
            createdAt: nowMs,
          })
          .run();

        tx.insert(inventoryBalances)
          .values({
            organizationId: input.organizationId,
            productId: poItem.productId,
            currentStockMilli: avgResult.nextStockMilli,
            avgCostMinor: avgResult.nextAvgCostMinor,
            updatedAt: nowMs,
          })
          .onConflictDoUpdate({
            target: [inventoryBalances.organizationId, inventoryBalances.productId],
            set: {
              currentStockMilli: avgResult.nextStockMilli,
              avgCostMinor: avgResult.nextAvgCostMinor,
              updatedAt: nowMs,
            },
          })
          .run();

        // 3. Upsert product_suppliers.last_purchase_price_minor & append purchase_price_history
        tx.insert(productSuppliers)
          .values({
            id: createUuidV7(nowMs),
            organizationId: input.organizationId,
            productId: poItem.productId,
            supplierId: orderRow.supplierId,
            supplierSku: null,
            lastPurchasePriceMinor: line.unitCostMinor,
            leadTimeDays: null,
            isPreferred: false,
            updatedAt: nowMs,
          })
          .onConflictDoUpdate({
            target: [
              productSuppliers.organizationId,
              productSuppliers.productId,
              productSuppliers.supplierId,
            ],
            set: {
              lastPurchasePriceMinor: line.unitCostMinor,
              updatedAt: nowMs,
            },
          })
          .run();

        const historyId = createUuidV7(nowMs);
        tx.insert(purchasePriceHistory)
          .values({
            id: historyId,
            organizationId: input.organizationId,
            productId: poItem.productId,
            supplierId: orderRow.supplierId,
            purchaseOrderId: orderRow.id,
            unitCostMinor: line.unitCostMinor,
            quantityMilli: line.receivedQuantityMilli,
            recordedAt: nowMs,
          })
          .run();

        receivedPayloadLines.push({
          purchaseOrderItemId: poItem.id,
          productId: poItem.productId,
          receivedQuantityMilli: line.receivedQuantityMilli,
          unitCostMinor: line.unitCostMinor,
          movementId,
          historyId,
        });
      }

      const refreshedItems = tx
        .select()
        .from(purchaseOrderItems)
        .where(
          and(
            eq(purchaseOrderItems.organizationId, input.organizationId),
            eq(purchaseOrderItems.purchaseOrderId, input.purchaseOrderId),
          ),
        )
        .all();

      const allReceived = refreshedItems.every(
        (item) => item.receivedQuantityMilli >= item.orderedQuantityMilli,
      );
      const nextStatus = allReceived ? 'received' : 'partially_received';

      let nextTotalMinor: MinorUnits = 0;
      for (const item of refreshedItems) {
        nextTotalMinor = addMinor(nextTotalMinor, item.lineTotalMinor);
      }

      tx.update(purchaseOrders)
        .set({
          status: nextStatus,
          totalMinor: nextTotalMinor,
          receivedAt: allReceived ? nowMs : orderRow.receivedAt,
          updatedAt: nowMs,
        })
        .where(
          and(
            eq(purchaseOrders.organizationId, input.organizationId),
            eq(purchaseOrders.id, input.purchaseOrderId),
          ),
        )
        .run();

      // 4. Enqueue purchase_order.receive in sync_outbox
      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'purchase_order',
          aggregateId: orderRow.id,
          operationType: 'purchase_order.receive',
          payloadJson: JSON.stringify({
            purchaseOrderId: orderRow.id,
            organizationId: input.organizationId,
            supplierId: orderRow.supplierId,
            status: nextStatus,
            lines: receivedPayloadLines,
            receivedAt: nowMs,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      const detail = this.getDetailInTx(tx, input.organizationId, input.purchaseOrderId);
      if (!detail) {
        throw new Error('Mal kabul sonrası sipariş okunamadı.');
      }
      return detail;
    });
  }

  cancelPurchaseOrder(organizationId: string, purchaseOrderId: string): PurchaseOrder {
    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(purchaseOrders)
        .where(
          and(
            eq(purchaseOrders.organizationId, organizationId),
            eq(purchaseOrders.id, purchaseOrderId),
          ),
        )
        .get();

      if (!existing) {
        throw new Error('Sipariş bulunamadı.');
      }
      if (existing.status === 'received' || existing.status === 'partially_received') {
        throw new Error('Mal kabulü yapılmış sipariş iptal edilemez.');
      }

      tx.update(purchaseOrders)
        .set({ status: 'cancelled', updatedAt: nowMs })
        .where(
          and(
            eq(purchaseOrders.organizationId, organizationId),
            eq(purchaseOrders.id, purchaseOrderId),
          ),
        )
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId,
          aggregateType: 'purchase_order',
          aggregateId: purchaseOrderId,
          operationType: 'purchase_order.cancel',
          payloadJson: JSON.stringify({
            purchaseOrderId,
            organizationId,
            updatedAt: nowMs,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      const updated = tx
        .select()
        .from(purchaseOrders)
        .where(
          and(
            eq(purchaseOrders.organizationId, organizationId),
            eq(purchaseOrders.id, purchaseOrderId),
          ),
        )
        .get();

      if (!updated) {
        throw new Error('Sipariş güncellenemedi.');
      }
      return mapOrder(updated);
    });
  }

  private getDetailInTx(
    tx: Pick<LocalDrizzleDb, 'select'>,
    organizationId: string,
    purchaseOrderId: string,
  ): PurchaseOrderDetail | null {
    const orderRow = tx
      .select()
      .from(purchaseOrders)
      .where(
        and(
          eq(purchaseOrders.organizationId, organizationId),
          eq(purchaseOrders.id, purchaseOrderId),
        ),
      )
      .get();
    if (!orderRow) {
      return null;
    }

    const itemRows = tx
      .select()
      .from(purchaseOrderItems)
      .where(
        and(
          eq(purchaseOrderItems.organizationId, organizationId),
          eq(purchaseOrderItems.purchaseOrderId, purchaseOrderId),
        ),
      )
      .all();

    return {
      order: mapOrder(orderRow),
      items: itemRows.map(mapOrderItem),
    };
  }
}
