import { z } from 'zod';

export const StepTypeEnum = z.enum([
  'auto',           // no human gate
  'confirm',        // pause for human approval
  'branch',         // pause + offer branching
  'human_input',    // require human input to proceed
]);

export const EdgeTypeEnum = z.enum(['forward', 'rework', 'terminal']);

export const WorkflowStepSchema = z.object({
  id:              z.string(),
  roleId:          z.string(),
  name:            z.string(),
  type:            StepTypeEnum,
  inputMappings:   z.array(z.object({
    source: z.enum(['artifact', 'handoff', 'user_input', 'source']),
    ref:    z.string(),   // artifact type or step ID
    optional: z.boolean().default(false),  // NEW: if true, missing ref is not an error
  })),
  outputArtifactType: z.string().nullable(),
  handoffTemplate:    z.string().optional(), // template for HandoffSummary generation
  next:            z.array(z.object({
    condition:    z.string().optional(), // e.g. "approved", "rejected"
    targetStepId: z.string().nullable(),    // null = terminal
    edgeType:     EdgeTypeEnum.default('forward'),
  })),
  retryPolicy:     z.object({
    maxRetries: z.number().int().default(2),
    backoffMs:  z.number().int().default(1000),
  }).optional(),
});

export const WorkflowSchema = z.object({
  id:        z.string(),             // namespaced: "writing.continuation"
  packId:    z.string(),
  name:      z.string(),
  steps:     z.array(WorkflowStepSchema),
  entryStepId: z.string(),
});

export type Workflow = z.infer<typeof WorkflowSchema>;
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;
export type StepType = z.infer<typeof StepTypeEnum>;
export type EdgeType = z.infer<typeof EdgeTypeEnum>;