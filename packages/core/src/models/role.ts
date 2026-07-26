import { z } from 'zod';

export const ContextStrategyEnum = z.enum([
  'shared',        // sees all prior step outputs
  'handoff_only',  // sees only HandoffSummary from predecessors
  'isolated',      // sees only explicitly mapped inputs
]);

export const RoleConfigSchema = z.object({
  id:              z.string(),         // namespaced: "writing.critic"
  packId:          z.string(),
  name:            z.string(),
  description:     z.string(),
  systemPrompt:    z.string(),         // template with {{variable}} slots
  capabilities:    z.array(z.string()), // tool IDs this role may invoke
  inputSchema:     z.any(),            // Zod schema (validated at registration)
  outputSchema:    z.any(),            // Zod schema
  contextStrategy: ContextStrategyEnum.default('handoff_only'),
  maxRetries:      z.number().int().default(2),
  tokenBudget:     z.number().int().optional(), // override default
});

export type RoleConfig = z.infer<typeof RoleConfigSchema>;
export type ContextStrategy = z.infer<typeof ContextStrategyEnum>;
