# Project Babel — Architecture Whitepaper (Part II)
## Role-Oriented Agent Workspace Kernel
> Continued from Part I

---

## §6 Orchestration State Machine

### 6.1 Two-Level FSM Design

Orchestration uses a **two-level finite state machine**: a Run-level (macro) FSM that tracks overall workflow progress, and a Step-level (micro) FSM that tracks each individual step's execution.

### 6.2 Run-Level FSM

```
                          ┌─────────────────────────────────────┐
                          │          ANY STATE                  │
                          │  ──[user_suspend]──▶ SUSPENDED      │
                          │  ──[fatal_error]──▶ FAILED          │
                          └─────────────────────────────────────┘

                ┌─────────┐
                │ CREATED │
                └────┬────┘
                     │ [start]
                     ▼
                ┌──────────┐
                │EXECUTING │◄──────────────────────────────────┐
                │          │──[step_cursor advances]───────────│─ (loop)
                └────┬─────┘                                   │
                     │ [all steps completed]                   │
                     ▼                                         │
               ┌───────────┐                                   │
               │ COMPLETED │       ┌───────────┐               │
               └───────────┘       │ SUSPENDED │──[resume]─────┘
                                   └───────────┘
                                   ┌───────────┐
                                   │  FAILED   │──[retry]──────┘
                                   └───────────┘
```

**Transitions:**

| From | Event | To | Side Effects |
|------|-------|----|-------------|
| CREATED | `start` | EXECUTING | Initialize step cursor to `entryStepId` |
| EXECUTING | `step_completed` | EXECUTING | Advance cursor to next step |
| EXECUTING | `all_done` | COMPLETED | — |
| EXECUTING | `user_suspend` | SUSPENDED | Pause current step, persist state |
| EXECUTING | `fatal_error` | FAILED | Log error |
| SUSPENDED | `resume` | EXECUTING | Restore step cursor, re-dispatch |
| FAILED | `retry` | EXECUTING | Reset failed step to PENDING, re-dispatch |
| EXECUTING | `rewind(targetSeq)` | EXECUTING | Reset steps ≥ targetSeq to PENDING, move cursor |

### 6.3 Step-Level FSM

```
  ┌─────────┐
  │ PENDING │
  └────┬────┘
       │ [dispatch]
       ▼
  ┌──────────────┐
  │ DISPATCHING  │  (assemble ContextPack)
  └──────┬───────┘
         │ [context_ready]
         ▼
  ┌──────────────┐         ┌──────────────┐
  │  EXECUTING   │────────▶│ TOOL_CALLING │
  │  (LLM call)  │◀────────│ (parallel OK)│
  └──────┬───────┘         └──────────────┘
         │ [output_ready]
         ▼
  ┌──────────────┐
  │  STEP_DONE   │
  └──────┬───────┘
         │
    ┌────┴─────────────────────────┐
    │ step.type == 'auto'?         │
    │  YES ──▶ ACCEPTED            │
    │  NO  ──▶ AWAITING_CONFIRM    │
    └──────────────────────────────┘
         │                    │
         ▼                    ▼
  ┌───────────┐       ┌──────────────────┐
  │ ACCEPTED  │       │AWAITING_CONFIRM  │
  └───────────┘       └────┬───────┬─────┘
                           │       │
               [approve]   │       │  [reject]
                           ▼       ▼
                     ┌─────────┐ ┌──────────┐
                     │ACCEPTED │ │ REJECTED │
                     └─────────┘ └────┬─────┘
                                      │ [with feedback]
                                      ▼
                                 ┌─────────┐
                                 │ REWORK  │──▶ DISPATCHING
                                 └─────────┘    (re-enter with feedback)

  Exception paths:
    EXECUTING ──[error]──▶ FAILED ──[retry]──▶ DISPATCHING
    EXECUTING ──[error after max retries]──▶ FAILED (terminal)
    AWAITING_CONFIRM ──[branch_save]──▶ BRANCHED ──▶ REWORK
```

### 6.4 Rewind Mechanism

```
function rewind(run: Run, targetStepSeq: number, feedback?: string): void {
  // 1. VALIDATE
  const targetStep = getStepBySeq(run.id, targetStepSeq);
  assertStepRewindable(targetStep); // must be completed/failed/accepted

  // 2. SNAPSHOT current branch point
  const branchPoint = createBranchSnapshot(run);
  auditLog(run, 'rewind_initiated', { from: run.cursorStepId, to: targetStep.id, branchPoint });

  // 3. RESET all steps with seq >= targetStepSeq
  const stepsToReset = getAllSteps(run.id).filter(s => s.seq >= targetStepSeq);
  for (const step of stepsToReset) {
    // Preserve old output in artifact_versions (never delete)
    updateStepStatus(step.id, 'pending');
    clearStepOutput(step.id); // nullify output, keep artifact versions
  }

  // 4. INJECT user feedback (if provided) into the target step's input
  if (feedback) {
    appendUserFeedback(targetStep.id, feedback);
  }

  // 5. MOVE cursor
  run.cursorStepId = targetStep.id;
  run.status = 'executing';
  updateRun(run);

  // 6. RE-DISPATCH
  dispatch(targetStep);
}
```

