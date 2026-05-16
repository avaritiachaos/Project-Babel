import { ITool } from '../interfaces/tool';

export interface EpubParserParams {
  filePath: string;
}

export interface EpubParserResult {
  title: string;
  author: string;
  chapters: Array<{
    title: string;
    content: string;
  }>;
  metadata: Record<string, unknown>;
}

export class EpubParserTool implements ITool {
  id = 'builtin.epub_parser';
  name = 'EPUB Parser';
  description = 'Parses EPUB files into structured content';

  async execute(params: EpubParserParams): Promise<EpubParserResult> {
    // TODO: Implement EPUB parsing
    throw new Error('Not implemented');
  }
}