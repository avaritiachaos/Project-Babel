import { asc, eq, inArray } from 'drizzle-orm';
import { Database } from '../db';
import { sources, sourceChunks } from '../schema';
import { ISourceRepository } from '@project-babel/core';
import { Source, SourceChunk } from '@project-babel/core';

export class SourceRepository implements ISourceRepository {
  constructor(private db: Database) {}

  async create(source: Source): Promise<void> {
    this.db.insert(sources).values({
      id: source.id,
      projectId: source.projectId,
      uri: source.uri,
      format: source.format,
      metadata: JSON.stringify(source.metadata),
      createdAt: source.createdAt.toISOString(),
    }).run();
  }

  async findById(id: string): Promise<Source | null> {
    const result = this.db.select().from(sources).where(eq(sources.id, id)).get();
    return result ? this.mapToSource(result) : null;
  }

  async listByProject(projectId: string): Promise<Source[]> {
    const results = this.db.select()
      .from(sources)
      .where(eq(sources.projectId, projectId))
      .all();
    return results.map((row) => this.mapToSource(row));
  }

  async createChunks(chunks: SourceChunk[]): Promise<void> {
    if (chunks.length === 0) return;
    this.db.transaction((tx) => {
      for (const chunk of chunks) {
        tx.insert(sourceChunks).values({
          id: chunk.id,
          sourceId: chunk.sourceId,
          seq: chunk.seq,
          content: chunk.content,
          tokenCount: chunk.tokenCount,
          metadata: JSON.stringify(chunk.metadata),
        }).run();
      }
    });
  }

  async listChunksBySource(sourceId: string): Promise<SourceChunk[]> {
    const results = this.db.select()
      .from(sourceChunks)
      .where(eq(sourceChunks.sourceId, sourceId))
      .orderBy(asc(sourceChunks.seq))
      .all();
    return results.map((row) => this.mapToChunk(row));
  }

  async listChunksByProject(projectId: string): Promise<SourceChunk[]> {
    const projectSources = this.db.select({ id: sources.id })
      .from(sources)
      .where(eq(sources.projectId, projectId))
      .all();
    if (projectSources.length === 0) return [];

    const results = this.db.select()
      .from(sourceChunks)
      .where(inArray(sourceChunks.sourceId, projectSources.map((s) => s.id)))
      .orderBy(asc(sourceChunks.sourceId), asc(sourceChunks.seq))
      .all();
    return results.map((row) => this.mapToChunk(row));
  }

  private mapToSource(row: any): Source {
    return {
      id: row.id,
      projectId: row.projectId,
      uri: row.uri,
      format: row.format,
      metadata: JSON.parse(row.metadata || '{}'),
      createdAt: new Date(row.createdAt),
    };
  }

  private mapToChunk(row: any): SourceChunk {
    return {
      id: row.id,
      sourceId: row.sourceId,
      seq: row.seq,
      content: row.content,
      tokenCount: row.tokenCount,
      metadata: JSON.parse(row.metadata || '{}'),
    };
  }
}