**Invariant**: No `ArtifactVersion` row is ever deleted. Rewind creates new versions, old ones remain queryable.

### 6.5 Branching

```
function branchSave(run: Run, stepId: string): Branch {
  // 1. Create branch record
  const branch = {
    id: uuid(),
    runId: run.id,
    parentBranchId: getCurrentBranchId(run),
    name: `branch-${Date.now()}`,
    forkStepId: stepId,
  };
  insertBranch(branch);

  // 2. Tag current artifact versions with this branch
  const currentArtifacts = getArtifactsForRun(run.id);
  for (const artifact of currentArtifacts) {
    tagVersionWithBranch(artifact.id, artifact.currentVersion, branch.id);
  }

  // 3. Rewind to the forked step for a new attempt
  rewind(run, getStep(stepId).seq);

  return branch;
}
```

### 6.6 Concurrent Tool Calls

Within a single step's EXECUTING state, the role may request multiple tool calls simultaneously.

```
EXECUTING ──[tool_request(T1, T2, T3)]──▶ TOOL_CALLING
  │
  ├── T1 executing... ──▶ T1 result
  ├── T2 executing... ──▶ T2 result
  └── T3 executing... ──▶ T3 result
  │
  All results collected ──▶ EXECUTING (resume LLM with tool results)
```

Implementation:
- `dispatcher.ts` receives tool call requests from LLM streaming response
- Fires all tool calls via `Promise.allSettled()`
- Collects results (including partial failures)
- Feeds results back to LLM as tool response messages
- Each tool call is individually logged in RunLog
- Tool sandbox enforces capability whitelist before execution

### 6.7 Full State Transition Table

| Step State | Event | Next State | Action |
|-----------|-------|-----------|--------|
| PENDING | dispatch | DISPATCHING | Assemble ContextPack |
| DISPATCHING | context_ready | EXECUTING | Send LLM request |
| EXECUTING | tool_request | TOOL_CALLING | Fire tool calls |
| TOOL_CALLING | tool_results | EXECUTING | Resume LLM |
| EXECUTING | output_ready | STEP_DONE | Validate output schema |
| STEP_DONE | auto_approve | ACCEPTED | Generate Handoff, advance cursor |
| STEP_DONE | needs_confirm | AWAITING_CONFIRM | Notify UI |
| AWAITING_CONFIRM | approve | ACCEPTED | Generate Handoff, advance cursor |
| AWAITING_CONFIRM | reject(feedback) | REWORK | — |
| AWAITING_CONFIRM | branch_save | BRANCHED | Create branch |
| REWORK | re_dispatch | DISPATCHING | Inject feedback, re-assemble context |
| BRANCHED | re_dispatch | DISPATCHING | New branch, re-assemble context |
| EXECUTING | error | FAILED | Log error |
| FAILED | retry | DISPATCHING | Increment retry counter |
| FAILED | max_retries | FAILED (terminal) | Suspend run |

---

## §7 Storage & Persistence

### 7.1 SQLite Schema (Core Tables)

