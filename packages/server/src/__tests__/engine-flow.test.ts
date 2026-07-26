import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { ILogger, Run } from '@project-babel/core';
import { MockLLMAdapter } from '@project-babel/tool-layer';
import { AppContext, createAppContext } from '../bootstrap';

const silentLogger: ILogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

async function createProject(ctx: AppContext): Promise<string> {
  const projectId = uuidv4();
  await ctx.repos.projects.create({
    id: projectId,
    name: 'Continuation Test',
    primaryPackId: 'writing',
    enabledPackIds: ['writing'],
    config: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return projectId;
}

/** Approve every gate until the run completes (happy-path auto-driver). */
async function autoApprove(ctx: AppContext, runId: string): Promise<Run> {
  for (let guard = 0; guard < 20; guard++) {
    const run = await ctx.engine.getRun(runId);
    if (run.status !== 'executing') return run;
    const steps = await ctx.repos.runs.getSteps(runId);
    const awaiting = steps.find((s) => s.status === 'awaiting_confirm');
    if (!awaiting) return run;
    if (awaiting.roleId === '__user__') {
      await ctx.engine.submitInput(runId, { content: 'Auto revision brief' });
    } else {
      await ctx.engine.approve(runId);
    }
  }
  throw new Error('autoApprove did not converge');
}

describe('RunEngine end-to-end (M1a acceptance)', () => {
  let ctx: AppContext;
  let projectId: string;

  beforeEach(async () => {
    ctx = await createAppContext({ llm: new MockLLMAdapter(), logger: silentLogger });
    projectId = await createProject(ctx);
  });

  afterEach(() => {
    ctx.connection.sqlite.close();
  });

  it('drives the full continuation workflow to completed with a full audit trail', async () => {
    const run = await ctx.engine.startRun({
      projectId,
      workflowId: 'writing.continuation',
      userRequest: '续写第二章：主角进入图书馆',
    });

    // Parked at the first confirm gate (plan)
    expect(run.status).toBe('executing');
    let steps = await ctx.repos.runs.getSteps(run.id);
    expect(steps.find((s) => s.stepDefId === 'plan')?.status).toBe('awaiting_confirm');

    const finished = await autoApprove(ctx, run.id);
    expect(finished.status).toBe('completed');
    expect(finished.cursorStepId).toBeNull();

    // Every artifact type in the happy path got created
    for (const type of [
      'writing.plan',
      'writing.canon_evidence',
      'writing.character_sheet',
      'writing.task_brief',
      'writing.draft',
      'writing.critique',
    ]) {
      const artifacts = await ctx.repos.artifacts.findByProjectAndType(projectId, type);
      expect(artifacts, `artifact ${type}`).toHaveLength(1);
      expect(artifacts[0].currentVersion).toBe(1);
    }

    // Audit trail: M1a requires >= 20 RunLog entries for a full run
    const logs = await ctx.repos.runLogs.query({ runId: run.id });
    expect(logs.length).toBeGreaterThanOrEqual(20);
    for (const action of ['run_start', 'dispatch', 'llm_call', 'llm_response', 'confirm_request', 'user_approve', 'artifact_version', 'step_transition', 'run_completed']) {
      expect(logs.some((l) => l.action === action), `missing action ${action}`).toBe(true);
    }

    // Context snapshots saved for each LLM dispatch
    const snapshots = await ctx.repos.snapshots.listByRun(run.id);
    expect(snapshots.length).toBeGreaterThanOrEqual(5);

    // Handoffs generated on forward transitions, and later steps see them
    const handoffs = await ctx.repos.handoffs.listByRun(run.id);
    expect(handoffs.length).toBeGreaterThanOrEqual(4);
    const laterSnapshot = snapshots[snapshots.length - 1];
    expect(laterSnapshot.assembledJson).toContain('"type":"handoff"');
  });

  it('reject at a gate loops through rework and carries feedback to the retry', async () => {
    const run = await ctx.engine.startRun({
      projectId,
      workflowId: 'writing.continuation',
      userRequest: 'Continue the story',
    });

    await ctx.engine.reject(run.id, 'Plan lacks conflict, add a rival character');

    // Re-parked at plan after rework
    const steps = await ctx.repos.runs.getSteps(run.id);
    const plan = steps.find((s) => s.stepDefId === 'plan')!;
    expect(plan.status).toBe('awaiting_confirm');
    expect(plan.attempt).toBe(2);

    // The reviewer feedback reached the second LLM call
    const llm = (ctx.engine as unknown as { deps: { llm: MockLLMAdapter } }).deps.llm;
    const lastCall = llm.calls[llm.calls.length - 1];
    const haystack = lastCall.messages.map((m) => m.content).join('\n');
    expect(haystack).toContain('add a rival character');

    const finished = await autoApprove(ctx, run.id);
    expect(finished.status).toBe('completed');

    // Two plan versions: rejected attempt is not versioned, but v1 approved +
    // nothing else — plan only versions on approval, so exactly 1
    const planArtifacts = await ctx.repos.artifacts.findByProjectAndType(projectId, 'writing.plan');
    expect(planArtifacts[0].currentVersion).toBe(1);
  });

  it('revision gate: reject critique → user brief → writer reworks the draft', async () => {
    const run = await ctx.engine.startRun({
      projectId,
      workflowId: 'writing.continuation',
      userRequest: 'Continue the story',
    });

    // Approve plan, brief; auto steps run in between; park at critique
    await ctx.engine.approve(run.id); // plan
    await ctx.engine.approve(run.id); // brief
    let steps = await ctx.repos.runs.getSteps(run.id);
    expect(steps.find((s) => s.stepDefId === 'critique')?.status).toBe('awaiting_confirm');

    // Reject the critique → flow moves to revision_gate (human_input)
    await ctx.engine.reject(run.id, 'The draft drifts off-canon in scene 2');
    steps = await ctx.repos.runs.getSteps(run.id);
    expect(steps.find((s) => s.stepDefId === 'revision_gate')?.status).toBe('awaiting_confirm');

    // Submit the revision brief → writer reworks → critique again
    await ctx.engine.submitInput(run.id, { content: 'Keep scene 2 inside the library' });
    steps = await ctx.repos.runs.getSteps(run.id);
    expect(steps.find((s) => s.stepDefId === 'critique')?.status).toBe('awaiting_confirm');

    // Draft got a second version from the rework
    const drafts = await ctx.repos.artifacts.findByProjectAndType(projectId, 'writing.draft');
    expect(drafts[0].currentVersion).toBe(2);
    // Revision brief persisted as an artifact
    const briefs = await ctx.repos.artifacts.findByProjectAndType(projectId, 'writing.revision_brief');
    expect(briefs[0].currentVersion).toBe(1);

    const finished = await autoApprove(ctx, run.id);
    expect(finished.status).toBe('completed');
  });

  it('rewind re-executes from the target step and preserves prior versions', async () => {
    const run = await ctx.engine.startRun({
      projectId,
      workflowId: 'writing.continuation',
      userRequest: 'Continue the story',
    });
    await autoApprove(ctx, run.id);

    // Rewind from the end back to research (step 6 → step 2 analog)
    await ctx.engine.rewind(run.id, 'research');
    const finished = await autoApprove(ctx, run.id);
    expect(finished.status).toBe('completed');

    // Re-executed steps produced new versions; old ones preserved
    const evidence = await ctx.repos.artifacts.findByProjectAndType(projectId, 'writing.canon_evidence');
    expect(evidence[0].currentVersion).toBe(2);
    const history = await ctx.repos.artifacts.getVersionHistory(evidence[0].id);
    expect(history).toHaveLength(2);

    const logs = await ctx.repos.runLogs.query({ runId: run.id, action: 'rewind' });
    expect(logs).toHaveLength(1);
  });

  it('branchAndRewind creates a version fork tagged with the branch id', async () => {
    const run = await ctx.engine.startRun({
      projectId,
      workflowId: 'writing.continuation',
      userRequest: 'Continue the story',
    });
    await autoApprove(ctx, run.id);

    const { branchId } = await ctx.engine.branchAndRewind(run.id, 'write', 'alt-ending');
    const finished = await autoApprove(ctx, run.id);
    expect(finished.status).toBe('completed');

    // Branch row persisted
    const branches = await ctx.repos.branches.listByRun(run.id);
    expect(branches).toHaveLength(1);
    expect(branches[0].id).toBe(branchId);
    expect(branches[0].name).toBe('alt-ending');

    // Draft history forked: v1 on main (null), v2 on the branch
    const drafts = await ctx.repos.artifacts.findByProjectAndType(projectId, 'writing.draft');
    const history = await ctx.repos.artifacts.getVersionHistory(drafts[0].id);
    expect(history).toHaveLength(2);
    expect(history[0].branchId).toBeNull();
    expect(history[1].branchId).toBe(branchId);
  });

  it('suspend blocks progress; resume returns to the same gate', async () => {
    const run = await ctx.engine.startRun({
      projectId,
      workflowId: 'writing.continuation',
      userRequest: 'Continue the story',
    });

    await ctx.engine.suspend(run.id);
    expect((await ctx.engine.getRun(run.id)).status).toBe('suspended');

    const resumed = await ctx.engine.resume(run.id);
    expect(resumed.status).toBe('executing');
    const steps = await ctx.repos.runs.getSteps(run.id);
    expect(steps.find((s) => s.stepDefId === 'plan')?.status).toBe('awaiting_confirm');

    const finished = await autoApprove(ctx, run.id);
    expect(finished.status).toBe('completed');
  });

  it('LLM failure fails the step and the run after retries', async () => {
    const failing = new MockLLMAdapter({ failOnCalls: [0, 1, 2, 3, 4] });
    const failCtx = await createAppContext({ llm: failing, logger: silentLogger });
    const failProject = await createProject(failCtx);

    const run = await failCtx.engine.startRun({
      projectId: failProject,
      workflowId: 'writing.continuation',
      userRequest: 'Continue the story',
    });

    expect(run.status).toBe('failed');
    const steps = await failCtx.repos.runs.getSteps(run.id);
    expect(steps.find((s) => s.stepDefId === 'plan')?.status).toBe('failed');
    const errors = await failCtx.repos.runLogs.query({ runId: run.id, action: 'error' });
    expect(errors.length).toBeGreaterThanOrEqual(1);
    failCtx.connection.sqlite.close();
  });
});
