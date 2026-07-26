import { RunStep, WorkflowStep, ContextPack, RoleConfig } from '../models';
import { ILLMAdapter, ILogger, LLMCompleteResult } from '../ports';

export interface DispatchOptions {
  model: string;
  temperature?: number;
  maxTokens?: number;
}

export interface DispatchResult {
  output: Record<string, unknown>;
  toolCalls?: unknown[];
  usage: LLMCompleteResult['usage'];
}

export class Dispatcher {
  constructor(
    private llmAdapter: ILLMAdapter,
    private logger: ILogger
  ) {}

  async dispatch(
    step: RunStep,
    workflowStep: WorkflowStep,
    role: RoleConfig,
    context: ContextPack,
    options: DispatchOptions
  ): Promise<DispatchResult> {
    const maxAttempts = 1 + (role.maxRetries ?? 0);
    const backoffMs = workflowStep.retryPolicy?.backoffMs ?? 1000;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      this.logger.info('Dispatching step to LLM', {
        stepId: step.id,
        roleId: role.id,
        model: options.model,
        attempt,
      });

      try {
        const result = await this.llmAdapter.complete({
          model: options.model,
          messages: this.prepareMessages(context),
          temperature: options.temperature,
          maxTokens: options.maxTokens ?? 4096,
        });

        this.logger.info('LLM response received', { stepId: step.id, usage: result.usage });

        const output = this.parseOutput(result.content, role);
        return { output, toolCalls: result.toolCalls, usage: result.usage };
      } catch (err) {
        lastError = err as Error;
        this.logger.warn('LLM dispatch attempt failed', {
          stepId: step.id,
          attempt,
          error: lastError.message,
        });
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, backoffMs * attempt));
        }
      }
    }

    throw new Error(
      `Dispatch failed after ${maxAttempts} attempt(s) for step ${step.stepDefId}: ${lastError?.message}`
    );
  }

  private prepareMessages(context: ContextPack): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];

    // Add context layers as messages
    for (const layer of context.layers) {
      switch (layer.type) {
        case 'core_frame':
        case 'system':
        case 'project':
          messages.push({ role: 'system', content: layer.content });
          break;
        case 'user':
          messages.push({ role: 'user', content: layer.content });
          break;
        case 'handoff':
        case 'artifact':
        case 'source':
          // These are typically included in system prompt or as context
          messages.push({ role: 'system', content: layer.content });
          break;
      }
    }

    return messages;
  }

  private parseOutput(content: string, role: RoleConfig): Record<string, unknown> {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(content);
    } catch {
      // If not JSON, return as plain text
      parsed = { content };
    }

    // Validate against the role's output schema when one is provided.
    // Packs may leave outputSchema as {} (no contract) — only enforce when
    // the value is an actual Zod schema.
    const schema = role.outputSchema as { safeParse?: (v: unknown) => { success: boolean; error?: { message: string } } };
    if (schema && typeof schema.safeParse === 'function') {
      const result = schema.safeParse(parsed);
      if (!result.success) {
        throw new Error(`Output violates role output schema: ${result.error?.message}`);
      }
    }

    return parsed;
  }
}
