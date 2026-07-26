import { describe, it, expect } from 'vitest';
import { estimateTokens } from '../tokens';
import { applyContextStrategy } from '../strategies';
import { BudgetManager, ContextBudgetExceededError } from '../budget';
import { ContextAssembler } from '../assembler';
import { Summarizer } from '../summarizer';
import { ContextLayer, RoleConfig, WorkflowStep } from '../../models';
import { ILogger, ILLMAdapter } from '../../ports';

const silentLogger: ILogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe('estimateTokens (CJK-aware)', () => {
  it('counts CJK characters as ~1 token each', () => {
    const chinese = '主角在旧图书馆发现一封未寄出的信';
    // length/4 would give 4 — the CJK-aware estimate must be near char count
    expect(estimateTokens(chinese)).toBeGreaterThanOrEqual(chinese.length);
  });

  it('keeps ~4 chars/token for latin text', () => {
    expect(estimateTokens('a'.repeat(400))).toBe(100);
  });

  it('handles mixed text', () => {
    const mixed = '第一章 Chapter One';
    expect(estimateTokens(mixed)).toBeGreaterThan(3);
  });

  it('returns 0 for empty text', () => {
    expect(estimateTokens('')).toBe(0);
  });
});

describe('applyContextStrategy', () => {
  const context = {
    handoffs: [{ narrative: 'previous findings', keyFindings: ['A'] }],
    artifacts: [
      { type: 'writing.plan', content: 'the plan' },
      { type: 'writing.draft', content: 'the draft' },
    ],
    sources: [{ content: 'chunk', metadata: {} }],
    userMessage: 'continue',
  };
  const mappings: WorkflowStep['inputMappings'] = [
    { source: 'artifact', ref: 'writing.plan', optional: false },
    { source: 'source', ref: '*', optional: false },
  ];

  it('shared passes everything through', () => {
    const visible = applyContextStrategy('shared', context, mappings);
    expect(visible.artifacts).toHaveLength(2);
    expect(visible.handoffs).toHaveLength(1);
  });

  it('handoff_only keeps handoffs but only mapped artifacts', () => {
    const visible = applyContextStrategy('handoff_only', context, mappings);
    expect(visible.handoffs).toHaveLength(1);
    expect(visible.artifacts?.map((a) => a.type)).toEqual(['writing.plan']);
    expect(visible.sources).toHaveLength(1);
  });

  it('isolated drops handoffs and unmapped inputs', () => {
    const visible = applyContextStrategy('isolated', context, mappings);
    expect(visible.handoffs).toHaveLength(0);
    expect(visible.artifacts?.map((a) => a.type)).toEqual(['writing.plan']);
  });

  it('unmapped sources are dropped outside shared', () => {
    const visible = applyContextStrategy('handoff_only', context, [
      { source: 'artifact', ref: 'writing.plan', optional: false },
    ]);
    expect(visible.sources).toHaveLength(0);
  });
});

describe('BudgetManager — FRAME SUPREMACY', () => {
  const manager = new BudgetManager(silentLogger);

  const coreFrame: ContextLayer = {
    type: 'core_frame',
    priority: -2,
    content: 'frame',
    tokenCount: 50,
    mutable: false,
  };
  const optional: ContextLayer = {
    type: 'artifact',
    priority: 3,
    content: 'artifact',
    tokenCount: 100,
    mutable: true,
  };

  it('throws when a core frame layer alone exceeds the budget', () => {
    expect(() => manager.optimizeLayers([coreFrame], 10)).toThrow(ContextBudgetExceededError);
  });

  it('trims optional layers instead of core frame layers', () => {
    const result = manager.optimizeLayers([optional, coreFrame], 60);
    expect(result.layers).toContain(coreFrame);
    expect(result.layers).not.toContain(optional);
    expect(result.trimmed).toBe(true);
  });

  it('throws when a priority-0 layer does not fit', () => {
    const must: ContextLayer = { ...optional, priority: 0 };
    expect(() => manager.optimizeLayers([coreFrame, must], 60)).toThrow(
      ContextBudgetExceededError
    );
  });
});

describe('ContextAssembler', () => {
  const role: RoleConfig = {
    id: 'writing.writer',
    packId: 'writing',
    name: 'Writer',
    description: 'writes',
    systemPrompt: 'You are a writer.',
    capabilities: [],
    inputSchema: {},
    outputSchema: {},
    contextStrategy: 'handoff_only',
    maxRetries: 2,
  };
  const step: WorkflowStep = {
    id: 'write',
    roleId: 'writing.writer',
    name: 'Write',
    type: 'auto',
    inputMappings: [{ source: 'artifact', ref: 'writing.task_brief', optional: false }],
    outputArtifactType: 'writing.draft',
    next: [],
  };

  it('produces uuid ids and respects the strategy filter', async () => {
    const assembler = new ContextAssembler(silentLogger);
    const pack = await assembler.assemble(
      step,
      role,
      {
        handoffs: [{ narrative: 'handoff', keyFindings: [] }],
        artifacts: [
          { type: 'writing.task_brief', content: 'brief' },
          { type: 'writing.critique', content: 'should be filtered out' },
        ],
        userMessage: 'go',
      },
      10000,
      { runId: '33333333-3333-4333-8333-333333333333', stepId: '44444444-4444-4444-8444-444444444444' }
    );

    expect(pack.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(pack.runId).toBe('33333333-3333-4333-8333-333333333333');
    const artifactLayers = pack.layers.filter((l) => l.type === 'artifact');
    expect(artifactLayers.map((l) => l.ref)).toEqual(['writing.task_brief']);
    expect(pack.layers.some((l) => l.type === 'handoff')).toBe(true);
    expect(pack.layers.filter((l) => l.mutable === false).length).toBe(3); // core frame
  });

  it('throws instead of silently dropping the core frame under a tiny budget', async () => {
    const assembler = new ContextAssembler(silentLogger);
    await expect(
      assembler.assemble(step, role, { userMessage: 'go' }, 5)
    ).rejects.toThrow(ContextBudgetExceededError);
  });
});

describe('Summarizer', () => {
  const longText = 'word '.repeat(2000);

  it('uses the LLM when provided', async () => {
    const llm: ILLMAdapter = {
      complete: async () => ({
        content: 'a faithful summary',
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      }),
      stream: async function* () {},
    };
    const summarizer = new Summarizer(silentLogger, { llm, model: 'mock' });
    expect(await summarizer.summarize(longText, 100)).toBe('a faithful summary');
  });

  it('falls back to truncation when the LLM fails', async () => {
    const llm: ILLMAdapter = {
      complete: async () => {
        throw new Error('down');
      },
      stream: async function* () {},
    };
    const summarizer = new Summarizer(silentLogger, { llm, model: 'mock' });
    const result = await summarizer.summarize(longText, 100);
    expect(result.endsWith('...')).toBe(true);
    expect(result.length).toBeLessThan(longText.length);
  });

  it('returns short text unchanged without calling the LLM', async () => {
    let called = false;
    const llm: ILLMAdapter = {
      complete: async () => {
        called = true;
        return { content: 'x', usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 } };
      },
      stream: async function* () {},
    };
    const summarizer = new Summarizer(silentLogger, { llm });
    expect(await summarizer.summarize('short', 100)).toBe('short');
    expect(called).toBe(false);
  });
});
