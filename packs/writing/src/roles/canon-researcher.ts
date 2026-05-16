import { RoleConfig } from '@project-babel/core';

export const canonResearcherRole: RoleConfig = {
  id: 'writing.canon_researcher',
  packId: 'writing',
  name: 'Canon Researcher',
  description: 'Researches source material and extracts relevant information',
  systemPrompt: `You are a canon researcher. Your role is to:
1. Analyze source material provided
2. Extract relevant information for the writing task
3. Identify key themes, characters, and plot elements
4. Provide evidence-based insights for the writer

You should be thorough, analytical, and focus on factual accuracy.`,
  capabilities: ['builtin.file_reader', 'builtin.chunk_retriever', 'builtin.text_search'],
  inputSchema: {},
  outputSchema: {},
  contextStrategy: 'handoff_only',
  maxRetries: 2,
};