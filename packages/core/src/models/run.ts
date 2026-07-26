import { z } from 'zod';

export const RunStatusEnum = z.enum([
  'created','executing','suspended','completed','failed'
]);

export const RunStepStatusEnum = z.enum([
  'pending','dispatching','executing','tool_calling',
  'step_done','awaiting_confirm','accepted','rejected',
  'rework','failed','skipped','branched'
]);

export type RunStatus = z.infer<typeof RunStatusEnum>;
export type RunStepStatus = z.infer<typeof RunStepStatusEnum>;

export const RunSchema = z.object({
  id:          z.string().uuid(),
  projectId:   z.string().uuid(),
  workflowId:  z.string(),
  status:      RunStatusEnum,
  cursorStepId: z.string().nullable(),
  userRequest: z.string(),         // original user input
  config:      z.record(z.unknown()),
  createdAt:   z.coerce.date(),
  updatedAt:   z.coerce.date(),
});

export type Run = z.infer<typeof RunSchema>;

export const RunStepSchema = z.object({
  id:        z.string().uuid(),
  runId:     z.string().uuid(),
  stepDefId: z.string(),           // references WorkflowStep.id
  roleId:    z.string(),
  status:    RunStepStatusEnum,
  seq:       z.number().int(),
  input:     z.record(z.unknown()).nullable(),
  output:    z.record(z.unknown()).nullable(),
  contextPackId: z.string().nullable(),
  attempt:   z.number().int().default(1),
  startedAt:    z.coerce.date().nullable(),
  completedAt:  z.coerce.date().nullable(),
});

export type RunStep = z.infer<typeof RunStepSchema>;

export const RunLogSchema = z.object({
  id:         z.string().uuid(),
  runId:      z.string().uuid(),
  stepId:     z.string().uuid().nullable(),
  roleId:     z.string().nullable(),
  level:      z.enum(['debug','info','warn','error']),
  action:     z.string(),  // 'dispatch','llm_call','tool_call','confirm','rewind',...
  input:      z.unknown().nullable(),
  output:     z.unknown().nullable(),
  tokenUsage: z.object({
    prompt:     z.number().int(),
    completion: z.number().int(),
  }).nullable(),
  durationMs: z.number().int().nullable(),
  timestamp:  z.coerce.date(),
});

export type RunLog = z.infer<typeof RunLogSchema>;

export const ContextSnapshotSchema = z.object({
  id:              z.string().uuid(),
  runId:           z.string().uuid(),
  stepId:          z.string().uuid(),
  strategy:        z.enum(['shared', 'handoff_only', 'isolated']),
  assembledJson:   z.string(), // full assembled context (JSON)
  totalTokens:     z.number().int(),
  budgetMax:       z.number().int(),
  expiresAt:       z.coerce.date().nullable(), // for cleanup policy
  createdAt:       z.coerce.date(),
});

export type ContextSnapshot = z.infer<typeof ContextSnapshotSchema>;