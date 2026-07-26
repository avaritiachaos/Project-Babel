import { v4 as uuidv4 } from 'uuid';
import {
  Artifact,
  ContextPack,
  PackManifest,
  RoleConfig,
  Run,
  RunLog,
  RunStep,
  Workflow,
  WorkflowStep,
} from '../models';
import {
  IArtifactRepository,
  IBranchRepository,
  IContextSnapshotStore,
  IHandoffRepository,
  ILLMAdapter,
  ILogger,
  IProjectRepository,
  IRunLogSink,
  IRunRepository,
  ISourceRepository,
} from '../ports';
import { PackRegistry } from '../registry/pack-registry';
import { ContextAssembler } from '../context/assembler';
import { CandidateContext } from '../context/strategies';
import { Summarizer } from '../context/summarizer';
import { estimateTokens } from '../context/tokens';
import { Dispatcher } from './dispatcher';
import { RunMachine } from './run-machine';
import { StepMachine } from './step-machine';
import { RewindManager } from './rewind';

/** HandoffSummary compression target (whitepaper §5.5 default). */
const HANDOFF_MAX_TOKENS = 1024;

export interface RunEngineConfig {
  /** Model ID handed to the LLM adapter. */
  model: string;
  temperature?: number;
  maxTokens?: number;
  /** Context assembly budget in tokens (fallback when the role has none). */
  tokenBudget?: number;
}

export interface RunEngineDeps {
  projectRepo: IProjectRepository;
  runRepo: IRunRepository;
  artifactRepo: IArtifactRepository;
  runLog: IRunLogSink;
  snapshotStore: IContextSnapshotStore;
  packRegistry: PackRegistry;
  llm: ILLMAdapter;
  logger: ILogger;
  config: RunEngineConfig;
  sourceRepo?: ISourceRepository;
  handoffRepo?: IHandoffRepository;
  branchRepo?: IBranchRepository;
}

export interface StartRunParams {
  projectId: string;
  workflowId: string; // namespaced: "writing.continuation"
  userRequest: string;
  config?: Record<string, unknown>;
}

const DEFAULT_TOKEN_BUDGET = 16000;

/**
 * The execution engine: drives a run through its workflow until it either
 * completes, fails, or parks at a human gate (awaiting_confirm). Human
 * decisions re-enter through approve / reject / submitInput, which resolve
 * the gate and resume the loop.
 */
export class RunEngine {
  private runMachine: RunMachine;
  private stepMachine: StepMachine;
  private dispatcher: Dispatcher;
  private assembler: ContextAssembler;
  private rewindManager: RewindManager;
  private summarizer: Summarizer;

  constructor(private deps: RunEngineDeps) {
    this.runMachine = new RunMachine(deps.logger);
    this.stepMachine = new StepMachine(deps.logger);
    this.dispatcher = new Dispatcher(deps.llm, deps.logger);
    this.assembler = new ContextAssembler(deps.logger);
    this.rewindManager = new RewindManager(this.runMachine, this.stepMachine, deps.logger);
    this.summarizer = new Summarizer(deps.logger, {
      llm: deps.llm,
      model: deps.config.model,
    });
  }

  // ========== Lifecycle ==========

  async startRun(params: StartRunParams): Promise<Run> {
    const project = await this.deps.projectRepo.findById(params.projectId);
    if (!project) throw new Error(`Project "${params.projectId}" not found`);

    const { workflow } = await this.loadWorkflowById(params.workflowId);

    const now = new Date();
    const run: Run = {
      id: uuidv4(),
      projectId: params.projectId,
      workflowId: params.workflowId,
      status: 'created',
      cursorStepId: workflow.entryStepId,
      userRequest: params.userRequest,
      config: params.config ?? {},
      createdAt: now,
      updatedAt: now,
    };
    await this.deps.runRepo.create(run);

    const stepRows: RunStep[] = workflow.steps.map((stepDef, index) => ({
      id: uuidv4(),
      runId: run.id,
      stepDefId: stepDef.id,
      roleId: stepDef.roleId,
      status: 'pending',
      seq: index,
      input: null,
      output: null,
      contextPackId: null,
      attempt: 1,
      startedAt: null,
      completedAt: null,
    }));
    await this.deps.runRepo.createSteps(stepRows);

    await this.log(run.id, null, null, 'run_start', { userRequest: params.userRequest }, null);

    await this.runMachine.startRun(run);
    await this.deps.runRepo.updateStatus(run.id, run.status, run.cursorStepId);

    await this.advance(run.id);
    return this.getRun(run.id);
  }

