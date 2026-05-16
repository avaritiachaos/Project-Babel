import { ILLMAdapter, LLMCompleteParams, LLMCompleteResult, LLMStreamChunk } from '@project-babel/core';

export class OpenAIAdapter implements ILLMAdapter {
  constructor(private apiKey: string) {}

  async complete(params: LLMCompleteParams): Promise<LLMCompleteResult> {
    // TODO: Implement OpenAI completion
    throw new Error('Not implemented');
  }

  async *stream(params: LLMCompleteParams): AsyncIterable<LLMStreamChunk> {
    // TODO: Implement OpenAI streaming
    throw new Error('Not implemented');
  }
}