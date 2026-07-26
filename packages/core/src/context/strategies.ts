import { ContextStrategy, WorkflowStep } from '../models';

export type { ContextStrategy };

export interface CandidateContext {
  handoffs?: Array<{ narrative: string; keyFindings: string[] }>;
  artifacts?: Array<{ type: string; content: string }>;
  sources?: Array<{ content: string; metadata: Record<string, unknown> }>;
  userMessage?: string;
}

/**
 * Behavior of the three context strategies (whitepaper §5.5):
 *
 * - shared:       everything gathered is visible (all artifacts + handoffs).
 * - handoff_only: HandoffSummaries from predecessors, plus only the
 *                 artifacts/sources the step explicitly maps — no other
 *                 raw prior-step outputs leak in.
 * - isolated:     no automatic inheritance at all: no handoffs, only
 *                 explicitly mapped artifacts/sources.
 */
export function applyContextStrategy(
  strategy: ContextStrategy,
  context: CandidateContext,
  inputMappings: WorkflowStep['inputMappings']
): CandidateContext {
  if (strategy === 'shared') {
    return context;
  }

  const mappedArtifactRefs = new Set(
    inputMappings.filter((m) => m.source === 'artifact').map((m) => m.ref)
  );
  const mapsSources = inputMappings.some((m) => m.source === 'source');

  const artifacts = (context.artifacts ?? []).filter((a) => mappedArtifactRefs.has(a.type));
  const sources = mapsSources ? context.sources ?? [] : [];

  return {
    handoffs: strategy === 'handoff_only' ? context.handoffs : [],
    artifacts,
    sources,
    userMessage: context.userMessage,
  };
}

export function getStrategyDescription(strategy: ContextStrategy): string {
  switch (strategy) {
    case 'shared':
      return 'All completed steps\' outputs + handoffs are included. Oldest steps are summarized first when budget is tight.';
    case 'handoff_only':
      return 'Only HandoffSummary from direct predecessor step(s) is included. No raw prior-step outputs.';
    case 'isolated':
      return 'No automatic context inheritance. Only explicitly mapped inputs.';
    default:
      return 'Unknown strategy';
  }
}

export function getStrategyUseCase(strategy: ContextStrategy): string {
  switch (strategy) {
    case 'shared':
      return 'Small, tightly-coupled workflows where every role benefits from full visibility.';
    case 'handoff_only':
      return 'Most workflows. Keeps context lean, forces explicit knowledge transfer.';
    case 'isolated':
      return 'Independent parallel tasks (e.g., two researchers searching different source files).';
    default:
      return 'Unknown use case';
  }
}
