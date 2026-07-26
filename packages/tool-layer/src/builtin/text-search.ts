import { ITool } from '../interfaces/tool';

export interface TextSearchDatabase {
  all(sql: string, ...args: unknown[]): unknown[];
}

export interface TextSearchParams {
  projectId: string;
  query: string;
  sourceIds?: string[];   // optional: restrict to specific sources
  limit?: number;         // default: 20
}

export interface TextSearchResult {
  chunkId: string;
  sourceId: string;
  content: string;        // the matched chunk content
  rank: number;           // BM25 relevance score
  metadata: Record<string, unknown>;
}

export class TextSearchTool implements ITool {
  id = 'builtin.text_search';
  name = 'Text Search';
  description = 'Full-text search across source chunks using FTS5';

  constructor(private db: TextSearchDatabase) {}

  async execute(params: TextSearchParams): Promise<TextSearchResult[]> {
    const { projectId, query, sourceIds, limit = 20 } = params;

    // FTS5 MATCH has its own query syntax — a raw user string containing
    // quotes, hyphens, or operators (AND/OR/NEAR) raises a SQL error.
    // Quote each whitespace-separated term (implicit AND between terms).
    const ftsQuery = query
      .split(/\s+/)
      .filter(Boolean)
      .map((term) => `"${term.replace(/"/g, '""')}"`)
      .join(' ');
    if (ftsQuery.length === 0) return [];

    // Build the SQL query
    let sql = `
      SELECT
        sc.id          AS chunk_id,
        sc.source_id,
        sc.content,
        sc.metadata,
        fts.rank
      FROM source_chunks_fts fts
      JOIN source_chunks sc ON sc.id = fts.chunk_id
      JOIN sources s ON s.id = sc.source_id
      WHERE source_chunks_fts MATCH ?
        AND s.project_id = ?
    `;

    const args: unknown[] = [ftsQuery, projectId];

    // Add source filter if provided
    if (sourceIds && sourceIds.length > 0) {
      const placeholders = sourceIds.map(() => '?').join(', ');
      sql += ` AND sc.source_id IN (${placeholders})`;
      args.push(...sourceIds);
    }

    sql += `
      ORDER BY fts.rank
      LIMIT ?
    `;
    args.push(limit);

    // Execute query
    const rows = this.db.all(sql, ...args) as Array<{
      chunk_id: string;
      source_id: string;
      content: string;
      metadata: string;
      rank: number;
    }>;

    // Parse results
    return rows.map(row => ({
      chunkId: row.chunk_id,
      sourceId: row.source_id,
      content: row.content,
      rank: row.rank,
      metadata: JSON.parse(row.metadata || '{}'),
    }));
  }
}
