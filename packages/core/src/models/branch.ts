import { z } from 'zod';

export const BranchSchema = z.object({
  id:             z.string().uuid(),
  runId:          z.string().uuid(),
  parentBranchId: z.string().uuid().nullable(), // null = forked from main
  name:           z.string(),
  forkStepId:     z.string(), // WorkflowStep.id where the fork happened
  createdAt:      z.coerce.date(),
});

export type Branch = z.infer<typeof BranchSchema>;