```sql
-- ========== CORE ENTITIES ==========

CREATE TABLE projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  pack_id     TEXT NOT NULL,
  config      TEXT, -- JSON
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sources (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  uri         TEXT NOT NULL,
  format      TEXT NOT NULL, -- plaintext, markdown, epub, pdf, json, custom
  metadata    TEXT, -- JSON
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_sources_project ON sources(project_id);

CREATE TABLE source_chunks (
  id          TEXT PRIMARY KEY,
  source_id   TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  seq         INTEGER NOT NULL,
  content     TEXT NOT NULL,
  token_count INTEGER NOT NULL,
  metadata    TEXT, -- JSON: {chapter, section, page, ...}
  UNIQUE(source_id, seq)
);
CREATE INDEX idx_chunks_source ON source_chunks(source_id);

-- ========== ARTIFACTS (VERSIONED) ==========

CREATE TABLE artifacts (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  artifact_type   TEXT NOT NULL, -- namespaced: "writing.draft"
  current_version INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_artifacts_project ON artifacts(project_id);
CREATE INDEX idx_artifacts_type ON artifacts(artifact_type);

CREATE TABLE artifact_versions (
  id          TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  version     INTEGER NOT NULL,
  content     TEXT NOT NULL,
  metadata    TEXT, -- JSON
  role_id     TEXT,
  run_id      TEXT,
  step_id     TEXT,
  branch_id   TEXT, -- NULL = main branch
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(artifact_id, version)
);
CREATE INDEX idx_av_artifact ON artifact_versions(artifact_id);
CREATE INDEX idx_av_branch ON artifact_versions(branch_id);

CREATE TABLE branches (
  id               TEXT PRIMARY KEY,
  run_id           TEXT NOT NULL REFERENCES runs(id),
  parent_branch_id TEXT, -- NULL = root branch
  name             TEXT NOT NULL,
  fork_step_id     TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== RUNS & EXECUTION ==========

CREATE TABLE runs (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  workflow_id     TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'created',
    -- created, executing, suspended, completed, failed
  cursor_step_id  TEXT,
  user_request    TEXT NOT NULL,
  config          TEXT, -- JSON
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_runs_project ON runs(project_id);
CREATE INDEX idx_runs_status ON runs(status);

CREATE TABLE run_steps (
  id              TEXT PRIMARY KEY,
  run_id          TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  step_def_id     TEXT NOT NULL, -- references Workflow step definition ID
  role_id         TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending',
    -- pending, dispatching, executing, tool_calling, step_done,
    -- awaiting_confirm, accepted, rejected, rework, failed, skipped, branched
  seq             INTEGER NOT NULL,
  input           TEXT, -- JSON
  output          TEXT, -- JSON
  context_pack_id TEXT,
  attempt         INTEGER NOT NULL DEFAULT 1,
  started_at      TEXT,
  completed_at    TEXT
);
CREATE INDEX idx_steps_run ON run_steps(run_id);
CREATE INDEX idx_steps_status ON run_steps(status);

CREATE TABLE handoffs (
  id            TEXT PRIMARY KEY,
  run_id        TEXT NOT NULL REFERENCES runs(id),
  from_step_id  TEXT NOT NULL REFERENCES run_steps(id),
  to_step_id    TEXT NOT NULL REFERENCES run_steps(id),
  narrative     TEXT NOT NULL,
  key_findings  TEXT, -- JSON array
  constraints   TEXT, -- JSON array
  artifact_refs TEXT, -- JSON array of artifact IDs
  token_count   INTEGER NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_handoffs_run ON handoffs(run_id);

-- ========== CONTEXT SNAPSHOTS ==========

CREATE TABLE context_snapshots (
  id              TEXT PRIMARY KEY,
  run_id          TEXT NOT NULL,
  step_id         TEXT NOT NULL,
  strategy        TEXT NOT NULL, -- shared, handoff_only, isolated
  assembled_json  TEXT NOT NULL, -- full assembled context (JSON)
  total_tokens    INTEGER NOT NULL,
  budget_max      INTEGER NOT NULL,
  expires_at      TEXT, -- for cleanup policy
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_ctx_run ON context_snapshots(run_id);
CREATE INDEX idx_ctx_expires ON context_snapshots(expires_at);

-- ========== AUDIT LOG ==========

CREATE TABLE run_logs (
  id          TEXT PRIMARY KEY,
  run_id      TEXT NOT NULL REFERENCES runs(id),
  step_id     TEXT,
  role_id     TEXT,
  level       TEXT NOT NULL DEFAULT 'info', -- debug, info, warn, error
  action      TEXT NOT NULL,
    -- dispatch, llm_call, llm_response, tool_call, tool_result,
    -- confirm_request, user_approve, user_reject, rewind, branch, error
  input       TEXT, -- JSON (may be large for LLM calls)
  output      TEXT, -- JSON
  token_usage TEXT, -- JSON: {prompt: N, completion: N}
  duration_ms INTEGER,
  timestamp   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_logs_run ON run_logs(run_id);
CREATE INDEX idx_logs_step ON run_logs(step_id);
CREATE INDEX idx_logs_action ON run_logs(action);
CREATE INDEX idx_logs_timestamp ON run_logs(timestamp);

-- ========== PACK REGISTRY ==========

CREATE TABLE pack_registry (
  pack_id       TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  version       TEXT NOT NULL,
  manifest_json TEXT NOT NULL, -- full PackManifest as JSON
  enabled       INTEGER NOT NULL DEFAULT 1,
  registered_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### 7.2 Artifact Version Rollback

```
Artifact "A1" version history:
  v1 (Writer, Run-R1, Step-S8)   ← original draft
  v2 (Writer, Run-R1, Step-S8')  ← after Critic rework
  v3 (Writer, Run-R1, Step-S8'') ← after 2nd rework

Current: artifacts.current_version = 3

Rollback to v1:
  UPDATE artifacts SET current_version = 1 WHERE id = 'A1';

All versions remain in artifact_versions. UI can display diff between any two versions.
```

### 7.3 Context Snapshot Cleanup Policy

```sql
-- Runs at daily CRON / app startup
-- Keep snapshots for active runs forever
-- Delete snapshots for completed/failed runs older than 7 days
DELETE FROM context_snapshots
WHERE expires_at IS NOT NULL
  AND expires_at < datetime('now');

-- Set expiry when run completes
UPDATE context_snapshots
SET expires_at = datetime('now', '+7 days')
WHERE run_id IN (SELECT id FROM runs WHERE status IN ('completed', 'failed'));
```

**RunLog entries are NEVER cleaned up** — they are the permanent audit trail. Only context_snapshots (which can be very large) are subject to cleanup.

---

## §8 Writing Pack Reference Implementation

### 8.1 Pack Manifest

```typescript
// packs/writing/src/manifest.ts
import type { PackManifest } from '@babel/core';

export const writingPackManifest: PackManifest = {
  packId: 'writing',
  name: 'Writing Pack',
  version: '1.0.0',
  description: 'Literary creation: continuation, rewriting, character management',
  roles: [ /* see §8.2 */ ],
  artifactTypes: [
    { id: 'writing.plan',            name: 'Plan',             contentSchema: PlanSchema },
    { id: 'writing.canon_evidence',  name: 'Canon Evidence',   contentSchema: EvidenceSchema },
    { id: 'writing.character_sheet', name: 'Character Sheet',  contentSchema: CharSheetSchema },
    { id: 'writing.task_brief',      name: 'Task Brief',       contentSchema: BriefSchema },
    { id: 'writing.draft',           name: 'Draft',            contentSchema: DraftSchema },
    { id: 'writing.critique',        name: 'Critique Report',  contentSchema: CritiqueSchema },
  ],
  workflows: [ /* see §8.3 */ ],
  toolBindings: [
    { toolId: 'builtin.file_reader' },
    { toolId: 'builtin.chunk_retriever' },
    { toolId: 'builtin.text_search' },
  ],
};
```

### 8.2 Role Definitions

| Role ID | Name | Input | Output | Context Strategy | Tools |
|---------|------|-------|--------|-----------------|-------|
| `writing.orchestrator` | Orchestrator | User request, Project brief | `writing.plan`, `writing.task_brief` | handoff_only | none |
| `writing.canon_researcher` | Canon Researcher | Plan, Source chunks | `writing.canon_evidence` | handoff_only | file_reader, chunk_retriever, text_search |
| `writing.character_keeper` | Character Keeper | Canon evidence, existing character sheets | `writing.character_sheet` | handoff_only | chunk_retriever |
| `writing.writer` | Writer | Task brief, canon evidence, character sheets | `writing.draft` | handoff_only | none |
| `writing.critic` | Critic | Draft, canon evidence, character sheets, task brief | `writing.critique` | handoff_only | none |

### 8.3 Continuation Workflow Definition

```typescript
const continuationWorkflow: Workflow = {
  id: 'writing.continuation',
  packId: 'writing',
  name: 'Continuation Workflow',
  entryStepId: 'plan',
  steps: [
    {
      id: 'plan',
      roleId: 'writing.orchestrator',
      name: 'Generate Plan',
      type: 'confirm',          // ← human gate
      inputMappings: [{ source: 'user_input', ref: 'request' }],
      outputArtifactType: 'writing.plan',
      next: [
        { condition: 'approved', targetStepId: 'research' },
        { condition: 'rejected', targetStepId: 'plan' },    // self-loop rework
      ],
    },
    {
      id: 'research',
      roleId: 'writing.canon_researcher',
      name: 'Canon Research',
      type: 'auto',
      inputMappings: [
        { source: 'artifact', ref: 'writing.plan' },
        { source: 'source', ref: '*' },  // all project sources
      ],
      outputArtifactType: 'writing.canon_evidence',
      next: [{ targetStepId: 'character' }],
    },
    {
      id: 'character',
      roleId: 'writing.character_keeper',
      name: 'Character Analysis',
      type: 'auto',
      inputMappings: [
        { source: 'artifact', ref: 'writing.canon_evidence' },
        { source: 'artifact', ref: 'writing.character_sheet' },
      ],
      outputArtifactType: 'writing.character_sheet',
      next: [{ targetStepId: 'brief' }],
    },
    {
      id: 'brief',
      roleId: 'writing.orchestrator',
      name: 'Generate Task Brief',
      type: 'confirm',          // ← human gate
      inputMappings: [
        { source: 'artifact', ref: 'writing.plan' },
        { source: 'artifact', ref: 'writing.canon_evidence' },
        { source: 'artifact', ref: 'writing.character_sheet' },
      ],
      outputArtifactType: 'writing.task_brief',
      next: [
        { condition: 'approved', targetStepId: 'write' },
        { condition: 'rejected', targetStepId: 'brief' },
      ],
    },
    {
      id: 'write',
      roleId: 'writing.writer',
      name: 'Generate Draft',
      type: 'auto',
      inputMappings: [
        { source: 'artifact', ref: 'writing.task_brief' },
        { source: 'artifact', ref: 'writing.canon_evidence' },
        { source: 'artifact', ref: 'writing.character_sheet' },
      ],
      outputArtifactType: 'writing.draft',
      next: [{ targetStepId: 'critique' }],
    },
    {
      id: 'critique',
      roleId: 'writing.critic',
      name: 'Critique Review',
      type: 'branch',           // ← human gate with branch option
      inputMappings: [
        { source: 'artifact', ref: 'writing.draft' },
        { source: 'artifact', ref: 'writing.canon_evidence' },
        { source: 'artifact', ref: 'writing.character_sheet' },
        { source: 'artifact', ref: 'writing.task_brief' },
      ],
      outputArtifactType: 'writing.critique',
      next: [
        { condition: 'approved', targetStepId: null },       // workflow end
        { condition: 'rejected', targetStepId: 'write' },    // rework draft
        { condition: 'rewind_plan', targetStepId: 'plan' },  // full redo
      ],
    },
  ],
};
```

### 8.4 Workflow Flowchart (Text)

```
 ┌─────────────────────────────────────────────────────────────────────┐
 │                    WRITING CONTINUATION WORKFLOW                     │
 │                   (mapped to Core Orchestration FSM)                 │
 └─────────────────────────────────────────────────────────────────────┘

 ①  USER INPUT
     │
     │  User provides continuation request
     │
     ▼
 ②  ┌──────────────────────────────┐
    │ STEP: plan                    │  Role: writing.orchestrator
    │ Type: confirm                 │  Output: writing.plan
    │ State: PENDING → DISPATCHING  │
    │        → EXECUTING            │
    │        → STEP_DONE            │
    │        → AWAITING_CONFIRM ◄───┼──── Run pauses here
    └──────────┬───────────────────-┘
               │
 ③  USER DECISION
     │                         │
     │ [approve]               │ [reject + feedback]
     │                         │
     │  State: ACCEPTED        │  State: REJECTED → REWORK
     ▼                         └──▶ Back to ② (re-dispatch with feedback)
 ④  ┌──────────────────────────────┐
    │ STEP: research                │  Role: writing.canon_researcher
    │ Type: auto                    │  Output: writing.canon_evidence
    │ State: PENDING → DISPATCHING  │
    │   → EXECUTING ←→ TOOL_CALLING │  ← file_reader, text_search
    │        → STEP_DONE → ACCEPTED │
    └──────────┬────────────────────┘
               │
               ▼
 ⑤  ┌──────────────────────────────┐
    │ STEP: character               │  Role: writing.character_keeper
    │ Type: auto                    │  Output: writing.character_sheet
    │ State: PENDING → ... →ACCEPTED│
    └──────────┬────────────────────┘
               │
               ▼
 ⑥  ┌──────────────────────────────┐
    │ STEP: brief                   │  Role: writing.orchestrator
    │ Type: confirm                 │  Output: writing.task_brief
    │ State: ... → AWAITING_CONFIRM │  ◄──── Run pauses here
    └──────────┬────────────────────┘
               │
 ⑦  USER DECISION
     │                         │
     │ [approve]               │ [reject + feedback]
     │                         │
     ▼                         └──▶ Back to ⑥ (or rewind to ②)
 ⑧  ┌──────────────────────────────┐
    │ STEP: write                   │  Role: writing.writer
    │ Type: auto                    │  Output: writing.draft
    │ State: PENDING → ... →ACCEPTED│
    └──────────┬────────────────────┘
               │
               ▼
 ⑨  ┌──────────────────────────────┐
    │ STEP: critique                │  Role: writing.critic
    │ Type: branch                  │  Output: writing.critique
    │ State: ... → AWAITING_CONFIRM │  ◄──── Run pauses here
    └──────────┬────────────────────┘
               │
 ⑩  USER DECISION (three-way)
     │              │                │
     │ [accept]     │ [rework]       │ [branch_save]
     │              │                │
     │              │                │  ┌────────────────────┐
     │              │                └─▶│ branchSave()       │
     │              │                   │ Tag artifacts      │
     │              │                   │ Create branch      │
     │              │                   └────────┬───────────┘
     │              │                            │
     │              │◄───────────────────────────┘
     │              │
     │              │ State: REJECTED → REWORK
     │              └──▶ Rewind to ⑧ (re-draft) or ② (re-plan)
     │
     │ State: ACCEPTED
     ▼
    ┌───────────┐
    │ COMPLETED │  Run.status = 'completed'
    │           │  Final draft saved as artifact version
    └───────────┘

 At ANY point during execution:
   ┌───────────────────────────────┐
   │ USER can SUSPEND the run      │
   │ Run.status → 'suspended'      │
   │ Current step state preserved  │
   │ Resume → re-enter at exact    │
   │   same step + state           │
   └───────────────────────────────┘
```

This proves the generic Core state machine supports:
- ✅ Human confirmation gates (steps ③ ⑦ ⑩)
- ✅ Rework loops (reject → re-dispatch with feedback)
- ✅ Multi-step rewind (from ⑩ back to ② or ⑧)
- ✅ Branch save (parallel version chains)
- ✅ Suspend/resume at any point
- ✅ Concurrent tool calls within a step (④)
- ✅ No domain-specific logic in the state machine

---

## §9 MVP Milestones

### Milestone 1 — Foundation (Week 1–2)

| Deliverable | Detail |
|------------|--------|
| Core models | All Zod schemas, types |
| SQLite schema | All tables + migrations |
| Pack registry | Manifest validation, registration API |
| Run FSM + Step FSM | State machine with in-memory transitions |
| Mock LLM adapter | Returns canned responses for testing |
| **Minimal Web UI** | Project list, create project, view run status. React + Vite + TailwindCSS. |
| RunLog writer | Persists all transitions to DB |

**Exit criteria**: Can create a project, register a mock pack, start a run, and step through the FSM manually via UI buttons. All transitions logged.

### Milestone 2 — Context Engine & Tools (Week 3–4)

| Deliverable | Detail |
|------------|--------|
| Context assembler | All 3 strategies implemented |
| Budget fitter | Token counting + priority-based truncation |
| Handoff generator | Extract + compress HandoffSummary |
| File parser tools | plaintext, markdown, epub → SourceChunk |
| LLM adapter | OpenAI (GPT-4) + Anthropic (Claude) |
| Rewind + branch | Full rollback and branching logic |
| UI: Run detail view | Step-by-step progress, context inspector, confirm/reject buttons |

**Exit criteria**: End-to-end run with real LLM calls. Handoff transfers verified. Context budget respected. Rewind works.

### Milestone 3 — Writing Pack & Full Flow (Week 5–6)

| Deliverable | Detail |
|------------|--------|
| Writing Pack manifest | 5 roles, 6 artifact types, continuation workflow |
| Role prompts | Tuned system prompts for each role |
| Source management UI | Upload/import files, view chunks |
| Artifact viewer | Version history, diff view, branch switcher |
| Confirmation UX | Inline approve/reject/edit with feedback textarea |
| Full continuation flow | All 10 steps from §8.4 working end-to-end |

**Exit criteria**: Complete continuation workflow from user input to accepted draft. All human gates functional. Rework and branch tested.

### Milestone 4 — Hardening & Polish (Week 7–8)

| Deliverable | Detail |
|------------|--------|
| Error recovery | Auto-retry, graceful degradation, user notification |
| Context cleanup | Scheduled snapshot pruning |
| Verification tests | All 12 test cases from §10 passing |
| Performance | Streaming responses, lazy chunk loading |
| Documentation | User guide, pack authoring guide |
| MCP bridge | Optional MCP tool integration |

**Exit criteria**: All verification tests pass. System handles edge cases gracefully. Ready for daily use.

---

## §10 Verification Test Cases

### Test 1 — Context Isolation

**Setup**: Run continuation workflow. Writer (step ⑧) produces draft. Critic (step ⑨) produces critique.
**Action**: Inspect ContextPack for Writer step ⑧ in a subsequent rework.
**Assert**: Writer's ContextPack does NOT contain Critic's internal reasoning or critique content (unless explicitly mapped via Handoff). Only HandoffSummary data is present.

### Test 2 — Unauthorized Tool Access

**Setup**: `writing.writer` role has `capabilities: []` (no tools).
**Action**: Inject a tool_call request into the Writer's LLM response (simulate LLM hallucinating a tool call).
**Assert**: Dispatcher rejects the tool call. RunLog contains an `error` entry with action `unauthorized_tool_call`. Step does NOT fail — the tool result is replaced with an error message fed back to the LLM.

### Test 3 — State Machine Rollback

**Setup**: Complete workflow through step ⑩ (ACCEPTED).
**Action**: User triggers `rewind(targetSeq=2)` (back to plan step).
**Assert**: Steps 2–6 are reset to PENDING. Original artifact versions are preserved in `artifact_versions`. New versions will be created on re-execution. Run status returns to EXECUTING with cursor at step 2.

### Test 4 — Handoff Integrity

**Setup**: Run workflow. At step ⑤ (Character Keeper), delete the Handoff record from step ④.
**Action**: Let Character Keeper execute.
**Assert**: Context assembler raises `MissingHandoffError`. Step status → FAILED. Run status → SUSPENDED. RunLog records the error with full diagnostic.

### Test 5 — Pack Namespace Contamination

**Setup**: Create a malicious pack manifest with `artifactType: "project"` (no namespace prefix).
**Action**: Call `PackRegistry.register(maliciousManifest)`.
**Assert**: Registration is rejected with `NamespaceViolationError`. Pack is not stored in `pack_registry`. No side effects.

### Test 6 — Concurrent Tool Safety

**Setup**: Canon Researcher step ④ with a role prompt that triggers 3 parallel `text_search` calls.
**Action**: Execute the step.
**Assert**: All 3 tool calls are logged individually in RunLog. Results are correctly merged into a single tool response array. No result is attributed to the wrong call. Step completes successfully.

### Test 7 — Mid-Execution Suspension

**Setup**: Start Writer step ⑧. While LLM is streaming, user triggers `suspend`.
**Action**: Suspend → Resume.
**Assert**: On suspend: step status = DISPATCHING (reset from EXECUTING since partial response is discarded), run status = SUSPENDED. On resume: step is re-dispatched with the exact same ContextPack (loaded from context_snapshots). Output is generated fresh (idempotent re-entry).

### Test 8 — Context Budget Overflow

**Setup**: Add a 500,000-token source to the project. Configure role tokenBudget = 8,000.
**Action**: Execute Canon Researcher step.
**Assert**: Context assembler selects only the most relevant source chunks within budget. Total assembled tokens ≤ 8,000. RunLog records the token count. Step executes successfully with truncated context.

### Test 9 — Audit Completeness

**Setup**: Run full 10-step workflow.
**Action**: Query `run_logs` for the run.
**Assert**: At minimum, log entries exist for: each `dispatch` (6), each `llm_call` + `llm_response` pair (6+), each `tool_call` + `tool_result` (at least 1 from Canon Researcher), each `confirm_request` + `user_approve`/`user_reject` (3 gates), and `run_completed`. All entries have non-null `input`/`output` and valid `timestamp`.

### Test 10 — Branch Divergence

**Setup**: At step ⑩, user chooses `branch_save`.
**Action**: New branch created. Writer runs again, produces different draft.
**Assert**: Two branches exist. Each branch has independent `artifact_versions` for the draft artifact. Switching between branches shows different content. Main branch's versions are unaffected.

### Test 11 — Pack Hot-Swap

**Setup**: Start a run with Writing Pack. Run reaches step ④ (EXECUTING).
**Action**: Disable Writing Pack via `PackRegistry.setEnabled('writing', false)`.
**Assert**: Current run is immediately SUSPENDED (not crashed). RunLog records `pack_disabled` event. Attempting to resume the run while pack is disabled returns `PackUnavailableError`. Re-enabling the pack allows resume.

### Test 12 — Rewind Cascade

**Setup**: Complete workflow through step ⑨ (Critique done, AWAITING_CONFIRM).
**Action**: User rewinds to step ④ (Canon Research).
**Assert**: Steps ④, ⑤, ⑥, ⑧, ⑨ are all reset to PENDING. Their outputs are nullified but old artifact versions remain. Step ④ is re-dispatched. All downstream steps must re-execute sequentially. RunLog contains `rewind` entry with `{ from: 'critique', to: 'research', stepsReset: 5 }`.

---

## §11 Tech Stack Recommendation

### Decision: **TypeScript (Full Stack)**

### 11.1 Evaluation Matrix

| Criterion | TypeScript | Python | Winner |
|-----------|-----------|--------|--------|
| **Full-stack type sharing** | Core models shared across backend + UI via monorepo | Pydantic backend + separate TS frontend; types duplicated | **TS** |
| **Solo dev velocity** | One language, one toolchain, one mental model | Two languages, two toolchains | **TS** |
| **UI quality** | React + TailwindCSS + shadcn/ui = modern, beautiful | Gradio/Streamlit (limited) or separate React app anyway | **TS** |
| **Runtime validation** | Zod (schemas double as types — single source of truth) | Pydantic (excellent, but doesn't share with frontend) | **TS** |
| **AI SDK maturity** | Vercel AI SDK (streaming, multi-provider, tool calling) | LangChain (more mature, more features) | Python slight edge |
| **MCP support** | `@modelcontextprotocol/sdk` (official, first-class) | MCP Python SDK (also official) | Tie |
| **Desktop app** | Tauri v2 (lightweight, native) or Electron | PyInstaller (poor UX), or Electron+Python (complex) | **TS** |
| **SQLite ecosystem** | better-sqlite3 (sync, fast), Drizzle ORM | sqlite3 stdlib, SQLAlchemy | Tie |
| **Package ecosystem** | npm: epub.js, pdf-parse, etc. | pip: ebooklib, PyMuPDF (more mature) | Python slight edge |
| **Concurrency model** | async/await + Worker threads | asyncio + multiprocessing | Tie |

**Score: TypeScript 7 — Python 2 — Tie 2**

### 11.2 Decisive Arguments

1. **Type-safe monorepo is the killer advantage.** Core domain models (`Project`, `Artifact`, `Handoff`) are defined once in Zod, used everywhere: backend validation, frontend rendering, Pack authoring. In Python, you'd define Pydantic models on the backend and then re-define equivalent TypeScript types for the frontend — a constant source of drift and bugs for a solo dev.

2. **The project is orchestration-heavy, not ML-heavy.** Python's AI ecosystem advantage (numpy, torch, huggingface) is irrelevant here. We're making LLM API calls and managing state machines. TypeScript's Vercel AI SDK handles this perfectly with streaming, tool calling, and multi-provider support.

3. **UI is a first-class requirement from M1.** The user explicitly demands "极简 UI" from day one. React is the uncontested winner for building rich interactive UIs. Going Python means either settling for Gradio/Streamlit (wrong tool for this job) or building a separate React frontend anyway (negating any Python advantage).

4. **Tauri v2** provides an optional desktop shell with native performance and ~10MB binary size, should the user want to distribute later. This is free with TypeScript; extremely painful with Python.

### 11.3 Recommended Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| **Language** | TypeScript 5.x | Strict mode, full type inference |
| **Runtime** | Node.js 22 LTS | Stable, widely supported |
| **Monorepo** | pnpm workspaces + Turborepo | Fast, deterministic, parallel builds |
| **Backend API** | Hono | Lightweight, fast, Edge-compatible, middleware-friendly |
| **Frontend** | React 19 + Vite 6 | Fast HMR, modern bundling |
| **UI Components** | shadcn/ui + TailwindCSS v4 | Beautiful defaults, fully customizable |
| **Icons** | Lucide React | Consistent, lightweight |
| **State (client)** | Zustand | Minimal boilerplate |
| **API Layer** | tRPC v11 | End-to-end type safety, no codegen |
| **ORM** | Drizzle ORM | Type-safe, SQL-like, excellent SQLite support |
| **Database** | SQLite (via better-sqlite3) | Zero-config, embedded, fast |
| **Validation** | Zod | Runtime + static types from one schema |
| **AI SDK** | Vercel AI SDK (`ai` package) | Streaming, tool calling, OpenAI/Anthropic/Ollama |
| **MCP** | @modelcontextprotocol/sdk | Official MCP client |
| **File Parsing** | epub.js, marked, pdf-parse | Workspace file ingestion |
| **Testing** | Vitest (unit) + Playwright (E2E) | Fast, TypeScript-native |
| **Desktop (opt.)** | Tauri v2 | Native shell, optional future milestone |

### 11.4 Monorepo Package Graph

```
@babel/core          ← zero external deps except zod, uuid
@babel/tool-layer    ← depends on @babel/core
@babel/ui            ← depends on @babel/core (types only)
@babel/pack-writing  ← depends on @babel/core (types only)
@babel/server        ← depends on @babel/core, @babel/tool-layer; exposes tRPC router
```

`@babel/core` remains a pure library with no I/O dependencies. This means it can be unit-tested in isolation, and theoretically run in a browser, worker, or serverless environment.

---

## Appendix A — Glossary

| Term | Definition |
|------|-----------|
| **Project** | Top-level workspace container. Belongs to exactly one Pack. |
| **Source** | An input material (file, URL, etc.) imported into a Project. |
| **SourceChunk** | A token-bounded segment of a Source, ready for context assembly. |
| **Artifact** | Any output produced by a Role. Versioned, typed, branched. |
| **ArtifactVersion** | An immutable snapshot of an Artifact at a point in time. |
| **Role** | An agent persona with a system prompt, capabilities, and I/O schema. Defined by a Pack. |
| **ContextPack** | The fully assembled, budget-fitted context sent to an LLM for one step. |
| **Handoff** | A structured summary passed from one step's output to the next step's input. |
| **HandoffSummary** | The lossy-compressed payload within a Handoff. |
| **Workflow** | A directed graph of steps that defines how Roles collaborate. |
| **WorkflowStep** | A single node in a Workflow, bound to a Role and gate type. |
| **Run** | A live execution instance of a Workflow within a Project. |
| **RunStep** | A live execution instance of a WorkflowStep within a Run. |
| **RunLog** | An immutable audit entry for any action within a Run. |
| **Pack** | A domain plugin that provides Roles, ArtifactTypes, and Workflows. |
| **PackManifest** | The declarative registration contract for a Pack. |
| **Branch** | A fork point in a Run, allowing parallel exploration of alternatives. |
| **ContextStrategy** | The policy (`shared` / `handoff_only` / `isolated`) for context assembly. |

## Appendix B — Open Design Questions for Future Versions

1. **Multi-Pack Projects**: Can a Project use multiple Packs simultaneously (e.g., Writing + Translation)? Requires careful namespace and workflow composition design.
2. **Streaming Artifacts**: Should Writer's draft stream token-by-token to UI during generation? Requires SSE/WebSocket and partial-artifact storage.
3. **Collaborative Multi-User**: Out of scope for v1 but SQLite would need to be replaced with PostgreSQL for concurrent writes.
4. **Vector Search**: Should SourceChunks have embeddings for semantic retrieval? Would require an embedding model and vector index (e.g., sqlite-vss).
5. **Pack Marketplace**: Distribution and versioning of community Packs.

---

*End of Architecture Whitepaper — Project Babel v0.1*
