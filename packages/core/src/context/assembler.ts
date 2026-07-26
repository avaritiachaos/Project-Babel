import { v4 as uuidv4 } from 'uuid';
import { ContextPack, ContextLayer, RoleConfig, WorkflowStep } from '../models';
import { ILogger } from '../ports';
import { createCoreFrameLayers } from './core-frame';

export class ContextAssembler {
  constructor(private logger: ILogger) {}

  async assemble(
    step: WorkflowStep,
    role: RoleConfig,
    context: {
      handoffs?: Array<{ narrative: string; keyFindings: string[] }>;
      artifacts?: Array<{ type: string; content: string }>;
      sources?: Array<{ content: string; metadata: Record<string, unknown> }>;
      userMessage?: string;
    },
    budget: number,
    ids?: { runId?: string; stepId?: string }
  ): Promise<ContextPack> {
    this.logger.info('Assembling context', {
      stepId: step.id,
      roleId: role.id,
      strategy: role.contextStrategy,
      budget,
    });

    // Create core frame layers
    const coreFrameLayers = createCoreFrameLayers(
      JSON.stringify(role.outputSchema),
      role.capabilities
    );

    // Create content layers based on strategy
    const contentLayers = await this.createContentLayers(step, role, context);

    // Combine all layers
    const allLayers = [...coreFrameLayers, ...contentLayers];

    // Fit to budget
    const fittedLayers = this.fitToBudget(allLayers, budget);

    // Calculate total tokens
    const totalTokens = fittedLayers.reduce((sum, layer) => sum + layer.tokenCount, 0);

    // Create context pack
    const contextPack: ContextPack = {
      id: uuidv4(),
      runId: ids?.runId ?? '',
      stepId: ids?.stepId ?? step.id,
      roleId: role.id,
      strategy: role.contextStrategy,
      layers: fittedLayers,
      totalTokens,
      budgetMax: budget,
      assembledAt: new Date(),
    };

    this.logger.info('Context assembled', {
      stepId: step.id,
      totalTokens,
      layers: fittedLayers.length,
    });

    return contextPack;
  }

  private async createContentLayers(
    step: WorkflowStep,
    role: RoleConfig,
    context: {
      handoffs?: Array<{ narrative: string; keyFindings: string[] }>;
      artifacts?: Array<{ type: string; content: string }>;
      sources?: Array<{ content: string; metadata: Record<string, unknown> }>;
      userMessage?: string;
    }
  ): Promise<ContextLayer[]> {
    const layers: ContextLayer[] = [];

    // Add role system prompt
    layers.push({
      type: 'system',
      priority: 0,
      content: role.systemPrompt,
      tokenCount: this.estimateTokenCount(role.systemPrompt),
      mutable: true,
    });

    // Add handoffs
    if (context.handoffs) {
      for (const handoff of context.handoffs) {
        const content = `## Handoff Summary\n\n${handoff.narrative}\n\n### Key Findings\n${handoff.keyFindings.map(f => `- ${f}`).join('\n')}`;
        layers.push({
          type: 'handoff',
          priority: 2,
          content,
          tokenCount: this.estimateTokenCount(content),
          mutable: true,
        });
      }
    }

    // Add artifacts
    if (context.artifacts) {
      for (const artifact of context.artifacts) {
        layers.push({
          type: 'artifact',
          priority: 3,
          content: artifact.content,
          tokenCount: this.estimateTokenCount(artifact.content),
          mutable: true,
          ref: artifact.type,
        });
      }
    }

    // Add sources
    if (context.sources) {
      for (const source of context.sources) {
        layers.push({
          type: 'source',
          priority: 4,
          content: source.content,
          tokenCount: this.estimateTokenCount(source.content),
          mutable: true,
        });
      }
    }

    // Add user message
    if (context.userMessage) {
      layers.push({
        type: 'user',
        priority: 0,
        content: context.userMessage,
        tokenCount: this.estimateTokenCount(context.userMessage),
        mutable: true,
      });
    }

    return layers;
  }

  private fitToBudget(layers: ContextLayer[], budget: number): ContextLayer[] {
    // Sort by priority (0 = must-include, higher = more expendable)
    const sorted = [...layers].sort((a, b) => a.priority - b.priority);

    let used = 0;
    const result: ContextLayer[] = [];

    for (const layer of sorted) {
      if (used + layer.tokenCount <= budget) {
        result.push(layer);
        used += layer.tokenCount;
      } else {
        // Budget exceeded
        if (layer.priority === 0) {
          // Must-include layer - this is a fatal error
          throw new Error(`Context budget exceeded by must-include layer: ${layer.type}`);
        }
        // Skip optional layers
        continue;
      }
    }

    return result;
  }

  private estimateTokenCount(text: string): number {
    // Simple estimation: ~4 characters per token
    return Math.ceil(text.length / 4);
  }
}