  async getRun(runId: string): Promise<Run> {
    const run = await this.deps.runRepo.findById(runId);
    if (!run) throw new Error(`Run "${runId}" not found`);
    return run;
  }

  async suspend(runId: string): Promise<Run> {
    const run = await this.getRun(runId);
    await this.runMachine.suspendRun(run);
    await this.deps.runRepo.updateStatus(run.id, run.status, run.cursorStepId);
    await this.log(run.id, null, null, 'suspend', null, null);
    return run;
  }

  async resume(runId: string): Promise<Run> {
    const run = await this.getRun(runId);
    await this.runMachine.resumeRun(run);
    await this.deps.runRepo.updateStatus(run.id, run.status, run.cursorStepId);
    await this.log(run.id, null, null, 'resume', null, null);
    await this.advance(runId);
    return this.getRun(runId);
  }

  // ========== Human gate decisions ==========

  /** Approve the step currently parked at awaiting_confirm. */
  async approve(runId: string, feedback?: string): Promise<Run> {
    const { run, workflow, stepDef, stepRow } = await this.requireAwaitingStep(runId);

    await this.stepMachine.approveStep(stepRow);
    await this.persistStep(stepRow);
    await this.log(run.id, stepRow.id, stepRow.roleId, 'user_approve', { feedback }, null);

    await this.persistArtifactVersion(run, stepDef, stepRow);
    await this.followEdge(run, workflow, stepDef, 'approved', stepRow);
    await this.advance(runId);
    return this.getRun(runId);
  }

  /** Reject the awaiting step with feedback; the rework edge decides where flow goes. */
  async reject(runId: string, feedback: string): Promise<Run> {
    const { run, workflow, stepDef, stepRow } = await this.requireAwaitingStep(runId);

    await this.stepMachine.rejectStep(stepRow, feedback);
    await this.persistStep(stepRow);
    await this.log(run.id, stepRow.id, stepRow.roleId, 'user_reject', { feedback }, null);

    await this.stepMachine.reworkStep(stepRow);
    await this.persistStep(stepRow);

    await this.followEdge(run, workflow, stepDef, 'rejected');
    await this.advance(runId);
    return this.getRun(runId);
  }

  /** Submit user content for a human_input step parked at the gate. */
  async submitInput(runId: string, content: Record<string, unknown>): Promise<Run> {
    const { run, workflow, stepDef, stepRow } = await this.requireAwaitingStep(runId);
    if (stepDef.type !== 'human_input') {
      throw new Error(`Step "${stepDef.id}" is not a human_input step`);
    }

    await this.stepMachine.approveStep(stepRow, content);
    await this.persistStep(stepRow);
    await this.log(run.id, stepRow.id, stepRow.roleId, 'user_input', content, null);

    await this.persistArtifactVersion(run, stepDef, stepRow);
    await this.followEdge(run, workflow, stepDef, 'submitted', stepRow);
    await this.advance(runId);
    return this.getRun(runId);
  }

  // ========== Rewind & branch ==========

  async rewind(runId: string, targetStepDefId: string, feedback?: string): Promise<Run> {
    const run = await this.getRun(runId);
    const steps = await this.deps.runRepo.getSteps(runId);

    await this.rewindManager.rewindToStep(run, steps, targetStepDefId, feedback);

    for (const step of steps) {
      await this.persistStep(step);
    }
    await this.deps.runRepo.updateStatus(run.id, run.status, run.cursorStepId);
    await this.log(run.id, null, null, 'rewind', { targetStepDefId, feedback }, null);

    await this.advance(runId);
    return this.getRun(runId);
  }

