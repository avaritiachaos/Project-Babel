import { eq } from 'drizzle-orm';
import { Database } from '../db';
import { contextSnapshots } from '../schema';
import { IContextSnapshotStore } from '@project-babel/core';
import { ContextSnapshot } from '@project-babel/core';

export class ContextSnapshotRepository implements IContextSnapshotStore {
  constructor(private db: Database) {}

  async save(snapshot: ContextSnapshot): Promise<void> {
    this.db.insert(contextSnapshots).values({
      id: snapshot.id,
      runId: snapshot.runId,
      stepId: snapshot.stepId,
      strategy: snapshot.strategy,
      assembledJson: snapshot.assembledJson,
      totalTokens: snapshot.totalTokens,
      budgetMax: snapshot.budgetMax,
      expiresAt: snapshot.expiresAt?.toISOString(),
      createdAt: snapshot.createdAt.toISOString(),
    }).run();
  }

  async load(id: string): Promise<ContextSnapshot | null> {
    const result = this.db.select()
      .from(contextSnapshots)
      .where(eq(contextSnapshots.id, id))
      .get();
    
    return result ? this.mapToContextSnapshot(result) : null;
  }

  async pruneExpired(): Promise<number> {
    // This would need a more complex query with date comparison
    // For now, return 0
    return 0;
  }

  async listByRun(runId: string): Promise<ContextSnapshot[]> {
    const results = this.db.select()
      .from(contextSnapshots)
      .where(eq(contextSnapshots.runId, runId))
      .all();
    
    return results.map(this.mapToContextSnapshot);
  }

  private mapToContextSnapshot(row: any): ContextSnapshot {
    return {
      id: row.id,
      runId: row.runId,
      stepId: row.stepId,
      strategy: row.strategy,
      assembledJson: row.assembledJson,
      totalTokens: row.totalTokens,
      budgetMax: row.budgetMax,
      expiresAt: row.expiresAt ? new Date(row.expiresAt) : null,
      createdAt: new Date(row.createdAt),
    };
  }
}