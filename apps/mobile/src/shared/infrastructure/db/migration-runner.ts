import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';

import {
  configureSqliteConnection,
  LocalDatabaseOpenError,
  type LocalDrizzleDb,
  type RawSqliteConnection,
} from './client';
import bundledMigrations, { type DrizzleMigrationBundle } from './migrations/migrations';
import { syncOutbox } from './schema';

export type MigrationFailureCode =
  | 'PRAGMA_FAILED'
  | 'BACKUP_FAILED'
  | 'MIGRATION_FAILED'
  | 'FOREIGN_KEY_CHECK_FAILED';

export type StartupMigrationResult =
  | {
      readonly status: 'ready';
      readonly appliedPendingMigrations: boolean;
      readonly recoveredOutboxCount: number;
      readonly durationMs: number;
    }
  | {
      readonly status: 'failed';
      readonly code: MigrationFailureCode;
      readonly diagnosticCode: string;
      readonly technicalDetail: string;
    };

export interface RunStartupMigrationsOptions {
  readonly sqlite: RawSqliteConnection;
  readonly db: LocalDrizzleDb;
  readonly migrations?: DrizzleMigrationBundle;
  readonly now?: () => number;
  /**
   * Invoked when an already-initialized database has pending migrations.
   * Must NEVER delete or truncate existing user data.
   */
  readonly onBeforePendingMigrationBackup?: (sqlite: RawSqliteConnection) => Promise<void> | void;
}

interface ForeignKeyViolationRow {
  readonly table: string;
  readonly rowid: number;
  readonly parent: string;
  readonly fkid: number;
}

function getAppliedMigrationCount(sqlite: RawSqliteConnection): {
  hasExistingUserTables: boolean;
  appliedCount: number;
} {
  const userTables = sqlite.getAllSync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';",
  );
  const hasMigrationsTable = userTables.some((row) => row.name === '__drizzle_migrations');
  if (!hasMigrationsTable) {
    return {
      hasExistingUserTables: userTables.length > 0,
      appliedCount: 0,
    };
  }
  const countRow = sqlite.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM "__drizzle_migrations";',
  );
  return {
    hasExistingUserTables: userTables.length > 0,
    appliedCount: countRow?.count ?? 0,
  };
}

/**
 * Controlled startup migration gate (ADR 0004 & docs/ARCHITECTURE.md §2).
 *
 * Guarantees:
 *  1. Runs BEFORE any feature/business screen mounts.
 *  2. Enforces WAL + foreign_keys = ON and verifies via PRAGMA query.
 *  3. Triggers pre-migration backup hook when upgrading an existing database.
 *  4. Verifies `PRAGMA foreign_key_check` after migrations.
 *  5. Recovers `sync_outbox` rows left in `processing` back to `pending` (crash safety).
 *  6. NEVER drops tables or wipes user data on error — returns `failed` for recovery UI.
 */
export async function runStartupMigrations(
  options: RunStartupMigrationsOptions,
): Promise<StartupMigrationResult> {
  const startedAt = (options.now ?? Date.now)();
  const migrationBundle = options.migrations ?? bundledMigrations;

  try {
    configureSqliteConnection(options.sqlite);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const diagnosticCode =
      error instanceof LocalDatabaseOpenError ? error.code : 'SQLITE_PRAGMA_ERROR';
    return {
      status: 'failed',
      code: 'PRAGMA_FAILED',
      diagnosticCode,
      technicalDetail: detail,
    };
  }

  let hasPendingMigrations = false;
  let shouldBackupFirst = false;

  try {
    const { hasExistingUserTables, appliedCount } = getAppliedMigrationCount(options.sqlite);
    const totalCount = migrationBundle.journal.entries.length;
    hasPendingMigrations = appliedCount < totalCount;
    shouldBackupFirst = hasPendingMigrations && hasExistingUserTables;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      status: 'failed',
      code: 'MIGRATION_FAILED',
      diagnosticCode: 'MIGRATION_STATE_INSPECT_FAILED',
      technicalDetail: detail,
    };
  }

  if (shouldBackupFirst && options.onBeforePendingMigrationBackup) {
    try {
      await options.onBeforePendingMigrationBackup(options.sqlite);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return {
        status: 'failed',
        code: 'BACKUP_FAILED',
        diagnosticCode: 'PRE_MIGRATION_BACKUP_FAILED',
        technicalDetail: detail,
      };
    }
  }

  try {
    // SQLite ignores `PRAGMA foreign_keys = OFF` inside a transaction (used by Drizzle migrator),
    // so toggle it outside the transaction when applying schema-recreate migrations like 0005.
    options.sqlite.execSync('PRAGMA foreign_keys = OFF;');
    await migrate(options.db, migrationBundle);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      status: 'failed',
      code: 'MIGRATION_FAILED',
      diagnosticCode: 'DRIZZLE_MIGRATE_ERROR',
      technicalDetail: detail,
    };
  } finally {
    try {
      options.sqlite.execSync('PRAGMA foreign_keys = ON;');
    } catch {
      // Handled by subsequent PRAGMA foreign_key_check
    }
  }

  try {
    const violations = options.sqlite.getAllSync<ForeignKeyViolationRow>(
      'PRAGMA foreign_key_check;',
    );
    if (violations.length > 0) {
      const tables = Array.from(new Set(violations.map((v) => v.table))).join(', ');
      return {
        status: 'failed',
        code: 'FOREIGN_KEY_CHECK_FAILED',
        diagnosticCode: 'SQLITE_FK_INTEGRITY_VIOLATION',
        technicalDetail: `Foreign key violations detected in: ${tables} (${violations.length} row(s)).`,
      };
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      status: 'failed',
      code: 'FOREIGN_KEY_CHECK_FAILED',
      diagnosticCode: 'SQLITE_FK_CHECK_QUERY_ERROR',
      technicalDetail: detail,
    };
  }

  // Crash recovery (docs/SYNC_PROTOCOL.md §8): reset interrupted 'processing' rows to 'pending'.
  let recoveredOutboxCount = 0;
  try {
    const nowMs = (options.now ?? Date.now)();
    const inFlightRows = options.db
      .select({ id: syncOutbox.id })
      .from(syncOutbox)
      .where(eq(syncOutbox.status, 'processing'))
      .all();
    recoveredOutboxCount = inFlightRows.length;
    if (recoveredOutboxCount > 0) {
      options.db
        .update(syncOutbox)
        .set({ status: 'pending', updatedAt: nowMs })
        .where(eq(syncOutbox.status, 'processing'))
        .run();
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      status: 'failed',
      code: 'MIGRATION_FAILED',
      diagnosticCode: 'OUTBOX_RECOVERY_FAILED',
      technicalDetail: detail,
    };
  }

  const finishedAt = (options.now ?? Date.now)();
  return {
    status: 'ready',
    appliedPendingMigrations: hasPendingMigrations,
    recoveredOutboxCount,
    durationMs: Math.max(0, finishedAt - startedAt),
  };
}
