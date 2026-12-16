import { DrizzleSyncOutboxRepository } from '@/features/sync';
import { createUuidV7 } from '@/shared/domain/ids';
import bundledMigrations, {
  type DrizzleMigrationBundle,
} from '@/shared/infrastructure/db/migrations/migrations';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

import { createInMemoryTestDatabase } from './node-sqlite-test-adapter';

describe('Local SQLite Startup Migration Runner & Sync Outbox (T-10)', () => {
  it('applies initial Drizzle migrations, enables foreign_keys=1, and enforces FK constraints', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      const result = await runStartupMigrations({
        sqlite: handle.sqlite,
        db: handle.db,
      });

      expect(result.status).toBe('ready');
      if (result.status !== 'ready') {
        throw new Error('Expected migration status ready');
      }
      expect(result.appliedPendingMigrations).toBe(true);
      expect(result.recoveredOutboxCount).toBe(0);

      const fkProbe = handle.sqlite.getFirstSync<{ foreign_keys: number }>('PRAGMA foreign_keys;');
      expect(fkProbe?.foreign_keys).toBe(1);

      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);
      expect(() =>
        outboxRepo.enqueue({
          operationId: createUuidV7(),
          organizationId: 'non-existent-org-id',
          aggregateType: 'sale',
          aggregateId: createUuidV7(),
          operationType: 'sale.completed',
          payload: { grandTotalMinor: 12500, currency: 'TRY' },
        }),
      ).toThrow();
    } finally {
      handle.close();
    }
  });

  it('triggers pre-migration backup on schema upgrade and preserves existing tenant & outbox rows', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      const firstBoot = await runStartupMigrations({
        sqlite: handle.sqlite,
        db: handle.db,
      });
      expect(firstBoot.status).toBe('ready');

      const orgId = createUuidV7(1_765_000_000_000);
      const opId = createUuidV7(1_765_000_000_100);

      handle.db
        .insert(organizations)
        .values({
          id: orgId,
          name: 'Bereket Market',
          taxOffice: 'Kadıköy',
          taxNumber: '1234567890',
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
          createdAt: 1_765_000_000_000,
          updatedAt: 1_765_000_000_000,
        })
        .run();

      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);
      outboxRepo.enqueue({
        operationId: opId,
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-001',
        operationType: 'sale.completed',
        payload: { grandTotalMinor: 45000, currency: 'TRY' },
        nowMs: 1_765_000_000_100,
      });

      let backupCalledCount = 0;
      const lastEntry = bundledMigrations.journal.entries[bundledMigrations.journal.entries.length - 1];
      if (!lastEntry) {
        throw new Error('Expected base migration journal entry');
      }
      const nextIdx = bundledMigrations.journal.entries.length;
      const nextKey = `m${nextIdx.toString().padStart(4, '0')}`;

      const upgradedBundle: DrizzleMigrationBundle = {
        journal: {
          entries: [
            ...bundledMigrations.journal.entries,
            {
              idx: nextIdx,
              when: lastEntry.when + 10_000,
              tag: `${nextIdx.toString().padStart(4, '0')}_additive_probe`,
              breakpoints: true,
            },
          ],
        },
        migrations: {
          ...bundledMigrations.migrations,
          [nextKey]: 'CREATE INDEX IF NOT EXISTS `idx_organizations_name` ON `organizations` (`name`);',
        },
      };

      const upgradeBoot = await runStartupMigrations({
        sqlite: handle.sqlite,
        db: handle.db,
        migrations: upgradedBundle,
        onBeforePendingMigrationBackup: () => {
          backupCalledCount += 1;
        },
      });

      expect(upgradeBoot.status).toBe('ready');
      expect(backupCalledCount).toBe(1);

      const preservedOutbox = outboxRepo.findByOperationId(opId);
      expect(preservedOutbox).not.toBeNull();
      expect(preservedOutbox?.payloadJson).toBe(
        JSON.stringify({ grandTotalMinor: 45000, currency: 'TRY' }),
      );
    } finally {
      handle.close();
    }
  });

  it('returns failed status without wiping user data when a pending migration fails', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      await runStartupMigrations({ sqlite: handle.sqlite, db: handle.db });

      const orgId = createUuidV7();
      const opId = createUuidV7();
      handle.db
        .insert(organizations)
        .values({
          id: orgId,
          name: 'Kayıp Olmayan Market',
          taxOffice: null,
          taxNumber: null,
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
          createdAt: 1_765_000_000_000,
          updatedAt: 1_765_000_000_000,
        })
        .run();

      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);
      outboxRepo.enqueue({
        operationId: opId,
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-safe-1',
        operationType: 'sale.completed',
        payload: { grandTotalMinor: 9900, currency: 'TRY' },
      });

      const lastEntry = bundledMigrations.journal.entries[bundledMigrations.journal.entries.length - 1];
      if (!lastEntry) {
        throw new Error('Expected base journal entry');
      }
      const nextIdx = bundledMigrations.journal.entries.length;
      const nextKey = `m${nextIdx.toString().padStart(4, '0')}`;

      const brokenBundle: DrizzleMigrationBundle = {
        journal: {
          entries: [
            ...bundledMigrations.journal.entries,
            {
              idx: nextIdx,
              when: lastEntry.when + 20_000,
              tag: `${nextIdx.toString().padStart(4, '0')}_broken_sql`,
              breakpoints: true,
            },
          ],
        },
        migrations: {
          ...bundledMigrations.migrations,
          [nextKey]: 'ALTER TABLE non_existent_table ADD COLUMN broken integer NOT NULL;',
        },
      };

      const failedBoot = await runStartupMigrations({
        sqlite: handle.sqlite,
        db: handle.db,
        migrations: brokenBundle,
      });

      expect(failedBoot.status).toBe('failed');
      if (failedBoot.status === 'failed') {
        expect(failedBoot.code).toBe('MIGRATION_FAILED');
      }

      // Data-preservation invariant: committed sale in outbox MUST still exist untouched.
      const intactRow = outboxRepo.findByOperationId(opId);
      expect(intactRow).not.toBeNull();
      expect(intactRow?.aggregateId).toBe('sale-safe-1');
    } finally {
      handle.close();
    }
  });

  it('persists sync_outbox lifecycle transitions, enforces unique operation_id, and recovers interrupted processing rows on boot', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      await runStartupMigrations({ sqlite: handle.sqlite, db: handle.db });

      const orgId = createUuidV7();
      handle.db
        .insert(organizations)
        .values({
          id: orgId,
          name: ' Merkez Kırtasiye ',
          taxOffice: null,
          taxNumber: null,
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
          createdAt: 1_765_000_000_000,
          updatedAt: 1_765_000_000_000,
        })
        .run();

      const repo = new DrizzleSyncOutboxRepository(handle.db);
      const op1 = createUuidV7(1_765_000_001_000);
      const op2 = createUuidV7(1_765_000_002_000);
      const op3 = createUuidV7(1_765_000_003_000);

      const item1 = repo.enqueue({
        operationId: op1,
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-1',
        operationType: 'sale.completed',
        payload: { grandTotalMinor: 1500 },
        nowMs: 1_765_000_001_000,
      });
      const item2 = repo.enqueue({
        operationId: op2,
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-2',
        operationType: 'sale.completed',
        payload: { grandTotalMinor: 2500 },
        nowMs: 1_765_000_002_000,
      });
      const item3 = repo.enqueue({
        operationId: op3,
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-3',
        operationType: 'sale.completed',
        payload: { grandTotalMinor: 3500 },
        nowMs: 1_765_000_003_000,
      });

      // Duplicate idempotency key must be rejected by UNIQUE index
      expect(() =>
        repo.enqueue({
          operationId: op1,
          organizationId: orgId,
          aggregateType: 'sale',
          aggregateId: 'sale-1',
          operationType: 'sale.completed',
          payload: { grandTotalMinor: 1500 },
        }),
      ).toThrow();

      // Simulate mid-flush crash on item1 ('processing'), retryable failure on item2, dead_letter on item3
      repo.markProcessing(item1.id, 1_765_000_004_000);
      repo.markFailed(item2.id, 'NETWORK_TIMEOUT', 1_765_000_010_000, 1_765_000_004_000);
      repo.markDeadLetter(item3.id, 'VALIDATION_422', 1_765_000_004_000);

      expect(repo.countByStatus(orgId)).toEqual({
        pending: 0,
        processing: 1,
        synced: 0,
        failed: 1,
        dead_letter: 1,
      });

      // Next app boot must recover 'processing' -> 'pending'
      const rebootResult = await runStartupMigrations({
        sqlite: handle.sqlite,
        db: handle.db,
        now: () => 1_765_000_005_000,
      });
      expect(rebootResult.status).toBe('ready');
      if (rebootResult.status === 'ready') {
        expect(rebootResult.recoveredOutboxCount).toBe(1);
      }

      // At t=5000, item1 is ready (pending), item2 is waiting until t=10000, item3 is dead_letter
      const readyAt5000 = repo.listReadyForOrganization(orgId, 1_765_000_005_000);
      expect(readyAt5000.map((r) => r.operationId)).toEqual([op1]);

      // At t=10000, both item1 and item2 are ready in FIFO creation order
      const readyAt10000 = repo.listReadyForOrganization(orgId, 1_765_000_010_000);
      expect(readyAt10000.map((r) => r.operationId)).toEqual([op1, op2]);
      expect(readyAt10000[1]?.retryCount).toBe(1);

      repo.markSynced(item1.id, 1_765_000_011_000);
      expect(repo.findByOperationId(op1)?.status).toBe('synced');
    } finally {
      handle.close();
    }
  });

  it('upgrades from 0004 to 0005 with existing products and inventory balances without FK errors', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      const upTo0004Bundle: DrizzleMigrationBundle = {
        journal: {
          entries: bundledMigrations.journal.entries.slice(0, 5),
        },
        migrations: {
          m0000: bundledMigrations.migrations.m0000 ?? '',
          m0001: bundledMigrations.migrations.m0001 ?? '',
          m0002: bundledMigrations.migrations.m0002 ?? '',
          m0003: bundledMigrations.migrations.m0003 ?? '',
          m0004: bundledMigrations.migrations.m0004 ?? '',
        },
      };

      const step1 = await runStartupMigrations({
        sqlite: handle.sqlite,
        db: handle.db,
        migrations: upTo0004Bundle,
      });
      expect(step1.status).toBe('ready');

      const nowMs = 1_765_000_000_000;
      handle.sqlite.execSync(`
        INSERT INTO organizations (id, name, currency, timezone, created_at, updated_at)
        VALUES ('org-upgrade-1', 'Test Market', 'TRY', 'Europe/Istanbul', ${nowMs}, ${nowMs});
        INSERT INTO products (id, organization_id, name, purchase_price_minor, sale_price_minor, vat_rate_percent, unit, min_stock_milli, is_archived, created_at, updated_at)
        VALUES ('prod-upgrade-1', 'org-upgrade-1', 'Mevcut Ürün', 1000, 1500, 20, 'piece', 1000, 0, ${nowMs}, ${nowMs});
        INSERT INTO inventory_balances (organization_id, product_id, current_stock_milli, avg_cost_minor, updated_at)
        VALUES ('org-upgrade-1', 'prod-upgrade-1', 5000, 1000, ${nowMs});
      `);

      const step2 = await runStartupMigrations({
        sqlite: handle.sqlite,
        db: handle.db,
      });
      expect(step2.status).toBe('ready');

      const rows = handle.sqlite.getAllSync<{ id: string; vat_rate_percent: number }>(
        "SELECT id, vat_rate_percent FROM products WHERE id = 'prod-upgrade-1';",
      );
      expect(rows).toEqual([{ id: 'prod-upgrade-1', vat_rate_percent: 20 }]);
    } finally {
      handle.close();
    }
  });
});
