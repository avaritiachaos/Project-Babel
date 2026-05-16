import { eq } from 'drizzle-orm';
import { Database } from '../db';
import { runLogs } from '../schema';
import { IRunLogSink } from '@project-babel/core';
import { RunLog } from '@project-babel/core';

export class RunLogRepository implements IRunLogSink {
  constructor(private db: Database) {}

  async append(entry: RunLog): Promise<void> {
    this.db.insert(runLogs).values({
      id: entry.id,
      runId: entry.runId,
      stepId: entry.stepId,
      roleId: entry.roleId,
      level: entry.level,
      action: entry.action,
      input: JSON.stringify(entry.input),
      output: JSON.stringify(entry.output),
      tokenUsage: JSON.stringify(entry.tokenUsage),
      durationMs: entry.durationMs,
      timestamp: entry.timestamp.toISOString(),
    }).run();
  }

  async query(filter: { runId: string; stepId?: string; action?: string }): Promise<RunLog[]> {
    let query = this.db.select().from(runLogs).where(eq(runLogs.runId, filter.runId));
    
    const results = query.all();
    
    return results
      .filter(row => {
        if (filter.stepId && row.stepId !== filter.stepId) return false;
        if (filter.action && row.action !== filter.action) return false;
        return true;
      })
      .map(this.mapToRunLog);
  }

  private mapToRunLog(row: any): RunLog {
    return {
      id: row.id,
      runId: row.runId,
      stepId: row.stepId,
      roleId: row.roleId,
      level: row.level,
      action: row.action,
      input: JSON.parse(row.input || 'null'),
      output: JSON.parse(row.output || 'null'),
      tokenUsage: JSON.parse(row.tokenUsage || 'null'),
      durationMs: row.durationMs,
      timestamp: new Date(row.timestamp),
    };
  }
}