  /**
   * Fork a branch at the current position, then rewind to the target step.
   * Artifact versions produced after this call carry the new branchId,
   * which is what creates the version fork.
   */
  async branchAndRewind(
    runId: string,
    targetStepDefId: string,
    branchName?: string
  ): Promise<{ run: Run; branchId: string }> {
    const run = await this.getRun(runId);
    const steps = await this.deps.runRepo.getSteps(runId);

    const { branchId } = await this.rewindManager.branchAndRewind(
      run,
      steps,
      run.cursorStepId ?? targetStepDefId,
      targetStepDefId
    );

    if (this.deps.branchRepo) {
      await this.deps.branchRepo.create({
        id: branchId,
        runId: run.id,
        parentBranchId: (run.config.activeBranchId as string | undefined) ?? null,
        name: branchName ?? `branch-${branchId.slice(0, 8)}`,
        forkStepId: targetStepDefId,
        createdAt: new Date(),
      });
    }

    run.config = { ...run.config, activeBranchId: branchId };
    await this.deps.runRepo.updateConfig(run.id, run.config);

    for (const step of steps) {
      await this.persistStep(step);
    }
    await this.deps.runRepo.updateStatus(run.id, run.status, run.cursorStepId);
    await this.log(run.id, null, null, 'branch', { branchId, targetStepDefId }, null);

    await this.advance(runId);
    return { run: await this.getRun(runId), branchId };
  }

  // ========== Main loop ==========

  /**
   * Drive the run forward until it completes, fails, or parks at a human
   * gate. Safe to call whenever the run is in 'executing'.
   */
  async advance(runId: string): Promise<void> {
    // Hard bound: a 7-step workflow with rework loops should never come
    // close; this guards against edge-definition bugs looping forever.
    const maxIterations = 200;

    for (let i = 0; i < maxIterations; i++) {
      const run = await this.getRun(runId);
      if (run.status !== 'executing' || !run.cursorStepId) return;

      const { pack, workflow } = await this.loadWorkflowById(run.workflowId);
      const stepDef = workflow.steps.find((s) => s.id === run.cursorStepId);
      if (!stepDef) throw new Error(`Cursor step "${run.cursorStepId}" not in workflow`);

      const steps = await this.deps.runRepo.getSteps(runId);
      const stepRow = steps.find((s) => s.stepDefId === stepDef.id);
      if (!stepRow) throw new Error(`No run_steps row for step "${stepDef.id}"`);

      if (stepRow.status === 'awaiting_confirm') return; // parked at a gate

      // Re-visit of a step that already ran (backward rework edge):
      // reset it for a new attempt.
      if (stepRow.status !== 'pending' && stepRow.status !== 'rework') {
        stepRow.status = 'rework';
        stepRow.output = null;
        stepRow.completedAt = null;
        await this.persistStep(stepRow);
      }

      if (stepDef.type === 'human_input') {
        await this.stepMachine.awaitInput(stepRow);
        await this.persistStep(stepRow);
        await this.log(run.id, stepRow.id, stepRow.roleId, 'confirm_request', {
          stepDefId: stepDef.id,
          kind: 'human_input',
        }, null);
        return;
      }

      const role = this.findRole(pack, stepDef.roleId);

      await this.stepMachine.dispatchStep(stepRow, stepDef);
      await this.persistStep(stepRow);
      await this.log(run.id, stepRow.id, role.id, 'dispatch', { stepDefId: stepDef.id, attempt: stepRow.attempt }, null);

      try {
        // Context assembly can throw (ContextBudgetExceededError) — it must
        // fail the step and the run, not strand the step in 'dispatching'.
        const contextPack = await this.assembleContext(run, pack, stepDef, role, stepRow);
        stepRow.contextPackId = contextPack.id;

        await this.stepMachine.executeStep(stepRow);
        await this.persistStep(stepRow);

        const startedAt = Date.now();
        await this.log(run.id, stepRow.id, role.id, 'llm_call', { model: this.deps.config.model, totalTokens: contextPack.totalTokens }, null);

        const result = await this.dispatcher.dispatch(stepRow, stepDef, role, contextPack, {
          model: this.deps.config.model,
          temperature: this.deps.config.temperature,
          maxTokens: this.deps.config.maxTokens,
        });

        await this.log(
          run.id,
          stepRow.id,
          role.id,
          'llm_response',
          null,
          result.output,
          {
            prompt: result.usage.promptTokens,
            completion: result.usage.completionTokens,
          },
          Date.now() - startedAt
        );

        await this.stepMachine.completeStep(stepRow, result.output, stepDef);
        await this.persistStep(stepRow);
      } catch (err) {
        const message = (err as Error).message;
        await this.stepMachine.failStep(stepRow, message);
        await this.persistStep(stepRow);
        await this.log(run.id, stepRow.id, role.id, 'error', null, { error: message });

        await this.runMachine.failRun(run, message);
        await this.deps.runRepo.updateStatus(run.id, run.status, run.cursorStepId);
        return;
      }

      // completeStep resolved the gate: gated steps park, auto steps accept.
      // (Re-read through RunStepStatus — the machines mutate in place, which
      // TS narrowing can't see.)
      const statusAfter = stepRow.status as RunStep['status'];
      if (statusAfter === 'awaiting_confirm') {
        await this.log(run.id, stepRow.id, role.id, 'confirm_request', { stepDefId: stepDef.id }, null);
        return;
      }

      // Auto step accepted: persist artifact, follow the default forward edge.
      await this.persistArtifactVersion(run, stepDef, stepRow);
      await this.followEdge(run, workflow, stepDef, undefined, stepRow);
    }

    throw new Error(`advance() exceeded ${maxIterations} iterations — possible workflow loop`);
  }

