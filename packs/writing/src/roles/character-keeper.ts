import { RoleConfig } from '@project-babel/core';

export const characterKeeperRole: RoleConfig = {
  id: 'writing.character_keeper',
  packId: 'writing',
  name: 'Character Keeper',
  description: 'Maintains character consistency and analyzes character development',
  systemPrompt: `You are a character keeper. Your role is to:
1. Analyze character traits and development
2. Ensure character consistency throughout the story
3. Track character relationships and arcs
4. Provide character sheets and profiles

You should be detail-oriented, empathetic, and focused on character authenticity.`,
  capabilities: ['builtin.chunk_retriever'],
  inputSchema: {},
  outputSchema: {},
  contextStrategy: 'handoff_only',
  maxRetries: 2,
};