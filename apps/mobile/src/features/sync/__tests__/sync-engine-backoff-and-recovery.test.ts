import {
  computeExponentialBackoffMs,
  DrizzleSyncOutboxRepository,
  SyncEngine,
  type SyncOutboxRecord,
  type SyncTransport,
  type SyncTransportResult,
} from '@/features/sync';
import { createUuidV7 } from '@/shared/domain/ids';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

describe('SyncEngine Backoff, Crash Recovery & Conflict Preservation (FT-06, T-03/T-04)', () => {
  it('applies bounded exponential backoff on transient errors, never drops completed sales, and recovers processing rows', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      await runStartupMigrations({ sqlite: handle.sqlite, db: handle.db });

      const orgId = createUuidV7();
      handle.db
        .insert(organizations)
        .values({
          id: orgId,
          name: 'Bereket Market',
          taxOffice: null,
          taxNumber: null,
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
          createdAt: 1_765_000_000_000,
          updatedAt: 1_765_000_000_000,
        })
        .run();

      let clock = 1_765_000_001_000;
      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);
      const opSale = createUuidV7(clock);
      const row = outboxRepo.enqueue({
        operationId: opSale,
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-offline-99',
        operationType: 'sale.create',
        payload: { sale: { id: 'sale-offline-99', totalMinor: 12_500 } },
        nowMs: clock,
      });

      let mode: SyncTransportResult = {
        kind: 'transient_error',
        message: 'Ağ zaman aşımı (503)',
      };
      const pushedOps: string[] = [];
      const mockTransport: SyncTransport = {
        async pushOperation(rec: SyncOutboxRecord): Promise<SyncTransportResult> {
          pushedOps.push(rec.operationId);
          return mode;
        },
      };

      const engine = new SyncEngine({
        outboxRepo,
        transport: mockTransport,
        maxRetries: 4,
        baseBackoffMs: 2000,
        maxBackoffMs: 60_000,
        now: () => clock,
      });

      // Attempt 1 -> transient error -> status 'failed', retryCount = 1, nextRetryAt = clock + 2000
      const run1 = await engine.syncOrganization(orgId);
      expect(run1.failedCount).toBe(1);
      expect(run1.syncedCount).toBe(0);
      const after1 = outboxRepo.findByOperationId(opSale);
      expect(after1?.status).toBe('failed');
      expect(after1?.retryCount).toBe(1);
      expect(after1?.nextRetryAt).toBe(clock + computeExponentialBackoffMs(0, 2000, 60_000));

      // Before nextRetryAt (+1000ms), row is NOT retried prematurely
      clock += 1000;
      const runTooEarly = await engine.syncOrganization(orgId);
      expect(runTooEarly.processedCount).toBe(0);

      // After nextRetryAt (+1500ms => +2500ms total), transport succeeds -> synced!
      clock += 1500;
      mode = { kind: 'applied' };
      const run2 = await engine.syncOrganization(orgId);
      expect(run2.syncedCount).toBe(1);
      expect(outboxRepo.findByOperationId(opSale)?.status).toBe('synced');

      // Crash recovery: enqueue another sale, mark it 'processing' (simulating mid-flush kill)
      const opCrash = createUuidV7(clock + 100);
      const crashRow = outboxRepo.enqueue({
        operationId: opCrash,
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-crash-1',
        operationType: 'sale.create',
        payload: { sale: { id: 'sale-crash-1', totalMinor: 8_000 } },
        nowMs: clock + 100,
      });
      outboxRepo.markProcessing(crashRow.id, clock + 200);

      clock += 500;
      const runRecovery = await engine.syncOrganization(orgId);
      expect(runRecovery.recoveredCount).toBe(1);
      expect(runRecovery.syncedCount).toBe(1);
      expect(outboxRepo.findByOperationId(opCrash)?.status).toBe('synced');

      // Explicit conflict -> escalates to dead_letter with lastError, never deleted; manual retry works
      const opConflict = createUuidV7(clock + 100);
      const conflictRow = outboxRepo.enqueue({
        operationId: opConflict,
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-conflict-1',
        operationType: 'sale.create',
        payload: { sale: { id: 'sale-conflict-1', totalMinor: 5_000 } },
        nowMs: clock + 100,
      });
      mode = {
        kind: 'conflict',
        code: '23503',
        message: 'Ürün sunucuda bulunamadı',
      };
      const runConflict = await engine.syncOrganization(orgId);
      expect(runConflict.deadLetterCount).toBe(1);
      const dead = outboxRepo.findByOperationId(opConflict);
      expect(dead?.status).toBe('dead_letter');
      expect(dead?.lastError).toContain('23503');

      // Manual retry resets to pending and succeeds once resolved
      outboxRepo.retryRow(conflictRow.id, clock + 200);
      mode = { kind: 'applied' };
      const runManualRetry = await engine.syncOrganization(orgId);
      expect(runManualRetry.syncedCount).toBe(1);
      expect(outboxRepo.findByOperationId(opConflict)?.status).toBe('synced');
      expect(row.id).toBeTruthy();
    } finally {
      handle.close();
    }
  });
});