  // ========== Internals ==========

  private async requireAwaitingStep(runId: string): Promise<{
    run: Run;
    pack: PackManifest;
    workflow: Workflow;
    stepDef: WorkflowStep;
    stepRow: RunStep;
  }> {
    const run = await this.getRun(runId);
    const { pack, workflow } = await this.loadWorkflowById(run.workflowId);
    const steps = await this.deps.runRepo.getSteps(runId);

    const stepRow = steps.find((s) => s.status === 'awaiting_confirm');
    if (!stepRow) throw new Error(`Run "${runId}" has no step awaiting confirmation`);

    const stepDef = workflow.steps.find((s) => s.id === stepRow.stepDefId);
    if (!stepDef) throw new Error(`Workflow step "${stepRow.stepDefId}" not found`);

    return { run, pack, workflow, stepDef, stepRow };
  }

  private async loadWorkflowById(workflowId: string): Promise<{ pack: PackManifest; workflow: Workflow }> {
    const packId = workflowId.split('.')[0];
    const pack = await this.deps.packRegistry.getPack(packId);
    if (!pack) throw new Error(`Pack "${packId}" is not registered`);

    const workflow = pack.workflows.find((w) => w.id === workflowId);
    if (!workflow) throw new Error(`Workflow "${workflowId}" not found in pack "${packId}"`);

    return { pack, workflow };
  }

  private findRole(pack: PackManifest, roleId: string): RoleConfig {
    const role = pack.roles.find((r) => r.id === roleId);
    if (!role) throw new Error(`Role "${roleId}" not found in pack "${pack.packId}"`);
    return role;
  }

  /**
   * Follow the edge matching the condition (undefined = the default
   * unconditioned edge of an auto step). A null target completes the run.
   * Forward transitions generate a HandoffSummary from the source step to
   * the target step (whitepaper: stateless handoff on every role switch).
   */
  private async followEdge(
    run: Run,
    workflow: Workflow,
    stepDef: WorkflowStep,
    condition: string | undefined,
    sourceStepRow?: RunStep
  ): Promise<void> {
    const edge =
      (condition !== undefined
        ? stepDef.next.find((e) => e.condition === condition)
        : undefined) ?? stepDef.next.find((e) => e.condition === undefined);

    if (!edge) {
      throw new Error(
        `Step "${stepDef.id}" has no edge for condition "${condition}" and no default edge`
      );
    }

    if (edge.targetStepId === null) {
      run.status = 'completed';
      run.cursorStepId = null;
      await this.deps.runRepo.updateStatus(run.id, 'completed', null);
      await this.log(run.id, null, null, 'run_completed', null, null);
      return;
    }

    if (edge.edgeType === 'forward' && sourceStepRow?.output && this.deps.handoffRepo) {
      await this.generateHandoff(run, sourceStepRow, edge.targetStepId);
    }

    run.cursorStepId = edge.targetStepId;
    await this.deps.runRepo.updateStatus(run.id, run.status, edge.targetStepId);
    await this.log(run.id, null, null, 'step_transition', {
      from: stepDef.id,
      to: edge.targetStepId,
      condition,
      edgeType: edge.edgeType,
    }, null);
  }

