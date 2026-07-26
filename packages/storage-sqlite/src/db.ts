import BetterSqlite3 from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import { runMigrations } from './migrate';

export type SQLiteConnection = InstanceType<typeof BetterSqlite3>;
export type Database = ReturnType<typeof drizzle<typeof schema>>;

export interface DatabaseConnection {
  sqlite: SQLiteConnection;
  db: Database;
}

export interface CreateDatabaseOptions {
  /** Apply pending SQL migrations on open. Defaults to true. */
  migrate?: boolean;
}

export function createDatabase(
  path: string = ':memory:',
  options: CreateDatabaseOptions = {}
): DatabaseConnection {
  const { migrate = true } = options;
  const sqlite = new BetterSqlite3(path);

  // Enable WAL mode for better concurrency
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  if (migrate) {
    runMigrations(sqlite);
  }

  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}

export type SQLiteDatabase = SQLiteConnection;
