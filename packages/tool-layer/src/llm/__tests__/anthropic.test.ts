import { describe, it, expect } from 'vitest';
import { buildAnthropicRequest, DEFAULT_ANTHROPIC_MODEL, AnthropicAdapter } from '../anthropic';

describe('buildAnthropicRequest', () => {
  it('extracts system messages into the top-level system param', () => {
    const request = buildAnthropicRequest({
      model: 'claude-opus-5',
      messages: [
        { role: 'system', content: 'You are a writer.' },
        { role: 'system', content: 'Canon evidence: ...' },
        { role: 'user', content: 'Write chapter 2.' },
      ],
    });

    expect(request.system).toBe('You are a writer.\n\nCanon evidence: ...');
    expect(request.messages).toEqual([{ role: 'user', content: 'Write chapter 2.' }]);
  });

  it('replaces the placeholder "default" model with the current default', () => {
    const request = buildAnthropicRequest({ model: 'default', messages: [{ role: 'user', content: 'hi' }] });
    expect(request.model).toBe(DEFAULT_ANTHROPIC_MODEL);
  });

  it('drops temperature on models that removed sampling params', () => {
    const request = buildAnthropicRequest({
      model: 'claude-opus-5',
      temperature: 0.7,
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(request).not.toHaveProperty('temperature');
  });

  it('keeps temperature on models that still accept it', () => {
    const request = buildAnthropicRequest({
      model: 'claude-haiku-4-5',
      temperature: 0.7,
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(request.temperature).toBe(0.7);
  });

  it('maps port tools to Anthropic input_schema shape', () => {
    const request = buildAnthropicRequest({
      model: 'claude-opus-5',
      messages: [{ role: 'user', content: 'search' }],
      toolChoice: 'required',
      tools: [
        {
          type: 'function',
          function: {
            name: 'text_search',
            description: 'FTS5 search',
            parameters: { type: 'object', properties: { query: { type: 'string' } } },
          },
        },
      ],
    });

    expect(request.tools).toEqual([
      {
        name: 'text_search',
        description: 'FTS5 search',
        input_schema: { type: 'object', properties: { query: { type: 'string' } } },
      },
    ]);
    expect(request.tool_choice).toEqual({ type: 'any' });
  });

  it('converts tool-role messages into tool_result blocks', () => {
    const request = buildAnthropicRequest({
      model: 'claude-opus-5',
      messages: [
        { role: 'user', content: 'search please' },
        { role: 'assistant', content: 'calling tool' },
        { role: 'tool', content: '{"hits":3}', toolCallId: 'toolu_123' },
      ],
    });

    expect(request.messages[2]).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'toolu_123', content: '{"hits":3}' }],
    });
  });

  it('ensures the first message is a user message', () => {
    const request = buildAnthropicRequest({
      model: 'claude-opus-5',
      messages: [{ role: 'system', content: 'sys only' }],
    });
    expect(request.messages[0].role).toBe('user');
  });
});

// Real API smoke test — opt in with RUN_LLM_SMOKE=1 and a valid ANTHROPIC_API_KEY
describe.skipIf(!process.env.ANTHROPIC_API_KEY || !process.env.RUN_LLM_SMOKE)(
  'AnthropicAdapter smoke test (live API)',
  () => {
    it('completes a trivial prompt', async () => {
      const adapter = new AnthropicAdapter();
      const result = await adapter.complete({
        model: DEFAULT_ANTHROPIC_MODEL,
        maxTokens: 64,
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      });
      expect(result.content.length).toBeGreaterThan(0);
      expect(result.usage.totalTokens).toBeGreaterThan(0);
    }, 60000);
  }
);
