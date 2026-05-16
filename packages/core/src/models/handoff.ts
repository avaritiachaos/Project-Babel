import { z } from 'zod';

export const HandoffSchema = z.object({
  id:           z.string().uuid(),
  runId:        z.string().uuid(),
  fromStepId:   z.string().uuid(),
  fromRoleId:   z.string(),
  toStepId:     z.string().uuid(),
  toRoleId:     z.string(),
  narrative:    z.string(),            // compressed summary
  keyFindings:  z.array(z.string()),
  constraints:  z.array(z.string()),
  artifactRefs: z.array(z.string().uuid()),
  tokenCount:   z.number().int(),
  createdAt:    z.coerce.date(),
});

export type Handoff = z.infer<typeof HandoffSchema>;