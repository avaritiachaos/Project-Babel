import {
  ILLMAdapter,
  LLMCompleteParams,
  LLMCompleteResult,
  LLMStreamChunk,
} from '@project-babel/core';

export type MockResponder = (params: LLMCompleteParams, callIndex: number) => string;

export interface MockLLMOptions {
  /**
   * Rules matched against the concatenated message content of each call
   * (checked in order). The first matching rule's response is returned.
   * A string response is used verbatim; a function receives the params.
   */
  rules?: Array<{ match: string | RegExp; respond: string | MockResponder }>;
  /** Fallback when no rule matches. Defaults to a JSON content payload. */
  fallback?: string | MockResponder;
  /** Simulated failure: throw on calls whose index (0-based) is listed. */
  failOnCalls?: number[];
}

/**
 * Deterministic in-process LLM for tests and the CLI runner (M1a: "Mock LLM
 * adapter — returns configurable canned responses"). Also records every call
 * for assertions.
 */
export class MockLLMAdapter implements ILLMAdapter {
  readonly calls: LLMCompleteParams[] = [];

  constructor(private options: MockLLMOptions = {}) {}

  async complete(params: LLMCompleteParams): Promise<LLMCompleteResult> {
    const callIndex = this.calls.length;
    this.calls.push(params);

    if (this.options.failOnCalls?.includes(callIndex)) {
      throw new Error(`MockLLMAdapter: simulated failure on call ${callIndex}`);
    }

    const haystack = params.messages.map((m) => m.content).join('\n');
    let responder: string | MockResponder | undefined;
    for (const rule of this.options.rules ?? []) {
      const matched =
        typeof rule.match === 'string' ? haystack.includes(rule.match) : rule.match.test(haystack);
      if (matched) {
        responder = rule.respond;
        break;
      }
    }
    responder ??=
      this.options.fallback ??
      (() => JSON.stringify({ content: `Mock response #${callIndex + 1}` }));

    const content = typeof responder === 'string' ? responder : responder(params, callIndex);
    const promptTokens = Math.ceil(haystack.length / 4);
    const completionTokens = Math.ceil(content.length / 4);

    return {
      content,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
    };
  }

  async *stream(params: LLMCompleteParams): AsyncIterable<LLMStreamChunk> {
    const result = await this.complete(params);
    yield { type: 'content', content: result.content };
    yield { type: 'usage', usage: result.usage };
  }
}
