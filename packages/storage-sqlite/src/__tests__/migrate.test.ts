import { describe, it, expect, afterEach } from 'vitest';
import { createDatabase, DatabaseConnection } from '../db';
import { runMigrations } from '../migrate';

describe('runMigrations', () => {
  let db: DatabaseConnection;

  afterEach(() => {
    db.sqlite.close();
  });

  it('creates all tables from the initial migration', () => {
    db = createDatabase(':memory:');

    const tables = db.sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)
      .all() as Array<{ name: string }>;
    const names = tables.map((t) => t.name);

    for (const expected of [
      'projects',
      'sources',
      'source_chunks',
      'artifacts',
      'artifact_versions',
      'branches',
      'runs',
      'run_steps',
      'handoffs',
      'context_snapshots',
      'run_logs',
      'pack_registry',
      'schema_migrations',
    ]) {
      expect(names).toContain(expected);
    }
  });

  it('is idempotent — reapplying returns no new migrations', () => {
    db = createDatabase(':memory:');
    const reapplied = runMigrations(db.sqlite);
    expect(reapplied).toEqual([]);
  });

  it('keeps the FTS5 index in sync with source_chunks via triggers', () => {
    db = createDatabase(':memory:');

    db.sqlite
      .prepare(
        `INSERT INTO projects (id, name, primary_pack_id, enabled_pack_ids) VALUES (?, ?, ?, ?)`
      )
      .run('p1', 'Test', 'writing', '["writing"]');
    db.sqlite
      .prepare(`INSERT INTO sources (id, project_id, uri, format) VALUES (?, ?, ?, ?)`)
      .run('s1', 'p1', 'file:///novel.txt', 'plaintext');
    db.sqlite
      .prepare(
        `INSERT INTO source_chunks (id, source_id, seq, content, token_count) VALUES (?, ?, ?, ?, ?)`
      )
      .run('c1', 's1', 1, 'The dragon guarded the ancient library.', 8);

    const hits = db.sqlite
      .prepare(
        `SELECT chunk_id FROM source_chunks_fts WHERE source_chunks_fts MATCH ? ORDER BY rank`
      )
      .all('dragon') as Array<{ chunk_id: string }>;
    expect(hits).toHaveLength(1);
    expect(hits[0].chunk_id).toBe('c1');

    // UPDATE trigger re-indexes the chunk
    db.sqlite
      .prepare(`UPDATE source_chunks SET content = ? WHERE id = ?`)
      .run('A quiet harbor town at dawn.', 'c1');
    const stale = db.sqlite
      .prepare(`SELECT chunk_id FROM source_chunks_fts WHERE source_chunks_fts MATCH ?`)
      .all('dragon');
    expect(stale).toHaveLength(0);
    const fresh = db.sqlite
      .prepare(`SELECT chunk_id FROM source_chunks_fts WHERE source_chunks_fts MATCH ?`)
      .all('harbor');
    expect(fresh).toHaveLength(1);

    // DELETE trigger removes the row from the index
    db.sqlite.prepare(`DELETE FROM source_chunks WHERE id = ?`).run('c1');
    const gone = db.sqlite
      .prepare(`SELECT chunk_id FROM source_chunks_fts WHERE source_chunks_fts MATCH ?`)
      .all('harbor');
    expect(gone).toHaveLength(0);
  });
});