  /** Compress the source step's output into a HandoffSummary for the target step. */
  private async generateHandoff(
    run: Run,
    sourceStepRow: RunStep,
    targetStepDefId: string
  ): Promise<void> {
    if (!this.deps.handoffRepo || !sourceStepRow.output) return;

    const steps = await this.deps.runRepo.getSteps(run.id);
    const targetRow = steps.find((s) => s.stepDefId === targetStepDefId);
    if (!targetRow) return;

    const output = sourceStepRow.output;
    const rawContent =
      typeof output.content === 'string' ? output.content : JSON.stringify(output);

    try {
      const narrative = await this.summarizer.summarize(rawContent, HANDOFF_MAX_TOKENS);
      const handoff = {
        id: uuidv4(),
        runId: run.id,
        fromStepId: sourceStepRow.id,
        fromRoleId: sourceStepRow.roleId,
        toStepId: targetRow.id,
        toRoleId: targetRow.roleId,
        narrative,
        keyFindings: [],
        constraints: [],
        artifactRefs: [],
        tokenCount: estimateTokens(narrative),
        createdAt: new Date(),
      };
      await this.deps.handoffRepo.create(handoff);
      await this.log(run.id, sourceStepRow.id, sourceStepRow.roleId, 'handoff', {
        toStepId: targetRow.id,
        toRoleId: targetRow.roleId,
        tokenCount: handoff.tokenCount,
      }, null);
    } catch (err) {
      // A failed handoff must not fail the run — the next step still has
      // its mapped artifacts.
      this.deps.logger.warn('Handoff generation failed', {
        runId: run.id,
        fromStepId: sourceStepRow.id,
        error: (err as Error).message,
      });
    }
  }

  private async assembleContext(
    run: Run,
    pack: PackManifest,
    stepDef: WorkflowStep,
    role: RoleConfig,
    stepRow: RunStep
  ): Promise<ContextPack> {
    const strategy = role.contextStrategy;
    const candidate: CandidateContext = {
      artifacts: [],
      sources: [],
      handoffs: [],
      userMessage: undefined,
    };

    // Artifacts: 'shared' sees every artifact type the pack defines;
    // other strategies only gather what the step explicitly maps.
    const artifactTypes =
      strategy === 'shared'
        ? pack.artifactTypes.map((typeDef) => ({ ref: typeDef.id, optional: true }))
        : stepDef.inputMappings
            .filter((m) => m.source === 'artifact')
            .map((m) => ({ ref: m.ref, optional: m.optional }));

    for (const { ref, optional } of artifactTypes) {
      const content = await this.latestArtifactContent(run.projectId, ref);
      if (content !== null) {
        candidate.artifacts!.push({ type: ref, content });
      } else if (!optional) {
        this.deps.logger.warn('Required artifact missing from context', {
          stepId: stepDef.id,
          artifactType: ref,
        });
      }
    }

    // Sources: only when the step maps them (they can be huge)
    if (stepDef.inputMappings.some((m) => m.source === 'source') && this.deps.sourceRepo) {
      const chunks = await this.deps.sourceRepo.listChunksByProject(run.projectId);
      for (const chunk of chunks) {
        candidate.sources!.push({ content: chunk.content, metadata: chunk.metadata });
      }
    }

    // Handoffs: gathered for shared/handoff_only; 'isolated' never sees them
    // (applyContextStrategy drops them again as a second line of defense).
    // Rework loops produce multiple handoffs from the same source step —
    // keep only the latest per source so superseded summaries don't pile up.
    if (strategy !== 'isolated' && this.deps.handoffRepo) {
      const handoffs = await this.deps.handoffRepo.findByToStep(stepRow.id);
      const latestBySource = new Map<string, (typeof handoffs)[number]>();
      for (const handoff of handoffs) {
        latestBySource.set(handoff.fromStepId, handoff); // sorted by createdAt asc
      }
      for (const handoff of latestBySource.values()) {
        candidate.handoffs!.push({
          narrative: handoff.narrative,
          keyFindings: handoff.keyFindings,
        });
      }
    }

    // User request reaches every step; rejection feedback must reach the retry
    let userMessage = run.userRequest;
    const feedback = stepRow.input?.user_feedback;
    if (typeof feedback === 'string' && feedback.length > 0) {
      userMessage = `${userMessage}\n\n## Reviewer feedback on the previous attempt\n${feedback}`;
    }
    candidate.userMessage = userMessage;

    const budget = role.tokenBudget ?? this.deps.config.tokenBudget ?? DEFAULT_TOKEN_BUDGET;
    const contextPack = await this.assembler.assemble(stepDef, role, candidate, budget, {
      runId: run.id,
      stepId: stepRow.id,
    });

    await this.deps.snapshotStore.save({
      id: contextPack.id,
      runId: run.id,
      stepId: stepRow.id,
      strategy: contextPack.strategy,
      assembledJson: JSON.stringify(contextPack),
      totalTokens: contextPack.totalTokens,
      budgetMax: contextPack.budgetMax,
      expiresAt: null,
      createdAt: new Date(),
    });

    return contextPack;
  }

