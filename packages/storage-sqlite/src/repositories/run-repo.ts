import { eq } from 'drizzle-orm';
import { Database } from '../db';
import { runs, runSteps } from '../schema';
import { IRunRepository } from '@project-babel/core';
import { Run, RunStep } from '@project-babel/core';

export class RunRepository implements IRunRepository {
  constructor(private db: Database) {}

  async findById(id: string): Promise<Run | null> {
    const result = this.db.select().from(runs).where(eq(runs.id, id)).get();
    return result ? this.mapToRun(result) : null;
  }

  async updateStatus(id: string, status: Run['status'], cursor?: string): Promise<void> {
    const updateData: Record<string, unknown> = {
      status,
      updatedAt: new Date().toISOString(),
    };
    if (cursor !== undefined) {
      updateData.cursorStepId = cursor;
    }
    
    this.db.update(runs).set(updateData).where(eq(runs.id, id)).run();
  }

  async getSteps(runId: string): Promise<RunStep[]> {
    const results = this.db.select()
      .from(runSteps)
      .where(eq(runSteps.runId, runId))
      .all();
    
    return results.map(this.mapToRunStep);
  }

  async updateStep(stepId: string, patch: Partial<RunStep>): Promise<void> {
    const updateData: Record<string, unknown> = {};
    if (patch.status !== undefined) updateData.status = patch.status;
    if (patch.input !== undefined) updateData.input = JSON.stringify(patch.input);
    if (patch.output !== undefined) updateData.output = JSON.stringify(patch.output);
    if (patch.contextPackId !== undefined) updateData.contextPackId = patch.contextPackId;
    if (patch.attempt !== undefined) updateData.attempt = patch.attempt;
    if (patch.startedAt !== undefined) updateData.startedAt = patch.startedAt?.toISOString();
    if (patch.completedAt !== undefined) updateData.completedAt = patch.completedAt?.toISOString();
    
    this.db.update(runSteps).set(updateData).where(eq(runSteps.id, stepId)).run();
  }

  async create(run: Run): Promise<void> {
    this.db.insert(runs).values({
      id: run.id,
      projectId: run.projectId,
      workflowId: run.workflowId,
      status: run.status,
      cursorStepId: run.cursorStepId,
      userRequest: run.userRequest,
      config: JSON.stringify(run.config),
      createdAt: run.createdAt.toISOString(),
      updatedAt: run.updatedAt.toISOString(),
    }).run();
  }

  async listByProject(projectId: string): Promise<Run[]> {
    const results = this.db.select()
      .from(runs)
      .where(eq(runs.projectId, projectId))
      .all();
    
    return results.map(this.mapToRun);
  }

  private mapToRun(row: any): Run {
    return {
      id: row.id,
      projectId: row.projectId,
      workflowId: row.workflowId,
      status: row.status,
      cursorStepId: row.cursorStepId,
      userRequest: row.userRequest,
      config: JSON.parse(row.config || '{}'),
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private mapToRunStep(row: any): RunStep {
    return {
      id: row.id,
      runId: row.runId,
      stepDefId: row.stepDefId,
      roleId: row.roleId,
      status: row.status,
      seq: row.seq,
      input: JSON.parse(row.input || 'null'),
      output: JSON.parse(row.output || 'null'),
      contextPackId: row.contextPackId,
      attempt: row.attempt,
      startedAt: row.startedAt ? new Date(row.startedAt) : null,
      completedAt: row.completedAt ? new Date(row.completedAt) : null,
    };
  }
}