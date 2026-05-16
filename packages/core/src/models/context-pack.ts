import { z } from 'zod';

export const ContextLayerTypeEnum = z.enum([
  'core_frame',
  'system',
  'project',
  'handoff',
  'artifact',
  'source',
  'user',
]);

export const ContextLayerSchema = z.object({
  type:      ContextLayerTypeEnum,
  priority:  z.number().int(),  // 0 = must-include
  content:   z.string(),
  tokenCount: z.number().int(),
  mutable:   z.boolean().default(true),  // false = Core Frame, never trimmed
  ref:       z.string().optional(), // source artifact/handoff ID
});

export const ContextPackSchema = z.object({
  id:        z.string().uuid(),
  runId:     z.string().uuid(),
  stepId:    z.string().uuid(),
  roleId:    z.string(),
  strategy:  z.enum(['shared', 'handoff_only', 'isolated']),
  layers:    z.array(ContextLayerSchema),
  totalTokens: z.number().int(),
  budgetMax:   z.number().int(),
  assembledAt: z.coerce.date(),
});

export type ContextPack = z.infer<typeof ContextPackSchema>;
export type ContextLayer = z.infer<typeof ContextLayerSchema>;