  private async latestArtifactContent(projectId: string, artifactType: string): Promise<string | null> {
    const candidates = await this.deps.artifactRepo.findByProjectAndType(projectId, artifactType);
    if (candidates.length === 0) return null;

    // Most recently created artifact of this type wins
    const artifact = candidates[candidates.length - 1];
    const version = await this.deps.artifactRepo.getVersion(artifact.id, artifact.currentVersion);
    return version?.content ?? null;
  }

  /** Persist an accepted step's output as a new artifact version. */
  private async persistArtifactVersion(run: Run, stepDef: WorkflowStep, stepRow: RunStep): Promise<void> {
    if (!stepDef.outputArtifactType || stepRow.output === null) return;

    const existing = await this.deps.artifactRepo.findByProjectAndType(
      run.projectId,
      stepDef.outputArtifactType
    );

    let artifact: Artifact;
    let nextVersion: number;
    if (existing.length === 0) {
      artifact = {
        id: uuidv4(),
        projectId: run.projectId,
        artifactType: stepDef.outputArtifactType,
        currentVersion: 1,
        createdAt: new Date(),
      };
      await this.deps.artifactRepo.create(artifact);
      nextVersion = 1;
    } else {
      artifact = existing[existing.length - 1];
      nextVersion = artifact.currentVersion + 1;
    }

    const output = stepRow.output;
    const content =
      typeof output.content === 'string' ? output.content : JSON.stringify(output);

    await this.deps.artifactRepo.createVersion(artifact.id, {
      id: uuidv4(),
      artifactId: artifact.id,
      version: nextVersion,
      content,
      metadata: { stepDefId: stepDef.id, attempt: stepRow.attempt },
      roleId: stepRow.roleId,
      runId: run.id,
      stepId: stepRow.id,
      branchId: (run.config.activeBranchId as string | undefined) ?? null,
      createdAt: new Date(),
    });

    await this.log(run.id, stepRow.id, stepRow.roleId, 'artifact_version', {
      artifactId: artifact.id,
      artifactType: stepDef.outputArtifactType,
      version: nextVersion,
    }, null);
  }

  private async persistStep(step: RunStep): Promise<void> {
    await this.deps.runRepo.updateStep(step.id, {
      status: step.status,
      input: step.input,
      output: step.output,
      contextPackId: step.contextPackId,
      attempt: step.attempt,
      startedAt: step.startedAt,
      completedAt: step.completedAt,
    });
  }

  private async log(
    runId: string,
    stepId: string | null,
    roleId: string | null,
    action: string,
    input: unknown,
    output: unknown,
    tokenUsage: { prompt: number; completion: number } | null = null,
    durationMs: number | null = null
  ): Promise<void> {
    const entry: RunLog = {
      id: uuidv4(),
      runId,
      stepId,
      roleId,
      level: action === 'error' ? 'error' : 'info',
      action,
      input: input ?? null,
      output: output ?? null,
      tokenUsage,
      durationMs,
      timestamp: new Date(),
    };
    await this.deps.runLog.append(entry);
  }
}
