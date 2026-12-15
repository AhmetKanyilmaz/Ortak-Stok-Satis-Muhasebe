import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import * as schema from './schema';

export type LocalDrizzleDb = ExpoSQLiteDatabase<typeof schema>;

export const DEFAULT_LOCAL_DB_NAME = 'barkod_local.db';

/**
 * Minimal synchronous SQLite surface shared by Expo's SQLiteDatabase and
 * Node's built-in `node:sqlite` test adapter.
 */
export interface RawSqliteConnection {
  execSync(source: string): void;
  getFirstSync<T>(source: string): T | null;
  getAllSync<T>(source: string): T[];
  serializeSync?(databaseName?: string): Uint8Array;
}

export class LocalDatabaseOpenError extends Error {
  readonly code: 'PRAGMA_FOREIGN_KEYS_DISABLED' | 'OPEN_FAILED';

  constructor(code: 'PRAGMA_FOREIGN_KEYS_DISABLED' | 'OPEN_FAILED', message: string) {
    super(message);
    this.name = 'LocalDatabaseOpenError';
    this.code = code;
  }
}

/**
 * Enforces WAL mode and SQLite foreign key enforcement, then probes `PRAGMA foreign_keys`
 * rather than assuming it succeeded (drizzle-sqlite-expert D3).
 */
export function configureSqliteConnection(connection: RawSqliteConnection): void {
  connection.execSync('PRAGMA journal_mode = WAL;');
  connection.execSync('PRAGMA foreign_keys = ON;');

  const fkProbe = connection.getFirstSync<{ foreign_keys: number }>('PRAGMA foreign_keys;');
  if (!fkProbe || fkProbe.foreign_keys !== 1) {
    throw new LocalDatabaseOpenError(
      'PRAGMA_FOREIGN_KEYS_DISABLED',
      'SQLite foreign_keys pragma verification failed (expected 1).',
    );
  }
}

export interface LocalDatabaseHandle {
  readonly sqlite: SQLiteDatabase;
  readonly db: LocalDrizzleDb;
}

let cachedHandle: LocalDatabaseHandle | null = null;

export function createDrizzleHandle(sqlite: SQLiteDatabase): LocalDatabaseHandle {
  configureSqliteConnection(sqlite);
  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}

export function getOrOpenLocalDatabase(dbName: string = DEFAULT_LOCAL_DB_NAME): LocalDatabaseHandle {
  if (cachedHandle) {
    return cachedHandle;
  }
  try {
    const sqlite = openDatabaseSync(dbName);
    cachedHandle = createDrizzleHandle(sqlite);
    return cachedHandle;
  } catch (error) {
    if (error instanceof LocalDatabaseOpenError) {
      throw error;
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new LocalDatabaseOpenError('OPEN_FAILED', `Failed to open local SQLite DB: ${detail}`);
  }
}
