/**
 * CLI test runner (M1a primary acceptance):
 * creates a project, registers the writing pack, starts a run, drives all
 * steps with auto-approval, prints the RunLog, then demonstrates rewind and
 * branch. Runs fully offline against the mock LLM adapter.
 *
 *   pnpm --filter @project-babel/server cli
 */
import { v4 as uuidv4 } from 'uuid';
import { MockLLMAdapter } from '@project-babel/tool-layer';
import { AppContext, createAppContext } from './bootstrap';

async function autoDrive(ctx: AppContext, runId: string): Promise<void> {
  for (let guard = 0; guard < 30; guard++) {
    const run = await ctx.engine.getRun(runId);
    if (run.status !== 'executing') return;
    const steps = await ctx.repos.runs.getSteps(runId);
    const awaiting = steps.find((s) => s.status === 'awaiting_confirm');
    if (!awaiting) return;
    if (awaiting.roleId === '__user__') {
      console.log(`  [gate] ${awaiting.stepDefId}: submitting revision brief`);
      await ctx.engine.submitInput(runId, { content: 'CLI revision brief' });
    } else {
      console.log(`  [gate] ${awaiting.stepDefId}: approving`);
      await ctx.engine.approve(runId);
    }
  }
}

async function main() {
  const ctx = await createAppContext({ llm: new MockLLMAdapter() });

  const projectId = uuidv4();
  await ctx.repos.projects.create({
    id: projectId,
    name: 'CLI Demo Project',
    primaryPackId: 'writing',
    enabledPackIds: ['writing'],
    config: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  console.log(`\n== Project created: ${projectId}`);

  console.log('\n== Starting writing.continuation run');
  const run = await ctx.engine.startRun({
    projectId,
    workflowId: 'writing.continuation',
    userRequest: '续写下一章：主角在旧图书馆发现一封未寄出的信。',
  });
  await autoDrive(ctx, run.id);

  let finished = await ctx.engine.getRun(run.id);
  console.log(`\n== Run finished with status: ${finished.status}`);

  const logs = await ctx.repos.runLogs.query({ runId: run.id });
  console.log(`\n== RunLog (${logs.length} entries):`);
  for (const entry of logs) {
    const step = entry.stepId ? ` step=${entry.stepId.slice(0, 8)}` : '';
    console.log(`  ${entry.timestamp.toISOString()} [${entry.action}]${step}`);
  }

  console.log('\n== Rewinding to "research" and re-driving');
  await ctx.engine.rewind(run.id, 'research');
  await autoDrive(ctx, run.id);
  finished = await ctx.engine.getRun(run.id);
  console.log(`   rewind re-run status: ${finished.status}`);

  console.log('\n== Branching at "write" (alt draft) and re-driving');
  const { branchId } = await ctx.engine.branchAndRewind(run.id, 'write', 'cli-alt');
  await autoDrive(ctx, run.id);
  finished = await ctx.engine.getRun(run.id);
  console.log(`   branch re-run status: ${finished.status} (branch ${branchId.slice(0, 8)})`);

  console.log('\n== Artifact version summary:');
  for (const type of [
    'writing.plan',
    'writing.canon_evidence',
    'writing.character_sheet',
    'writing.task_brief',
    'writing.draft',
    'writing.critique',
  ]) {
    const artifacts = await ctx.repos.artifacts.findByProjectAndType(projectId, type);
    if (artifacts.length === 0) continue;
    const history = await ctx.repos.artifacts.getVersionHistory(artifacts[0].id);
    const versions = history
      .map((v) => `v${v.version}${v.branchId ? `@${v.branchId.slice(0, 8)}` : ''}`)
      .join(', ');
    console.log(`  ${type}: ${versions}`);
  }

  const totalLogs = await ctx.repos.runLogs.query({ runId: run.id });
  console.log(`\n== Total RunLog entries: ${totalLogs.length}`);
  ctx.connection.sqlite.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
