import { ContextStrategyEnum } from '../models';

export type ContextStrategy = 'shared' | 'handoff_only' | 'isolated';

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