import { ILogger, ILLMAdapter } from '../ports';
import { estimateTokens } from './tokens';

export interface SummarizerOptions {
  /** When provided, real LLM summarization is used (truncation is the fallback). */
  llm?: ILLMAdapter;
  model?: string;
}

export class Summarizer {
  constructor(
    private logger: ILogger,
    private options: SummarizerOptions = {}
  ) {}

  async summarize(text: string, maxTokens: number): Promise<string> {
    const estimatedTokens = estimateTokens(text);
    if (estimatedTokens <= maxTokens) {
      return text;
    }

    this.logger.info('Summarizing text', {
      inputTokens: estimatedTokens,
      maxTokens,
      mode: this.options.llm ? 'llm' : 'truncate',
    });

    if (this.options.llm) {
      try {
        const result = await this.options.llm.complete({
          model: this.options.model ?? 'default',
          maxTokens,
          messages: [
            {
              role: 'system',
              content:
                'Summarize the following content faithfully and compactly. Keep concrete facts, names, constraints, and decisions. Respond with the summary only.',
            },
            { role: 'user', content: text },
          ],
        });
        if (result.content.trim().length > 0) {
          return result.content.trim();
        }
      } catch (err) {
        this.logger.warn('LLM summarization failed, falling back to truncation', {
          error: (err as Error).message,
        });
      }
    }

    return this.truncate(text, maxTokens, estimatedTokens);
  }

  /** Degraded mode: proportional truncation. */
  private truncate(text: string, maxTokens: number, estimatedTokens: number): string {
    const ratio = maxTokens / estimatedTokens;
    const truncatedLength = Math.floor(text.length * ratio);
    return text.substring(0, truncatedLength) + '...';
  }

  async compressHandoff(
    narrative: string,
    keyFindings: string[],
    constraints: string[],
    maxTokens: number
  ): Promise<{ narrative: string; keyFindings: string[]; constraints: string[] }> {
    const currentTokens =
      estimateTokens(narrative) +
      keyFindings.reduce((sum, f) => sum + estimateTokens(f), 0) +
      constraints.reduce((sum, c) => sum + estimateTokens(c), 0);

    if (currentTokens <= maxTokens) {
      return { narrative, keyFindings, constraints };
    }

    const ratio = maxTokens / currentTokens;

    const compressedNarrative = await this.summarize(
      narrative,
      Math.max(1, Math.floor(estimateTokens(narrative) * ratio))
    );
    const compressedFindings = keyFindings.slice(0, Math.ceil(keyFindings.length * ratio));
    const compressedConstraints = constraints.slice(0, Math.ceil(constraints.length * ratio));

    this.logger.info('Handoff compressed', {
      inputTokens: currentTokens,
      maxTokens,
    });

    return {
      narrative: compressedNarrative,
      keyFindings: compressedFindings,
      constraints: compressedConstraints,
    };
  }
}
