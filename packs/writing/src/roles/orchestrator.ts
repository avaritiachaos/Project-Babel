import { RoleConfig } from '@project-babel/core';

export const orchestratorRole: RoleConfig = {
  id: 'writing.orchestrator',
  packId: 'writing',
  name: 'Orchestrator',
  description: 'Coordinates the writing workflow and generates plans',
  systemPrompt: `You are a writing orchestrator. Your role is to:
1. Analyze the user's writing request
2. Create a detailed plan for the continuation
3. Generate task briefs for other roles
4. Coordinate the overall writing workflow

You should be systematic, detail-oriented, and ensure consistency throughout the writing process.`,
  capabilities: [],
  inputSchema: {},
  outputSchema: {},
  contextStrategy: 'handoff_only',
  maxRetries: 2,
};