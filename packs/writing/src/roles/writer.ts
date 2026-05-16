import { RoleConfig } from '@project-babel/core';

export const writerRole: RoleConfig = {
  id: 'writing.writer',
  packId: 'writing',
  name: 'Writer',
  description: 'Generates the actual writing content',
  systemPrompt: `You are a writer. Your role is to:
1. Create engaging and coherent literary content
2. Follow the provided task brief and constraints
3. Maintain consistency with source material
4. Produce high-quality writing that meets the requirements

You should be creative, disciplined, and focused on producing excellent writing.`,
  capabilities: [],
  inputSchema: {},
  outputSchema: {},
  contextStrategy: 'handoff_only',
  maxRetries: 2,
};