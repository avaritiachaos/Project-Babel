import { asc, eq } from 'drizzle-orm';
import { Database } from '../db';
import { branches } from '../schema';
import { IBranchRepository } from '@project-babel/core';
import { Branch } from '@project-babel/core';

export class BranchRepository implements IBranchRepository {
  constructor(private db: Database) {}

  async create(branch: Branch): Promise<void> {
    this.db.insert(branches).values({
      id: branch.id,
      runId: branch.runId,
      parentBranchId: branch.parentBranchId,
      name: branch.name,
      forkStepId: branch.forkStepId,
      createdAt: branch.createdAt.toISOString(),
    }).run();
  }

  async listByRun(runId: string): Promise<Branch[]> {
    const results = this.db.select()
      .from(branches)
      .where(eq(branches.runId, runId))
      .orderBy(asc(branches.createdAt))
      .all();
    return results.map((row) => ({
      id: row.id,
      runId: row.runId,
      parentBranchId: row.parentBranchId,
      name: row.name,
      forkStepId: row.forkStepId,
      createdAt: new Date(row.createdAt),
    }));
  }
}
