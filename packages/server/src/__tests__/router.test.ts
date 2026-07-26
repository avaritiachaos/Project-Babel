import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { ILogger } from '@project-babel/core';
import { MockLLMAdapter } from '@project-babel/tool-layer';
import { AppContext, createAppContext } from '../bootstrap';
import { createCaller } from '../router';

const silentLogger: ILogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe('tRPC router integration (M1b acceptance)', () => {
  let ctx: AppContext;
  let caller: ReturnType<typeof createCaller>;

  beforeEach(async () => {
    ctx = await createAppContext({ llm: new MockLLMAdapter(), logger: silentLogger });
    caller = createCaller(ctx);
  });

  afterEach(() => {
    ctx.connection.sqlite.close();
  });

  it('health responds', async () => {
    const health = await caller.health();
    expect(health.status).toBe('ok');
  });

  it('lists the registered writing pack', async () => {
    const packs = await caller.pack.list();
    expect(packs).toHaveLength(1);
    expect(packs[0].packId).toBe('writing');
  });

  it('drives a full run through the API: create project → start → gates → completed', async () => {
    const project = await caller.project.create({ name: 'API Test Project' });
    expect(project.primaryPackId).toBe('writing');

    const listed = await caller.project.list();
    expect(listed.map((p) => p.id)).toContain(project.id);

    // Start a run — parks at the plan confirm gate
    let run = await caller.run.start({
      projectId: project.id,
      workflowId: 'writing.continuation',
      userRequest: '续写一章',
    });
    expect(run.status).toBe('executing');

    let steps = await caller.run.steps({ runId: run.id });
    expect(steps.find((s) => s.stepDefId === 'plan')?.status).toBe('awaiting_confirm');

    // Reject once with feedback → rework loop → re-parked at plan
    run = await caller.run.reject({ runId: run.id, feedback: 'needs more conflict' });
    steps = await caller.run.steps({ runId: run.id });
    const plan = steps.find((s) => s.stepDefId === 'plan')!;
    expect(plan.status).toBe('awaiting_confirm');
    expect(plan.attempt).toBe(2);

    // Approve through the remaining gates
    for (let guard = 0; guard < 10; guard++) {
      run = await caller.run.get({ runId: run.id });
      if (run.status !== 'executing') break;
      steps = await caller.run.steps({ runId: run.id });
      const awaiting = steps.find((s) => s.status === 'awaiting_confirm');
      if (!awaiting) break;
      if (awaiting.roleId === '__user__') {
        run = await caller.run.submitInput({ runId: run.id, content: 'revision brief' });
      } else {
        run = await caller.run.approve({ runId: run.id });
      }
    }
    expect(run.status).toBe('completed');

    // RunLog inspector data is available
    const logs = await caller.runLog.list({ runId: run.id });
    expect(logs.length).toBeGreaterThanOrEqual(20);

    // Artifacts with type names for the viewer
    const artifacts = await caller.artifact.listByProject({ projectId: project.id });
    const types = artifacts.map((a) => a.artifactType);
    expect(types).toContain('writing.plan');
    expect(types).toContain('writing.draft');

    const draft = artifacts.find((a) => a.artifactType === 'writing.draft')!;
    const versions = await caller.artifact.versions({ artifactId: draft.id });
    expect(versions.length).toBeGreaterThanOrEqual(1);
  });

  it('suspend and resume via the API', async () => {
    const project = await caller.project.create({ name: 'Suspend Test' });
    const run = await caller.run.start({
      projectId: project.id,
      workflowId: 'writing.continuation',
      userRequest: 'test',
    });

    const suspended = await caller.run.suspend({ runId: run.id });
    expect(suspended.status).toBe('suspended');
    const resumed = await caller.run.resume({ runId: run.id });
    expect(resumed.status).toBe('executing');
  });

  it('FTS5 text search over project source chunks', async () => {
    const project = await caller.project.create({ name: 'Search Test' });

    const sourceId = uuidv4();
    await ctx.repos.sources.create({
      id: sourceId,
      projectId: project.id,
      uri: 'file:///novel.txt',
      format: 'plaintext',
      metadata: {},
      createdAt: new Date(),
    });
    await ctx.repos.sources.createChunks([
      {
        id: uuidv4(),
        sourceId,
        seq: 1,
        content: 'The old lighthouse keeper kept a secret journal.',
        tokenCount: 10,
        metadata: {},
      },
      {
        id: uuidv4(),
        sourceId,
        seq: 2,
        content: 'Rain fell on the harbor town all week.',
        tokenCount: 9,
        metadata: {},
      },
    ]);

    const hits = await caller.search.text({ projectId: project.id, query: 'lighthouse' });
    expect(hits).toHaveLength(1);
    expect(hits[0].content).toContain('lighthouse');

    // FTS5 operator characters in a raw user query must not raise SQL errors
    const weird = await caller.search.text({
      projectId: project.id,
      query: 'light-house "secret AND (journal',
    });
    expect(Array.isArray(weird)).toBe(true);
  });
});
