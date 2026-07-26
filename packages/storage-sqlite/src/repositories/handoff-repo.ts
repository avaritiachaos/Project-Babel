import { asc, eq } from 'drizzle-orm';
import { Database } from '../db';
import { handoffs } from '../schema';
import { IHandoffRepository } from '@project-babel/core';
import { Handoff } from '@project-babel/core';

export class HandoffRepository implements IHandoffRepository {
  constructor(private db: Database) {}

  async create(handoff: Handoff): Promise<void> {
    this.db.insert(handoffs).values({
      id: handoff.id,
      runId: handoff.runId,
      fromStepId: handoff.fromStepId,
      toStepId: handoff.toStepId,
      narrative: handoff.narrative,
      keyFindings: JSON.stringify(handoff.keyFindings),
      constraints: JSON.stringify(handoff.constraints),
      artifactRefs: JSON.stringify(handoff.artifactRefs),
      tokenCount: handoff.tokenCount,
      createdAt: handoff.createdAt.toISOString(),
    }).run();
  }

  async listByRun(runId: string): Promise<Handoff[]> {
    const results = this.db.select()
      .from(handoffs)
      .where(eq(handoffs.runId, runId))
      .orderBy(asc(handoffs.createdAt))
      .all();
    return results.map((row) => this.mapToHandoff(row));
  }

  async findByToStep(toStepId: string): Promise<Handoff[]> {
    const results = this.db.select()
      .from(handoffs)
      .where(eq(handoffs.toStepId, toStepId))
      .orderBy(asc(handoffs.createdAt))
      .all();
    return results.map((row) => this.mapToHandoff(row));
  }

  private mapToHandoff(row: any): Handoff {
    return {
      id: row.id,
      runId: row.runId,
      fromStepId: row.fromStepId,
      // fromRoleId/toRoleId are not persisted columns; they are derivable
      // from the step rows, so we leave them blank on read
      fromRoleId: row.fromRoleId ?? '',
      toStepId: row.toStepId,
      toRoleId: row.toRoleId ?? '',
      narrative: row.narrative,
      keyFindings: JSON.parse(row.keyFindings || '[]'),
      constraints: JSON.parse(row.constraints || '[]'),
      artifactRefs: JSON.parse(row.artifactRefs || '[]'),
      tokenCount: row.tokenCount,
      createdAt: new Date(row.createdAt),
    };
  }
}
