import { RunStep, WorkflowStep, ContextPack, RoleConfig } from '../models';
import { ILLMAdapter, ILogger } from '../ports';
import { ContextAssembler } from '../context/assembler';

export class Dispatcher {
  constructor(
    private llmAdapter: ILLMAdapter,
    private contextAssembler: ContextAssembler,
    private logger: ILogger
  ) {}

  async dispatch(
    step: RunStep,
    workflowStep: WorkflowStep,
    role: RoleConfig,
    context: ContextPack
  ): Promise<{ output: Record<string, unknown>; toolCalls?: unknown[] }> {
    this.logger.info('Dispatching step to LLM', {
      stepId: step.id,
      roleId: role.id,
      model: 'default',
    });

    // Prepare messages from context
    const messages = this.prepareMessages(context);

    // Call LLM
    const result = await this.llmAdapter.complete({
      model: 'default',
      messages,
      temperature: 0.7,
      maxTokens: 4096,
    });

    this.logger.info('LLM response received', {
      stepId: step.id,
      usage: result.usage,
    });

    // Parse output
    const output = this.parseOutput(result.content, role);

    return {
      output,
      toolCalls: result.toolCalls,
    };
  }

  private prepareMessages(context: ContextPack): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];

    // Add context layers as messages
    for (const layer of context.layers) {
      switch (layer.type) {
        case 'core_frame':
        case 'system':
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
    // Try to parse as JSON
    try {
      return JSON.parse(content);
    } catch {
      // If not JSON, return as plain text
      return { content };
    }
  }
}