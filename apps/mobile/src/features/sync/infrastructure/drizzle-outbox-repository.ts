import { and, asc, desc, eq, isNull, lte, ne, or, sql } from 'drizzle-orm';

import {
  type EnqueueSyncOutboxInput,
  type SyncOutboxRecord,
  type SyncOutboxRepository,
  type SyncOutboxStatusCounts,
} from '@/features/sync/domain/outbox';
import { createUuidV7 } from '@/shared/domain/ids';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import { syncOutbox } from '@/shared/infrastructure/db/schema';

function mapRow(row: typeof syncOutbox.$inferSelect): SyncOutboxRecord {
  return {
    id: row.id,
    operationId: row.operationId,
    organizationId: row.organizationId,
    aggregateType: row.aggregateType,
    aggregateId: row.aggregateId,
    operationType: row.operationType,
    payloadJson: row.payloadJson,
    status: row.status,
    retryCount: row.retryCount,
    nextRetryAt: row.nextRetryAt,
    lastError: row.lastError,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class DrizzleSyncOutboxRepository implements SyncOutboxRepository {
  private readonly db: LocalDrizzleDb;

  constructor(db: LocalDrizzleDb) {
    this.db = db;
  }

  enqueue(input: EnqueueSyncOutboxInput): SyncOutboxRecord {
    const nowMs = input.nowMs ?? Date.now();
    const id = input.id ?? createUuidV7(nowMs);
    const payloadJson = JSON.stringify(input.payload);

    const record: typeof syncOutbox.$inferInsert = {
      id,
      operationId: input.operationId,
      organizationId: input.organizationId,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      operationType: input.operationType,
      payloadJson,
      status: 'pending',
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: nowMs,
      updatedAt: nowMs,
    };

    this.db.insert(syncOutbox).values(record).run();

    const inserted = this.findByOperationId(input.operationId);
    if (!inserted) {
      throw new Error(`Failed to read back inserted sync_outbox row (${input.operationId})`);
    }
    return inserted;
  }

  findByOperationId(operationId: string): SyncOutboxRecord | null {
    const row = this.db
      .select()
      .from(syncOutbox)
      .where(eq(syncOutbox.operationId, operationId))
      .get();
    return row ? mapRow(row) : null;
  }

  listReadyForOrganization(
    organizationId: string,
    nowMs: number,
    limit = 50,
  ): SyncOutboxRecord[] {
    const rows = this.db
      .select()
      .from(syncOutbox)
      .where(
        and(
          eq(syncOutbox.organizationId, organizationId),
          or(eq(syncOutbox.status, 'pending'), eq(syncOutbox.status, 'failed')),
          or(isNull(syncOutbox.nextRetryAt), lte(syncOutbox.nextRetryAt, nowMs)),
        ),
      )
      .orderBy(asc(syncOutbox.createdAt))
      .limit(limit)
      .all();

    return rows.map(mapRow);
  }

  markProcessing(id: string, nowMs: number = Date.now()): void {
    this.db
      .update(syncOutbox)
      .set({ status: 'processing', updatedAt: nowMs })
      .where(eq(syncOutbox.id, id))
      .run();
  }

  markSynced(id: string, nowMs: number = Date.now()): void {
    this.db
      .update(syncOutbox)
      .set({ status: 'synced', lastError: null, nextRetryAt: null, updatedAt: nowMs })
      .where(eq(syncOutbox.id, id))
      .run();
  }

  markFailed(
    id: string,
    errorMessage: string,
    nextRetryAt: number,
    nowMs: number = Date.now(),
  ): void {
    this.db
      .update(syncOutbox)
      .set({
        status: 'failed',
        retryCount: sql`${syncOutbox.retryCount} + 1`,
        lastError: errorMessage,
        nextRetryAt,
        updatedAt: nowMs,
      })
      .where(eq(syncOutbox.id, id))
      .run();
  }

  markDeadLetter(id: string, errorMessage: string, nowMs: number = Date.now()): void {
    this.db
      .update(syncOutbox)
      .set({
        status: 'dead_letter',
        lastError: errorMessage,
        nextRetryAt: null,
        updatedAt: nowMs,
      })
      .where(eq(syncOutbox.id, id))
      .run();
  }

  recoverStaleProcessing(organizationId: string, nowMs: number = Date.now()): number {
    const stale = this.db
      .select({ id: syncOutbox.id })
      .from(syncOutbox)
      .where(
        and(
          eq(syncOutbox.organizationId, organizationId),
          eq(syncOutbox.status, 'processing'),
        ),
      )
      .all();

    if (stale.length === 0) {
      return 0;
    }

    this.db
      .update(syncOutbox)
      .set({ status: 'pending', updatedAt: nowMs })
      .where(
        and(
          eq(syncOutbox.organizationId, organizationId),
          eq(syncOutbox.status, 'processing'),
        ),
      )
      .run();

    return stale.length;
  }

  retryRow(id: string, nowMs: number = Date.now()): void {
    this.db
      .update(syncOutbox)
      .set({
        status: 'pending',
        retryCount: 0,
        nextRetryAt: null,
        lastError: null,
        updatedAt: nowMs,
      })
      .where(eq(syncOutbox.id, id))
      .run();
  }

  listUnresolvedForOrganization(organizationId: string, limit = 100): SyncOutboxRecord[] {
    const rows = this.db
      .select()
      .from(syncOutbox)
      .where(
        and(
          eq(syncOutbox.organizationId, organizationId),
          ne(syncOutbox.status, 'synced'),
        ),
      )
      .orderBy(desc(syncOutbox.createdAt))
      .limit(limit)
      .all();

    return rows.map(mapRow);
  }

  countByStatus(organizationId: string): SyncOutboxStatusCounts {
    const rows = this.db
      .select({
        status: syncOutbox.status,
        count: sql<number>`count(*)`,
      })
      .from(syncOutbox)
      .where(eq(syncOutbox.organizationId, organizationId))
      .groupBy(syncOutbox.status)
      .all();

    const counts: Record<keyof SyncOutboxStatusCounts, number> = {
      pending: 0,
      processing: 0,
      synced: 0,
      failed: 0,
      dead_letter: 0,
    };

    for (const row of rows) {
      counts[row.status] = Number(row.count);
    }
    return counts;
  }
}
