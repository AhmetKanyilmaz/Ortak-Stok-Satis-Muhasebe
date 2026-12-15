import { drizzle } from 'drizzle-orm/expo-sqlite';
import { type SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { type LocalDrizzleDb, type RawSqliteConnection } from '@/shared/infrastructure/db/client';
import * as schema from '@/shared/infrastructure/db/schema';

export interface InMemoryTestDatabase {
  readonly raw: DatabaseSync;
  readonly sqlite: RawSqliteConnection & SQLiteDatabase;
  readonly db: LocalDrizzleDb;
  close(): void;
}

function normalizeParam(value: unknown): SQLInputValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  if (value === undefined) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  return JSON.stringify(value);
}

function toSqlInputArray(params: unknown): SQLInputValue[] {
  if (Array.isArray(params)) {
    return params.map(normalizeParam);
  }
  if (params === undefined) {
    return [];
  }
  return [normalizeParam(params)];
}

function isReadQuery(sqlText: string): boolean {
  return /^\s*(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(sqlText) || /\bRETURNING\b/i.test(sqlText);
}

/**
 * Wraps Node 22's built-in C SQLite engine (`node:sqlite` `DatabaseSync(':memory:')`)
 * in Expo SQLite's synchronous prepared-statement interface so Drizzle ORM and
 * `drizzle-orm/expo-sqlite/migrator` execute against real SQLite in Jest.
 */
export function createInMemoryTestDatabase(): InMemoryTestDatabase {
  const raw = new DatabaseSync(':memory:');

  const adapter = {
    execSync(source: string): void {
      raw.exec(source);
    },

    getFirstSync<T>(source: string): T | null {
      const stmt = raw.prepare(source);
      stmt.setReturnArrays(false);
      const row = stmt.get() as T | undefined;
      return row ?? null;
    },

    getAllSync<T>(source: string): T[] {
      const stmt = raw.prepare(source);
      stmt.setReturnArrays(false);
      return stmt.all() as T[];
    },

    prepareSync(source: string) {
      return {
        executeSync(params?: unknown) {
          const bound = toSqlInputArray(params);
          const stmt = raw.prepare(source);
          stmt.setReturnArrays(false);

          if (isReadQuery(source)) {
            const rows = stmt.all(...bound);
            return {
              changes: 0,
              lastInsertRowId: 0,
              getAllSync: () => rows,
              getFirstSync: () => rows[0] ?? null,
              resetSync: () => undefined,
            };
          }

          const result = stmt.run(...bound);
          return {
            changes: Number(result.changes),
            lastInsertRowId: Number(result.lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
            resetSync: () => undefined,
          };
        },

        executeForRawResultSync(params?: unknown) {
          const bound = toSqlInputArray(params);
          const stmt = raw.prepare(source);
          stmt.setReturnArrays(true);

          if (isReadQuery(source)) {
            const rows = stmt.all(...bound);
            return {
              changes: 0,
              lastInsertRowId: 0,
              getAllSync: () => rows,
              getFirstSync: () => rows[0] ?? null,
              resetSync: () => undefined,
            };
          }

          const result = stmt.run(...bound);
          return {
            changes: Number(result.changes),
            lastInsertRowId: Number(result.lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
            resetSync: () => undefined,
          };
        },

        finalizeSync() {
          // DatabaseSync statements are GC-managed in node:sqlite
        },
      };
    },
  } as unknown as RawSqliteConnection & SQLiteDatabase;

  const db = drizzle(adapter, { schema });

  return {
    raw,
    sqlite: adapter,
    db,
    close() {
      raw.close();
    },
  };
}
