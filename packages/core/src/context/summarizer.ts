import { ILogger } from '../ports';

export class Summarizer {
  constructor(private logger: ILogger) {}

  async summarize(text: string, maxTokens: number): Promise<string> {
    this.logger.info('Summarizing text', {
      inputLength: text.length,
      maxTokens,
    });

    // Simple truncation for now
    // In a real implementation, this would use an LLM to summarize
    const estimatedTokens = this.estimateTokens(text);
    
    if (estimatedTokens <= maxTokens) {
      return text;
    }

    // Truncate to fit budget
    const ratio = maxTokens / estimatedTokens;
    const truncatedLength = Math.floor(text.length * ratio);
    const truncated = text.substring(0, truncatedLength) + '...';

    this.logger.info('Text summarized', {
      inputLength: text.length,
      outputLength: truncated.length,
      ratio,
    });

    return truncated;
  }

  async compressHandoff(
    narrative: string,
    keyFindings: string[],
    constraints: string[],
    maxTokens: number
  ): Promise<{ narrative: string; keyFindings: string[]; constraints: string[] }> {
    this.logger.info('Compressing handoff', {
      narrativeLength: narrative.length,
      keyFindingsCount: keyFindings.length,
      constraintsCount: constraints.length,
      maxTokens,
    });

    // Estimate current tokens
    const currentTokens = this.estimateTokens(narrative) +
      keyFindings.reduce((sum, f) => sum + this.estimateTokens(f), 0) +
      constraints.reduce((sum, c) => sum + this.estimateTokens(c), 0);

    if (currentTokens <= maxTokens) {
      return { narrative, keyFindings, constraints };
    }

    // Compress proportionally
    const ratio = maxTokens / currentTokens;
    
    // Compress narrative
    const compressedNarrative = await this.summarize(
      narrative,
      Math.floor(this.estimateTokens(narrative) * ratio)
    );

    // Compress key findings
    const compressedFindings = keyFindings.slice(
      0,
      Math.ceil(keyFindings.length * ratio)
    );

    // Compress constraints
    const compressedConstraints = constraints.slice(
      0,
      Math.ceil(constraints.length * ratio)
    );

    this.logger.info('Handoff compressed', {
      inputTokens: currentTokens,
      outputTokens: this.estimateTokens(compressedNarrative) +
        compressedFindings.reduce((sum, f) => sum + this.estimateTokens(f), 0) +
        compressedConstraints.reduce((sum, c) => sum + this.estimateTokens(c), 0),
    });

    return {
      narrative: compressedNarrative,
      keyFindings: compressedFindings,
      constraints: compressedConstraints,
    };
  }

  private estimateTokens(text: string): number {
    // Simple estimation: ~4 characters per token
    return Math.ceil(text.length / 4);
  }
}