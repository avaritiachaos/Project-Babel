import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

export type SQLiteConnection = InstanceType<typeof Database>;
export type Database = ReturnType<typeof drizzle<typeof schema>>;

export interface DatabaseConnection {
  sqlite: SQLiteConnection;
  db: Database;
}

export function createDatabase(path: string = ':memory:'): DatabaseConnection {
  const sqlite = new Database(path);
  const db = drizzle(sqlite, { schema });
  
  // Enable WAL mode for better concurrency
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  
  return { sqlite, db };
}

export type SQLiteDatabase = SQLiteConnection;
