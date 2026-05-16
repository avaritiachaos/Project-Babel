import { ContextLayer } from '../models';
import { ILogger } from '../ports';

export class BudgetManager {
  constructor(private logger: ILogger) {}

  calculateBudget(
    maxTokens: number,
    coreFrameTokens: number,
    userMessageTokens: number
  ): number {
    // Budget = total - core frame - user message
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

  optimizeLayers(
    layers: ContextLayer[],
    budget: number
  ): { layers: ContextLayer[]; totalTokens: number; trimmed: boolean } {
    // Sort by priority (0 = must-include, higher = more expendable)
    const sorted = [...layers].sort((a, b) => a.priority - b.priority);

    let used = 0;
    const result: ContextLayer[] = [];
    let trimmed = false;

    for (const layer of sorted) {
      if (used + layer.tokenCount <= budget) {
        result.push(layer);
        used += layer.tokenCount;
      } else {
        if (layer.priority === 0) {
          // Must-include layer - this is a fatal error
          throw new Error(`Context budget exceeded by must-include layer: ${layer.type}`);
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
    // Simple estimation: ~4 characters per token
    return Math.ceil(text.length / 4);
  }
}