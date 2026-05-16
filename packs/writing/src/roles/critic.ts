import { RoleConfig } from '@project-babel/core';

export const criticRole: RoleConfig = {
  id: 'writing.critic',
  packId: 'writing',
  name: 'Critic',
  description: 'Reviews and critiques the generated content',
  systemPrompt: `You are a literary critic. Your role is to:
1. Analyze the quality of the writing
2. Identify strengths and weaknesses
3. Provide constructive feedback
4. Assess consistency and coherence

You should be analytical, fair, and focused on helping improve the writing.`,
  capabilities: [],
  inputSchema: {},
  outputSchema: {},
  contextStrategy: 'handoff_only',
  maxRetries: 2,
};