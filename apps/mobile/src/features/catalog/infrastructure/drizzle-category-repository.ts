import { and, asc, eq } from 'drizzle-orm';

import { type Category } from '@/features/catalog/domain/entities';
import {
  type CategoryRepository,
  type CreateCategoryInput,
  type UpdateCategoryInput,
} from '@/features/catalog/domain/ports';
import { createUuidV7 } from '@/shared/domain/ids';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import { categories, syncOutbox } from '@/shared/infrastructure/db/schema';

function mapRow(row: typeof categories.$inferSelect): Category {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    sortOrder: row.sortOrder,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class DrizzleCategoryRepository implements CategoryRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  listForOrganization(organizationId: string, includeArchived = false): Category[] {
    const conditions = [eq(categories.organizationId, organizationId)];
    if (!includeArchived) {
      conditions.push(eq(categories.isArchived, false));
    }

    const rows = this.db
      .select()
      .from(categories)
      .where(and(...conditions))
      .orderBy(asc(categories.sortOrder), asc(categories.name))
      .all();

    return rows.map(mapRow);
  }

  create(input: CreateCategoryInput): Category {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Kategori adı boş olamaz.');
    }
    const nowMs = this.now();
    const id = input.id ?? createUuidV7(nowMs);
    const sortOrder = input.sortOrder ?? 0;

    return this.db.transaction((tx) => {
      tx.insert(categories)
        .values({
          id,
          organizationId: input.organizationId,
          name: cleanName,
          sortOrder,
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
          aggregateType: 'category',
          aggregateId: id,
          operationType: 'category.upsert',
          payloadJson: JSON.stringify({
            id,
            organizationId: input.organizationId,
            name: cleanName,
            sortOrder,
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
        .from(categories)
        .where(and(eq(categories.organizationId, input.organizationId), eq(categories.id, id)))
        .get();

      if (!inserted) {
        throw new Error('Kategori kaydedilemedi.');
      }
      return mapRow(inserted);
    });
  }

  update(input: UpdateCategoryInput): Category {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Kategori adı boş olamaz.');
    }
    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.organizationId, input.organizationId),
            eq(categories.id, input.id),
          ),
        )
        .get();

      if (!existing) {
        throw new Error('Güncellenecek kategori bulunamadı.');
      }

      const sortOrder = input.sortOrder ?? existing.sortOrder;

      tx.update(categories)
        .set({ name: cleanName, sortOrder, updatedAt: nowMs })
        .where(
          and(
            eq(categories.organizationId, input.organizationId),
            eq(categories.id, input.id),
          ),
        )
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'category',
          aggregateId: input.id,
          operationType: 'category.upsert',
          payloadJson: JSON.stringify({
            id: input.id,
            organizationId: input.organizationId,
            name: cleanName,
            sortOrder,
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
        .from(categories)
        .where(
          and(
            eq(categories.organizationId, input.organizationId),
            eq(categories.id, input.id),
          ),
        )
        .get();

      if (!updated) {
        throw new Error('Kategori güncellenemedi.');
      }
      return mapRow(updated);
    });
  }

  setArchived(organizationId: string, categoryId: string, isArchived: boolean): Category {
    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(categories)
        .where(and(eq(categories.organizationId, organizationId), eq(categories.id, categoryId)))
        .get();

      if (!existing) {
        throw new Error('Kategori bulunamadı.');
      }

      tx.update(categories)
        .set({ isArchived, updatedAt: nowMs })
        .where(and(eq(categories.organizationId, organizationId), eq(categories.id, categoryId)))
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId,
          aggregateType: 'category',
          aggregateId: categoryId,
          operationType: 'category.archive',
          payloadJson: JSON.stringify({
            id: categoryId,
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
        .from(categories)
        .where(and(eq(categories.organizationId, organizationId), eq(categories.id, categoryId)))
        .get();

      if (!updated) {
        throw new Error('Kategori güncellenemedi.');
      }
      return mapRow(updated);
    });
  }
}
