import Anthropic from '@anthropic-ai/sdk';
import {
  ILLMAdapter,
  LLMCompleteParams,
  LLMCompleteResult,
  LLMStreamChunk,
  LLMToolCall,
} from '@project-babel/core';

export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5';

/**
 * Newest Claude models (Opus 5 / Fable 5 / Sonnet 5 / Opus 4.7+) reject
 * temperature/top_p/top_k with a 400 — sampling params were removed.
 * Only forward temperature to models that still accept it.
 */
function supportsSamplingParams(model: string): boolean {
  return !/(fable-5|mythos|opus-5|opus-4-7|opus-4-8|sonnet-5)/.test(model);
}

/**
 * Map the core port's request shape to an Anthropic Messages API request.
 * Exported for unit testing without an API key.
 */
export function buildAnthropicRequest(
  params: LLMCompleteParams
): Anthropic.MessageCreateParamsNonStreaming {
  const model = params.model && params.model !== 'default' ? params.model : DEFAULT_ANTHROPIC_MODEL;

  // The port carries system prompts inside messages[]; the Anthropic API
  // takes them as a top-level param.
  const systemParts: string[] = [];
  const messages: Anthropic.MessageParam[] = [];

  for (const message of params.messages) {
    switch (message.role) {
      case 'system':
        systemParts.push(message.content);
        break;
      case 'user':
        messages.push({ role: 'user', content: message.content });
        break;
      case 'assistant':
        messages.push({ role: 'assistant', content: message.content });
        break;
      case 'tool':
        messages.push({
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: message.toolCallId ?? '',
              content: message.content,
            },
          ],
        });
        break;
    }
  }

  if (messages.length === 0 || messages[0].role !== 'user') {
    messages.unshift({ role: 'user', content: 'Begin.' });
  }

  const request: Anthropic.MessageCreateParamsNonStreaming = {
    model,
    max_tokens: params.maxTokens ?? 4096,
    messages,
  };

  if (systemParts.length > 0) {
    request.system = systemParts.join('\n\n');
  }

  if (params.temperature !== undefined && supportsSamplingParams(model)) {
    request.temperature = params.temperature;
  }

  if (params.tools && params.tools.length > 0) {
    // Port tool shape {type:'function', function:{name, description, parameters}}
    // maps to the Anthropic {name, description, input_schema} shape.
    request.tools = params.tools.map((tool) => ({
      name: tool.function.name,
      description: tool.function.description,
      input_schema: tool.function.parameters as Anthropic.Tool.InputSchema,
    }));

    if (params.toolChoice) {
      request.tool_choice =
        params.toolChoice === 'required'
          ? { type: 'any' }
          : params.toolChoice === 'none'
            ? { type: 'none' }
            : { type: 'auto' };
    }
  }

  return request;
}

function extractToolCalls(content: Anthropic.ContentBlock[]): LLMToolCall[] {
  return content
    .filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use')
    .map((block) => ({
      id: block.id,
      type: 'function' as const,
      function: {
        name: block.name,
        arguments: JSON.stringify(block.input),
      },
    }));
}

export class AnthropicAdapter implements ILLMAdapter {
  private client: Anthropic;

  constructor(apiKey?: string) {
    // Falls back to ANTHROPIC_API_KEY (or an `ant auth login` profile)
    // when no key is passed explicitly.
    this.client = new Anthropic(apiKey ? { apiKey } : {});
  }

  async complete(params: LLMCompleteParams): Promise<LLMCompleteResult> {
    const response = await this.client.messages.create(buildAnthropicRequest(params));

    if (response.stop_reason === 'refusal') {
      throw new Error('Anthropic API declined the request (stop_reason: refusal)');
    }

    const content = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');
    const toolCalls = extractToolCalls(response.content);

    return {
      content,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      usage: {
        promptTokens: response.usage.input_tokens,
        completionTokens: response.usage.output_tokens,
        totalTokens: response.usage.input_tokens + response.usage.output_tokens,
      },
    };
  }

  async *stream(params: LLMCompleteParams): AsyncIterable<LLMStreamChunk> {
    const stream = this.client.messages.stream(buildAnthropicRequest(params));

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield { type: 'content', content: event.delta.text };
      }
    }

    const final = await stream.finalMessage();

    if (final.stop_reason === 'refusal') {
      throw new Error('Anthropic API declined the request (stop_reason: refusal)');
    }

    for (const toolCall of extractToolCalls(final.content)) {
      yield { type: 'tool_call', toolCall };
    }

    yield {
      type: 'usage',
      usage: {
        promptTokens: final.usage.input_tokens,
        completionTokens: final.usage.output_tokens,
        totalTokens: final.usage.input_tokens + final.usage.output_tokens,
      },
    };
  }
}
