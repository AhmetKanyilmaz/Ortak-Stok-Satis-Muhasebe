import { and, asc, eq, like, or } from 'drizzle-orm';

import { normalizeBarcode } from '@/features/catalog/domain/barcode';
import { type Product, type VatRatePercent } from '@/features/catalog/domain/entities';
import {
  type ProductRepository,
  type ProductSearchFilter,
  type UpsertProductInput,
} from '@/features/catalog/domain/ports';
import { createUuidV7 } from '@/shared/domain/ids';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import { products, syncOutbox } from '@/shared/infrastructure/db/schema';

function mapVatRate(rate: number): VatRatePercent {
  if (rate === 0 || rate === 1 || rate === 10 || rate === 20) {
    return rate;
  }
  return 20;
}

function mapRow(row: typeof products.$inferSelect): Product {
  return {
    id: row.id,
    organizationId: row.organizationId,
    categoryId: row.categoryId,
    name: row.name,
    barcode: row.barcode,
    sku: row.sku,
    purchasePriceMinor: row.purchasePriceMinor,
    salePriceMinor: row.salePriceMinor,
    vatRatePercent: mapVatRate(row.vatRatePercent),
    unit: row.unit,
    minStockMilli: row.minStockMilli,
    imageUri: row.imageUri,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    currency: 'TRY',
  };
}

function normalizeOptionalBarcode(barcode: string | null): string | null {
  if (!barcode || !barcode.trim()) {
    return null;
  }
  return normalizeBarcode(barcode, 'manual').canonical;
}

function normalizeOptionalSku(sku: string | null): string | null {
  if (!sku || !sku.trim()) {
    return null;
  }
  return sku.trim();
}

export class DrizzleProductRepository implements ProductRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  list(organizationId: string, filter: ProductSearchFilter = {}): Product[] {
    const conditions = [eq(products.organizationId, organizationId)];

    if (filter.onlyArchived) {
      conditions.push(eq(products.isArchived, true));
    } else if (!filter.includeArchived) {
      conditions.push(eq(products.isArchived, false));
    }

    if (filter.categoryId) {
      conditions.push(eq(products.categoryId, filter.categoryId));
    }

    const queryText = filter.query?.trim();
    if (queryText) {
      const pattern = `%${queryText}%`;
      const searchCond = or(
        like(products.name, pattern),
        like(products.barcode, pattern),
        like(products.sku, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const rows = this.db
      .select()
      .from(products)
      .where(and(...conditions))
      .orderBy(asc(products.name))
      .limit(filter.limit ?? 200)
      .all();

    return rows.map(mapRow);
  }

  findById(organizationId: string, productId: string): Product | null {
    const row = this.db
      .select()
      .from(products)
      .where(and(eq(products.organizationId, organizationId), eq(products.id, productId)))
      .get();
    return row ? mapRow(row) : null;
  }

  findByBarcode(organizationId: string, rawOrNormalizedBarcode: string): Product | null {
    const trimmed = rawOrNormalizedBarcode.trim();
    if (!trimmed) {
      return null;
    }

    let lookupCode = trimmed;
    try {
      lookupCode = normalizeBarcode(trimmed, 'manual').canonical;
    } catch {
      lookupCode = trimmed;
    }

    const row = this.db
      .select()
      .from(products)
      .where(
        and(
          eq(products.organizationId, organizationId),
          eq(products.barcode, lookupCode),
          eq(products.isArchived, false),
        ),
      )
      .get();

    return row ? mapRow(row) : null;
  }

  create(input: UpsertProductInput): Product {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Ürün adı boş olamaz.');
    }

    const nowMs = this.now();
    const id = input.id ?? createUuidV7(nowMs);
    const barcode = normalizeOptionalBarcode(input.barcode);
    const sku = normalizeOptionalSku(input.sku);
    const imageUri = input.imageUri?.trim() || null;

    return this.db.transaction((tx) => {
      tx.insert(products)
        .values({
          id,
          organizationId: input.organizationId,
          categoryId: input.categoryId,
          name: cleanName,
          barcode,
          sku,
          purchasePriceMinor: input.purchasePriceMinor,
          salePriceMinor: input.salePriceMinor,
          vatRatePercent: input.vatRatePercent,
          unit: input.unit,
          minStockMilli: input.minStockMilli,
          imageUri,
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
          aggregateType: 'product',
          aggregateId: id,
          operationType: 'product.upsert',
          payloadJson: JSON.stringify({
            id,
            organizationId: input.organizationId,
            categoryId: input.categoryId,
            name: cleanName,
            barcode,
            sku,
            purchasePriceMinor: input.purchasePriceMinor,
            salePriceMinor: input.salePriceMinor,
            vatRatePercent: input.vatRatePercent,
            unit: input.unit,
            minStockMilli: input.minStockMilli,
            imageUri,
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
        .from(products)
        .where(and(eq(products.organizationId, input.organizationId), eq(products.id, id)))
        .get();

      if (!inserted) {
        throw new Error('Ürün kaydedilemedi.');
      }
      return mapRow(inserted);
    });
  }

  update(input: UpsertProductInput & { readonly id: string }): Product {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Ürün adı boş olamaz.');
    }

    const nowMs = this.now();
    const barcode = normalizeOptionalBarcode(input.barcode);
    const sku = normalizeOptionalSku(input.sku);
    const imageUri = input.imageUri?.trim() || null;

    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(products)
        .where(and(eq(products.organizationId, input.organizationId), eq(products.id, input.id)))
        .get();

      if (!existing) {
        throw new Error('Güncellenecek ürün bulunamadı.');
      }

      tx.update(products)
        .set({
          categoryId: input.categoryId,
          name: cleanName,
          barcode,
          sku,
          purchasePriceMinor: input.purchasePriceMinor,
          salePriceMinor: input.salePriceMinor,
          vatRatePercent: input.vatRatePercent,
          unit: input.unit,
          minStockMilli: input.minStockMilli,
          imageUri,
          updatedAt: nowMs,
        })
        .where(and(eq(products.organizationId, input.organizationId), eq(products.id, input.id)))
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'product',
          aggregateId: input.id,
          operationType: 'product.upsert',
          payloadJson: JSON.stringify({
            id: input.id,
            organizationId: input.organizationId,
            categoryId: input.categoryId,
            name: cleanName,
            barcode,
            sku,
            purchasePriceMinor: input.purchasePriceMinor,
            salePriceMinor: input.salePriceMinor,
            vatRatePercent: input.vatRatePercent,
            unit: input.unit,
            minStockMilli: input.minStockMilli,
            imageUri,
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
        .from(products)
        .where(and(eq(products.organizationId, input.organizationId), eq(products.id, input.id)))
        .get();

      if (!updated) {
        throw new Error('Ürün güncellenemedi.');
      }
      return mapRow(updated);
    });
  }

  setArchived(organizationId: string, productId: string, isArchived: boolean): Product {
    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(products)
        .where(and(eq(products.organizationId, organizationId), eq(products.id, productId)))
        .get();

      if (!existing) {
        throw new Error('Ürün bulunamadı.');
      }

      tx.update(products)
        .set({ isArchived, updatedAt: nowMs })
        .where(and(eq(products.organizationId, organizationId), eq(products.id, productId)))
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId,
          aggregateType: 'product',
          aggregateId: productId,
          operationType: 'product.archive',
          payloadJson: JSON.stringify({
            id: productId,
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
        .from(products)
        .where(and(eq(products.organizationId, organizationId), eq(products.id, productId)))
        .get();

      if (!updated) {
        throw new Error('Ürün güncellenemedi.');
      }
      return mapRow(updated);
    });
  }
}
