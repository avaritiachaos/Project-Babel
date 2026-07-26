import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SQLiteConnection } from './db';

/**
 * Migrations live as .sql files next to the sources. When running compiled
 * code the files are not copied into dist/, so we also look back into src/.
 */
function resolveMigrationsDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(here, 'migrations'), // running from src (tsx, vitest)
    join(here, '..', 'src', 'migrations'), // running from dist
  ];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  throw new Error(`Migrations directory not found. Tried: ${candidates.join(', ')}`);
}

/**
 * Apply all pending .sql migrations in filename order. Each migration runs
 * in its own transaction and is recorded in schema_migrations, so calling
 * this repeatedly is idempotent.
 *
 * @returns the filenames that were newly applied
 */
export function runMigrations(
  sqlite: SQLiteConnection,
  migrationsDir: string = resolveMigrationsDir()
): string[] {
  sqlite.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id         TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  const appliedRows = sqlite.prepare('SELECT id FROM schema_migrations').all() as Array<{
    id: string;
  }>;
  const applied = new Set(appliedRows.map((r) => r.id));

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;

    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    sqlite.exec('BEGIN');
    try {
      sqlite.exec(sql);
      sqlite.prepare('INSERT INTO schema_migrations (id) VALUES (?)').run(file);
      sqlite.exec('COMMIT');
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw new Error(`Migration "${file}" failed: ${(err as Error).message}`);
    }
    newlyApplied.push(file);
  }

  return newlyApplied;
}
