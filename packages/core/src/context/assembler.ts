import { v4 as uuidv4 } from 'uuid';
import { ContextPack, ContextLayer, RoleConfig, WorkflowStep } from '../models';
import { ILogger } from '../ports';
import { createCoreFrameLayers } from './core-frame';
import { BudgetManager } from './budget';
import { applyContextStrategy, CandidateContext } from './strategies';
import { estimateTokens } from './tokens';

export class ContextAssembler {
  private budgetManager: BudgetManager;

  constructor(private logger: ILogger) {
    this.budgetManager = new BudgetManager(logger);
  }

  /**
   * Assemble the context pack for one step dispatch.
   *
   * The candidate context is filtered through the role's contextStrategy
   * against the step's inputMappings (shared / handoff_only / isolated),
   * then fitted to the budget with Core Frame layers protected.
   */
  async assemble(
    step: WorkflowStep,
    role: RoleConfig,
    context: CandidateContext,
    budget: number,
    ids?: { runId?: string; stepId?: string }
  ): Promise<ContextPack> {
    this.logger.info('Assembling context', {
      stepId: step.id,
      roleId: role.id,
      strategy: role.contextStrategy,
      budget,
    });

    // Create core frame layers (immutable, never trimmed)
    const coreFrameLayers = createCoreFrameLayers(
      JSON.stringify(role.outputSchema),
      role.capabilities
    );

    // Apply the role's context strategy before building layers
    const visible = applyContextStrategy(role.contextStrategy, context, step.inputMappings);

    const contentLayers = this.createContentLayers(role, visible);
    const allLayers = [...coreFrameLayers, ...contentLayers];

    // Fit to budget — throws if a must-include layer alone exceeds it
    const fitted = this.budgetManager.optimizeLayers(allLayers, budget);

    const contextPack: ContextPack = {
      id: uuidv4(),
      runId: ids?.runId ?? '',
      stepId: ids?.stepId ?? step.id,
      roleId: role.id,
      strategy: role.contextStrategy,
      layers: fitted.layers,
      totalTokens: fitted.totalTokens,
      budgetMax: budget,
      assembledAt: new Date(),
    };

    this.logger.info('Context assembled', {
      stepId: step.id,
      totalTokens: fitted.totalTokens,
      layers: fitted.layers.length,
      trimmed: fitted.trimmed,
    });

    return contextPack;
  }

  private createContentLayers(role: RoleConfig, context: CandidateContext): ContextLayer[] {
    const layers: ContextLayer[] = [];

    // Role system prompt — must-include
    layers.push({
      type: 'system',
      priority: 0,
      content: role.systemPrompt,
      tokenCount: estimateTokens(role.systemPrompt),
      mutable: true,
    });

    // Handoffs from predecessor steps
    for (const handoff of context.handoffs ?? []) {
      const content = `## Handoff Summary\n\n${handoff.narrative}\n\n### Key Findings\n${handoff.keyFindings.map((f) => `- ${f}`).join('\n')}`;
      layers.push({
        type: 'handoff',
        priority: 2,
        content,
        tokenCount: estimateTokens(content),
        mutable: true,
      });
    }

    // Artifacts
    for (const artifact of context.artifacts ?? []) {
      layers.push({
        type: 'artifact',
        priority: 3,
        content: artifact.content,
        tokenCount: estimateTokens(artifact.content),
        mutable: true,
        ref: artifact.type,
      });
    }

    // Sources
    for (const source of context.sources ?? []) {
      layers.push({
        type: 'source',
        priority: 4,
        content: source.content,
        tokenCount: estimateTokens(source.content),
        mutable: true,
      });
    }

    // User message — must-include
    if (context.userMessage) {
      layers.push({
        type: 'user',
        priority: 0,
        content: context.userMessage,
        tokenCount: estimateTokens(context.userMessage),
        mutable: true,
      });
    }

    return layers;
  }
}
