import { backupDatabaseSync, openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

export const PRE_MIGRATION_BACKUP_DB_NAME = 'barkod_local.pre_migration.bak.db';

/**
 * Uses SQLite's native online backup API (`sqlite3_backup_*`) to snapshot the
 * device database into app-private storage before applying pending migrations (ADR 0004).
 */
export function createPreMigrationSqliteBackup(
  sourceDatabase: SQLiteDatabase,
  backupDbName: string = PRE_MIGRATION_BACKUP_DB_NAME,
): void {
  const destDatabase = openDatabaseSync(backupDbName);
  try {
    backupDatabaseSync({
      sourceDatabase,
      destDatabase,
    });
  } finally {
    destDatabase.closeSync();
  }
}
