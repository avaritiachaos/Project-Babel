import { asc, eq } from 'drizzle-orm';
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

  async updateStatus(id: string, status: Run['status'], cursor?: string | null): Promise<void> {
    const updateData: Record<string, unknown> = {
      status,
      updatedAt: new Date().toISOString(),
    };
    if (cursor !== undefined) {
      updateData.cursorStepId = cursor;
    }
    
    this.db.update(runs).set(updateData).where(eq(runs.id, id)).run();
  }

  async updateConfig(id: string, config: Record<string, unknown>): Promise<void> {
    this.db.update(runs)
      .set({ config: JSON.stringify(config), updatedAt: new Date().toISOString() })
      .where(eq(runs.id, id))
      .run();
  }

  async getSteps(runId: string): Promise<RunStep[]> {
    const results = this.db.select()
      .from(runSteps)
      .where(eq(runSteps.runId, runId))
      .orderBy(asc(runSteps.seq))
      .all();

    return results.map(this.mapToRunStep);
  }

  async createStep(step: RunStep): Promise<void> {
    this.db.insert(runSteps).values(this.stepToRow(step)).run();
  }

  async createSteps(steps: RunStep[]): Promise<void> {
    if (steps.length === 0) return;
    this.db.transaction((tx) => {
      for (const step of steps) {
        tx.insert(runSteps).values(this.stepToRow(step)).run();
      }
    });
  }

  private stepToRow(step: RunStep) {
    return {
      id: step.id,
      runId: step.runId,
      stepDefId: step.stepDefId,
      roleId: step.roleId,
      status: step.status,
      seq: step.seq,
      input: step.input === null ? null : JSON.stringify(step.input),
      output: step.output === null ? null : JSON.stringify(step.output),
      contextPackId: step.contextPackId,
      attempt: step.attempt,
      startedAt: step.startedAt ? step.startedAt.toISOString() : null,
      completedAt: step.completedAt ? step.completedAt.toISOString() : null,
    };
  }

  async updateStep(stepId: string, patch: Partial<RunStep>): Promise<void> {
    const updateData: Record<string, unknown> = {};
    if (patch.status !== undefined) updateData.status = patch.status;
    if (patch.input !== undefined) updateData.input = JSON.stringify(patch.input);
    if (patch.output !== undefined) updateData.output = JSON.stringify(patch.output);
    if (patch.contextPackId !== undefined) updateData.contextPackId = patch.contextPackId;
    if (patch.attempt !== undefined) updateData.attempt = patch.attempt;
    // Explicit null must clear the column (rewind resets timestamps);
    // `null?.toISOString()` would yield undefined and drizzle would skip it.
    if (patch.startedAt !== undefined) {
      updateData.startedAt = patch.startedAt ? patch.startedAt.toISOString() : null;
    }
    if (patch.completedAt !== undefined) {
      updateData.completedAt = patch.completedAt ? patch.completedAt.toISOString() : null;
    }
    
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