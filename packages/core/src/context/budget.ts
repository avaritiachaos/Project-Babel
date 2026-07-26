import { ContextLayer } from '../models';
import { ILogger } from '../ports';
import { estimateTokens } from './tokens';

export class ContextBudgetExceededError extends Error {
  constructor(layerType: string) {
    super(`Context budget exceeded by must-include layer: ${layerType}`);
    this.name = 'ContextBudgetExceededError';
  }
}

/** A layer that may never be trimmed: Core Frame (mutable=false) or priority 0. */
function isMustInclude(layer: ContextLayer): boolean {
  return layer.mutable === false || layer.priority === 0;
}

export class BudgetManager {
  constructor(private logger: ILogger) {}

  /**
   * Patch 7 rule: the effective content budget is the total minus the
   * immovable parts (Core Frame + user message).
   */
  calculateBudget(
    maxTokens: number,
    coreFrameTokens: number,
    userMessageTokens: number
  ): number {
    const budget = maxTokens - coreFrameTokens - userMessageTokens;

    if (budget <= 0) {
      this.logger.warn('Insufficient token budget', {
        maxTokens,
        coreFrameTokens,
        userMessageTokens,
        budget,
      });
      return 0;
    }

    return budget;
  }

  /**
   * Fit layers into the budget by priority. FRAME SUPREMACY: layers with
   * mutable=false (Core Frame) and priority-0 layers are never trimmed —
   * if they alone exceed the budget this is a fatal error, not a silent
   * drop.
   */
  optimizeLayers(
    layers: ContextLayer[],
    budget: number
  ): { layers: ContextLayer[]; totalTokens: number; trimmed: boolean } {
    // Sort by priority (core frame at -2/-1 first, then 0, then expendable)
    const sorted = [...layers].sort((a, b) => a.priority - b.priority);

    let used = 0;
    const result: ContextLayer[] = [];
    let trimmed = false;

    for (const layer of sorted) {
      if (used + layer.tokenCount <= budget) {
        result.push(layer);
        used += layer.tokenCount;
      } else {
        if (isMustInclude(layer)) {
          throw new ContextBudgetExceededError(layer.type);
        }
        // Skip optional layers
        trimmed = true;
        this.logger.debug('Layer trimmed due to budget', {
          layerType: layer.type,
          layerPriority: layer.priority,
          layerTokens: layer.tokenCount,
          remainingBudget: budget - used,
        });
      }
    }

    return {
      layers: result,
      totalTokens: used,
      trimmed,
    };
  }

  estimateTokens(text: string): number {
    return estimateTokens(text);
  }
}
