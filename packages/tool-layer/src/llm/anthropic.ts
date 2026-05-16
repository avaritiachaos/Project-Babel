import { ILLMAdapter, LLMCompleteParams, LLMCompleteResult, LLMStreamChunk } from '@project-babel/core';

export class AnthropicAdapter implements ILLMAdapter {
  constructor(private apiKey: string) {}

  async complete(params: LLMCompleteParams): Promise<LLMCompleteResult> {
    // TODO: Implement Anthropic completion
    throw new Error('Not implemented');
  }

  async *stream(params: LLMCompleteParams): AsyncIterable<LLMStreamChunk> {
    // TODO: Implement Anthropic streaming
    throw new Error('Not implemented');
  }
}