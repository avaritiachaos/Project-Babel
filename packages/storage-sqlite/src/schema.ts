// NOTE: migrations/*.sql are the single source of truth for the actual DDL
// (constraints, indexes, FTS5 virtual tables, triggers). This schema exists
// for drizzle's query-builder type inference only — do not `drizzle-kit push`
// from it.
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  primaryPackId: text('primary_pack_id').notNull(),
  enabledPackIds: text('enabled_pack_ids').notNull(), // JSON array: ["writing"]
  config: text('config'), // JSON
  createdAt: text('created_at').notNull().default(sql`datetime('now')`),
  updatedAt: text('updated_at').notNull().default(sql`datetime('now')`),
});

export const sources = sqliteTable('sources', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  uri: text('uri').notNull(),
  format: text('format').notNull(), // plaintext, markdown, epub, pdf, json, custom
  metadata: text('metadata'), // JSON
  createdAt: text('created_at').notNull().default(sql`datetime('now')`),
});

export const sourceChunks = sqliteTable('source_chunks', {
  id: text('id').primaryKey(),
  sourceId: text('source_id').notNull().references(() => sources.id, { onDelete: 'cascade' }),
  seq: integer('seq').notNull(),
  content: text('content').notNull(),
  tokenCount: integer('token_count').notNull(),
  metadata: text('metadata'), // JSON: {chapter, section, page, ...}
});

export const artifacts = sqliteTable('artifacts', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  artifactType: text('artifact_type').notNull(), // namespaced: "writing.draft"
  currentVersion: integer('current_version').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`datetime('now')`),
});

export const artifactVersions = sqliteTable('artifact_versions', {
  id: text('id').primaryKey(),
  artifactId: text('artifact_id').notNull().references(() => artifacts.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  content: text('content').notNull(),
  metadata: text('metadata'), // JSON
  roleId: text('role_id'),
  runId: text('run_id'),
  stepId: text('step_id'),
  branchId: text('branch_id'), // NULL = main branch
  createdAt: text('created_at').notNull().default(sql`datetime('now')`),
});

export const branches = sqliteTable('branches', {
  id: text('id').primaryKey(),
  runId: text('run_id').notNull(),
  parentBranchId: text('parent_branch_id'), // NULL = root branch
  name: text('name').notNull(),
  forkStepId: text('fork_step_id').notNull(),
  createdAt: text('created_at').notNull().default(sql`datetime('now')`),
});

export const runs = sqliteTable('runs', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  workflowId: text('workflow_id').notNull(),
  status: text('status').notNull().default('created'),
    // created, executing, suspended, completed, failed
  cursorStepId: text('cursor_step_id'),
  userRequest: text('user_request').notNull(),
  config: text('config'), // JSON
  createdAt: text('created_at').notNull().default(sql`datetime('now')`),
  updatedAt: text('updated_at').notNull().default(sql`datetime('now')`),
});

export const runSteps = sqliteTable('run_steps', {
  id: text('id').primaryKey(),
  runId: text('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
  stepDefId: text('step_def_id').notNull(), // references Workflow step definition ID
  roleId: text('role_id').notNull(),
  status: text('status').notNull().default('pending'),
    // pending, dispatching, executing, tool_calling, step_done,
    // awaiting_confirm, accepted, rejected, rework, failed, skipped, branched
  seq: integer('seq').notNull(),
  input: text('input'), // JSON
  output: text('output'), // JSON
  contextPackId: text('context_pack_id'),
  attempt: integer('attempt').notNull().default(1),
  startedAt: text('started_at'),
  completedAt: text('completed_at'),
});

export const handoffs = sqliteTable('handoffs', {
  id: text('id').primaryKey(),
  runId: text('run_id').notNull().references(() => runs.id),
  fromStepId: text('from_step_id').notNull().references(() => runSteps.id),
  toStepId: text('to_step_id').notNull().references(() => runSteps.id),
  narrative: text('narrative').notNull(),
  keyFindings: text('key_findings'), // JSON array
  constraints: text('constraints'), // JSON array
  artifactRefs: text('artifact_refs'), // JSON array of artifact IDs
  tokenCount: integer('token_count').notNull(),
  createdAt: text('created_at').notNull().default(sql`datetime('now')`),
});

export const contextSnapshots = sqliteTable('context_snapshots', {
  id: text('id').primaryKey(),
  runId: text('run_id').notNull(),
  stepId: text('step_id').notNull(),
  strategy: text('strategy').notNull(), // shared, handoff_only, isolated
  assembledJson: text('assembled_json').notNull(), // full assembled context (JSON)
  totalTokens: integer('total_tokens').notNull(),
  budgetMax: integer('budget_max').notNull(),
  expiresAt: text('expires_at'), // for cleanup policy
  createdAt: text('created_at').notNull().default(sql`datetime('now')`),
});

export const runLogs = sqliteTable('run_logs', {
  id: text('id').primaryKey(),
  runId: text('run_id').notNull().references(() => runs.id),
  stepId: text('step_id'),
  roleId: text('role_id'),
  level: text('level').notNull().default('info'), // debug, info, warn, error
  action: text('action').notNull(),
    // dispatch, llm_call, llm_response, tool_call, tool_result,
    // confirm_request, user_approve, user_reject, rewind, branch, error
  input: text('input'), // JSON (may be large for LLM calls)
  output: text('output'), // JSON
  tokenUsage: text('token_usage'), // JSON: {prompt: N, completion: N}
  durationMs: integer('duration_ms'),
  timestamp: text('timestamp').notNull().default(sql`datetime('now')`),
});

export const packRegistry = sqliteTable('pack_registry', {
  packId: text('pack_id').primaryKey(),
  name: text('name').notNull(),
  version: text('version').notNull(),
  manifestJson: text('manifest_json').notNull(), // full PackManifest as JSON
  enabled: integer('enabled').notNull().default(1),
  registeredAt: text('registered_at').notNull().default(sql`datetime('now')`),
});