import { and, asc, desc, eq } from 'drizzle-orm';

import { computeSupplierDebtBalance } from '@/features/suppliers/domain/analytics';
import {
  type ProductSupplierLink,
  type PurchasePriceHistoryEntry,
  type Supplier,
  type SupplierDebtSummary,
  type SupplierPayment,
} from '@/features/suppliers/domain/entities';
import {
  type RecordSupplierPaymentInput,
  type SupplierRepository,
  type UpsertProductSupplierInput,
  type UpsertSupplierInput,
} from '@/features/suppliers/domain/ports';
import { createUuidV7 } from '@/shared/domain/ids';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import {
  productSuppliers,
  purchaseOrderItems,
  purchaseOrders,
  purchasePriceHistory,
  supplierPayments,
  suppliers,
  syncOutbox,
} from '@/shared/infrastructure/db/schema';

function mapSupplier(row: typeof suppliers.$inferSelect): Supplier {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    contactName: row.contactName,
    phone: row.phone,
    email: row.email,
    taxNumber: row.taxNumber,
    address: row.address,
    note: row.note,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapProductSupplier(row: typeof productSuppliers.$inferSelect): ProductSupplierLink {
  return {
    id: row.id,
    organizationId: row.organizationId,
    productId: row.productId,
    supplierId: row.supplierId,
    supplierSku: row.supplierSku,
    lastPurchasePriceMinor: row.lastPurchasePriceMinor,
    leadTimeDays: row.leadTimeDays,
    isPreferred: row.isPreferred,
    updatedAt: row.updatedAt,
  };
}

function mapPriceHistory(row: typeof purchasePriceHistory.$inferSelect): PurchasePriceHistoryEntry {
  return {
    id: row.id,
    organizationId: row.organizationId,
    productId: row.productId,
    supplierId: row.supplierId,
    purchaseOrderId: row.purchaseOrderId,
    unitCostMinor: row.unitCostMinor,
    quantityMilli: row.quantityMilli,
    recordedAt: row.recordedAt,
  };
}

function mapPayment(row: typeof supplierPayments.$inferSelect): SupplierPayment {
  return {
    id: row.id,
    organizationId: row.organizationId,
    supplierId: row.supplierId,
    purchaseOrderId: row.purchaseOrderId,
    amountMinor: row.amountMinor,
    method: row.method,
    note: row.note,
    paidAt: row.paidAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

export class DrizzleSupplierRepository implements SupplierRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  listSuppliers(organizationId: string, includeArchived = false): Supplier[] {
    const conditions = [eq(suppliers.organizationId, organizationId)];
    if (!includeArchived) {
      conditions.push(eq(suppliers.isArchived, false));
    }

    return this.db
      .select()
      .from(suppliers)
      .where(and(...conditions))
      .orderBy(asc(suppliers.name))
      .all()
      .map(mapSupplier);
  }

  findSupplierById(organizationId: string, supplierId: string): Supplier | null {
    const row = this.db
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.organizationId, organizationId), eq(suppliers.id, supplierId)))
      .get();
    return row ? mapSupplier(row) : null;
  }

  createSupplier(input: UpsertSupplierInput): Supplier {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Tedarikçi adı boş olamaz.');
    }
    const nowMs = this.now();
    const id = input.id ?? createUuidV7(nowMs);

    return this.db.transaction((tx) => {
      tx.insert(suppliers)
        .values({
          id,
          organizationId: input.organizationId,
          name: cleanName,
          contactName: input.contactName?.trim() || null,
          phone: input.phone?.trim() || null,
          email: input.email?.trim() || null,
          taxNumber: input.taxNumber?.trim() || null,
          address: input.address?.trim() || null,
          note: input.note?.trim() || null,
          isArchived: false,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'supplier',
          aggregateId: id,
          operationType: 'supplier.upsert',
          payloadJson: JSON.stringify({
            id,
            organizationId: input.organizationId,
            name: cleanName,
            contactName: input.contactName?.trim() || null,
            phone: input.phone?.trim() || null,
            email: input.email?.trim() || null,
            taxNumber: input.taxNumber?.trim() || null,
            address: input.address?.trim() || null,
            note: input.note?.trim() || null,
            isArchived: false,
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

      const inserted = tx
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.organizationId, input.organizationId), eq(suppliers.id, id)))
        .get();
      if (!inserted) {
        throw new Error('Tedarikçi kaydedilemedi.');
      }
      return mapSupplier(inserted);
    });
  }

  updateSupplier(input: UpsertSupplierInput & { readonly id: string }): Supplier {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Tedarikçi adı boş olamaz.');
    }
    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.organizationId, input.organizationId), eq(suppliers.id, input.id)))
        .get();
      if (!existing) {
        throw new Error('Güncellenecek tedarikçi bulunamadı.');
      }

      tx.update(suppliers)
        .set({
          name: cleanName,
          contactName: input.contactName?.trim() || null,
          phone: input.phone?.trim() || null,
          email: input.email?.trim() || null,
          taxNumber: input.taxNumber?.trim() || null,
          address: input.address?.trim() || null,
          note: input.note?.trim() || null,
          updatedAt: nowMs,
        })
        .where(and(eq(suppliers.organizationId, input.organizationId), eq(suppliers.id, input.id)))
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'supplier',
          aggregateId: input.id,
          operationType: 'supplier.upsert',
          payloadJson: JSON.stringify({
            id: input.id,
            organizationId: input.organizationId,
            name: cleanName,
            contactName: input.contactName?.trim() || null,
            phone: input.phone?.trim() || null,
            email: input.email?.trim() || null,
            taxNumber: input.taxNumber?.trim() || null,
            address: input.address?.trim() || null,
            note: input.note?.trim() || null,
            isArchived: existing.isArchived,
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
        .from(suppliers)
        .where(and(eq(suppliers.organizationId, input.organizationId), eq(suppliers.id, input.id)))
        .get();
      if (!updated) {
        throw new Error('Tedarikçi güncellenemedi.');
      }
      return mapSupplier(updated);
    });
  }

  setArchived(organizationId: string, supplierId: string, isArchived: boolean): Supplier {
    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.organizationId, organizationId), eq(suppliers.id, supplierId)))
        .get();
      if (!existing) {
        throw new Error('Tedarikçi bulunamadı.');
      }

      tx.update(suppliers)
        .set({ isArchived, updatedAt: nowMs })
        .where(and(eq(suppliers.organizationId, organizationId), eq(suppliers.id, supplierId)))
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId,
          aggregateType: 'supplier',
          aggregateId: supplierId,
          operationType: 'supplier.archive',
          payloadJson: JSON.stringify({
            id: supplierId,
            organizationId,
            isArchived,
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
        .from(suppliers)
        .where(and(eq(suppliers.organizationId, organizationId), eq(suppliers.id, supplierId)))
        .get();
      if (!updated) {
        throw new Error('Tedarikçi güncellenemedi.');
      }
      return mapSupplier(updated);
    });
  }

  upsertProductSupplier(input: UpsertProductSupplierInput): ProductSupplierLink {
    const nowMs = this.now();
    const id = createUuidV7(nowMs);

    return this.db.transaction((tx) => {
      tx.insert(productSuppliers)
        .values({
          id,
          organizationId: input.organizationId,
          productId: input.productId,
          supplierId: input.supplierId,
          supplierSku: input.supplierSku?.trim() || null,
          lastPurchasePriceMinor: input.lastPurchasePriceMinor,
          leadTimeDays: input.leadTimeDays ?? null,
          isPreferred: input.isPreferred ?? false,
          updatedAt: nowMs,
        })
        .onConflictDoUpdate({
          target: [
            productSuppliers.organizationId,
            productSuppliers.productId,
            productSuppliers.supplierId,
          ],
          set: {
            supplierSku: input.supplierSku?.trim() || null,
            lastPurchasePriceMinor: input.lastPurchasePriceMinor,
            leadTimeDays: input.leadTimeDays ?? null,
            isPreferred: input.isPreferred ?? false,
            updatedAt: nowMs,
          },
        })
        .run();

      const saved = tx
        .select()
        .from(productSuppliers)
        .where(
          and(
            eq(productSuppliers.organizationId, input.organizationId),
            eq(productSuppliers.productId, input.productId),
            eq(productSuppliers.supplierId, input.supplierId),
          ),
        )
        .get();

      if (!saved) {
        throw new Error('Ürün-tedarikçi eşleşmesi kaydedilemedi.');
      }

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'product_supplier',
          aggregateId: saved.id,
          operationType: 'product_supplier.upsert',
          payloadJson: JSON.stringify({
            id: saved.id,
            organizationId: input.organizationId,
            productId: input.productId,
            supplierId: input.supplierId,
            supplierSku: saved.supplierSku,
            lastPurchasePriceMinor: saved.lastPurchasePriceMinor,
            leadTimeDays: saved.leadTimeDays,
            isPreferred: saved.isPreferred,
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

      return mapProductSupplier(saved);
    });
  }

  listAllProductSupplierLinks(organizationId: string): ProductSupplierLink[] {
    return this.db
      .select()
      .from(productSuppliers)
      .where(eq(productSuppliers.organizationId, organizationId))
      .all()
      .map(mapProductSupplier);
  }

  listProductSuppliersForProduct(organizationId: string, productId: string): ProductSupplierLink[] {
    return this.db
      .select()
      .from(productSuppliers)
      .where(
        and(
          eq(productSuppliers.organizationId, organizationId),
          eq(productSuppliers.productId, productId),
        ),
      )
      .orderBy(asc(productSuppliers.lastPurchasePriceMinor))
      .all()
      .map(mapProductSupplier);
  }

  listProductSuppliersForSupplier(organizationId: string, supplierId: string): ProductSupplierLink[] {
    return this.db
      .select()
      .from(productSuppliers)
      .where(
        and(
          eq(productSuppliers.organizationId, organizationId),
          eq(productSuppliers.supplierId, supplierId),
        ),
      )
      .all()
      .map(mapProductSupplier);
  }

  listPriceHistoryForProduct(
    organizationId: string,
    productId: string,
    limit = 50,
  ): PurchasePriceHistoryEntry[] {
    return this.db
      .select()
      .from(purchasePriceHistory)
      .where(
        and(
          eq(purchasePriceHistory.organizationId, organizationId),
          eq(purchasePriceHistory.productId, productId),
        ),
      )
      .orderBy(desc(purchasePriceHistory.recordedAt))
      .limit(limit)
      .all()
      .map(mapPriceHistory);
  }

  listPriceHistoryForSupplier(
    organizationId: string,
    supplierId: string,
    limit = 50,
  ): PurchasePriceHistoryEntry[] {
    return this.db
      .select()
      .from(purchasePriceHistory)
      .where(
        and(
          eq(purchasePriceHistory.organizationId, organizationId),
          eq(purchasePriceHistory.supplierId, supplierId),
        ),
      )
      .orderBy(desc(purchasePriceHistory.recordedAt))
      .limit(limit)
      .all()
      .map(mapPriceHistory);
  }

  recordSupplierPayment(input: RecordSupplierPaymentInput): SupplierPayment {
    if (input.amountMinor <= 0) {
      throw new Error('Ödeme tutarı sıfırdan büyük olmalıdır.');
    }
    const nowMs = this.now();
    const id = createUuidV7(nowMs);
    const cleanNote = input.note?.trim() || null;

    return this.db.transaction((tx) => {
      tx.insert(supplierPayments)
        .values({
          id,
          organizationId: input.organizationId,
          supplierId: input.supplierId,
          purchaseOrderId: input.purchaseOrderId ?? null,
          amountMinor: input.amountMinor,
          method: input.method,
          note: cleanNote,
          paidAt: nowMs,
          createdBy: input.createdBy ?? null,
          createdAt: nowMs,
        })
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'supplier_payment',
          aggregateId: id,
          operationType: 'supplier.payment',
          payloadJson: JSON.stringify({
            id,
            organizationId: input.organizationId,
            supplierId: input.supplierId,
            purchaseOrderId: input.purchaseOrderId ?? null,
            amountMinor: input.amountMinor,
            method: input.method,
            note: cleanNote,
            paidAt: nowMs,
          }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      const inserted = tx
        .select()
        .from(supplierPayments)
        .where(eq(supplierPayments.id, id))
        .get();
      if (!inserted) {
        throw new Error('Tedarikçi ödemesi kaydedilemedi.');
      }
      return mapPayment(inserted);
    });
  }

  listPaymentsForSupplier(organizationId: string, supplierId: string): SupplierPayment[] {
    return this.db
      .select()
      .from(supplierPayments)
      .where(
        and(
          eq(supplierPayments.organizationId, organizationId),
          eq(supplierPayments.supplierId, supplierId),
        ),
      )
      .orderBy(desc(supplierPayments.paidAt))
      .all()
      .map(mapPayment);
  }

  getSupplierDebtSummary(organizationId: string, supplierId: string): SupplierDebtSummary {
    const receivedItems = this.db
      .select({
        receivedQuantityMilli: purchaseOrderItems.receivedQuantityMilli,
        unitCostMinor: purchaseOrderItems.unitCostMinor,
      })
      .from(purchaseOrderItems)
      .innerJoin(purchaseOrders, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
      .where(
        and(
          eq(purchaseOrders.organizationId, organizationId),
          eq(purchaseOrders.supplierId, supplierId),
        ),
      )
      .all();

    const payments = this.db
      .select({ amountMinor: supplierPayments.amountMinor })
      .from(supplierPayments)
      .where(
        and(
          eq(supplierPayments.organizationId, organizationId),
          eq(supplierPayments.supplierId, supplierId),
        ),
      )
      .all();

    return computeSupplierDebtBalance({ receivedItems, payments });
  }

  listDebtSummariesForOrganization(organizationId: string): Record<string, SupplierDebtSummary> {
    const allSuppliers = this.listSuppliers(organizationId, true);
    const result: Record<string, SupplierDebtSummary> = {};
    for (const sup of allSuppliers) {
      result[sup.id] = this.getSupplierDebtSummary(organizationId, sup.id);
    }
    return result;
  }
}
