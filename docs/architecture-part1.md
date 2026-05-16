# Project Babel — Architecture Whitepaper (Part I)
## Role-Oriented Agent Workspace Kernel
> Version 0.1 · April 2026 · DESIGN ONLY — No Business Code

---

## Table of Contents (Full Whitepaper)

| Part | Sections |
|------|----------|
| **Part I** (this file) | §1 Iron Laws · §2 Directory Tree · §3 Core Domain Models · §4 Pack Plugin Contract · §5 Context Assembly Engine |
| **Part II** | §6 Orchestration State Machine · §7 Storage & Persistence · §8 Writing Pack Reference · §9 MVP Milestones · §10 Verification Tests · §11 Tech Stack |

---

## §1 Architecture Iron Laws

### 1.1 Three-Layer Isolation

```
┌─────────────────────────────────────────────────┐
│              Domain Pack Layer                   │
│  (Writing Pack · Translation Pack · Code Pack …) │
├─────────────────────────────────────────────────┤
│              Tool Layer                          │
│  (LLM Adapter · File Parser · MCP Bridge · …)   │
├─────────────────────────────────────────────────┤
│         Agent Workspace Core                     │
│  (Orchestrator · Context Engine · Storage · …)   │
└─────────────────────────────────────────────────┘
```

| Rule | Enforcement |
|------|-------------|
| **Downward-only dependency** | Pack → Tool → Core. Never upward. |
| **Core purity** | Zero domain-specific vocabulary in Core. Only: Project, Source, Artifact, Role, Workflow, Run, Handoff. |
| **Stateless handoff** | Role switch = new ContextPack assembly + HandoffSummary. Never bare system-prompt swap. |
| **Semi-auto default** | Every workflow step is `auto | confirm | branch`. First version defaults to `confirm` at every human-facing gate. |
| **Audit everything** | Every LLM call, tool invocation, user decision → RunLog row with full I/O snapshot. |

### 1.2 Dependency Direction Proof

```
Pack ──imports──▶ Core types (interfaces only)
Pack ──imports──▶ Tool interfaces (never concrete impls)
Tool ──imports──▶ Core types
Core ──imports──▶ nothing above it
```

Packs **register** into Core via a `PackRegistry` API. Core never `import`s a Pack.

---

## §2 Project Directory Tree

```
Project-Babel/
├── docs/
│   ├── architecture-part1.md        ← this file
│   └── architecture-part2.md
│
├── packages/
│   ├── core/                        ← Agent Workspace Core
│   │   ├── src/
│   │   │   ├── models/              ← Domain model types & Zod schemas
│   │   │   │   ├── project.ts
│   │   │   │   ├── source.ts
│   │   │   │   ├── artifact.ts
│   │   │   │   ├── role.ts
│   │   │   │   ├── workflow.ts
│   │   │   │   ├── run.ts
│   │   │   │   ├── handoff.ts
│   │   │   │   └── context-pack.ts
│   │   │   ├── orchestrator/        ← State machine & dispatcher
│   │   │   │   ├── run-machine.ts       (Run-level FSM)
│   │   │   │   ├── step-machine.ts      (Step-level FSM)
│   │   │   │   ├── dispatcher.ts        (Role dispatch)
│   │   │   │   └── rewind.ts            (Rollback logic)
│   │   │   ├── context/             ← Context assembly engine
│   │   │   │   ├── assembler.ts
│   │   │   │   ├── strategies.ts        (shared/handoff/isolated)
│   │   │   │   ├── budget.ts            (token budget mgmt)
│   │   │   │   └── summarizer.ts        (overflow compression)
│   │   │   ├── storage/             ← Persistence abstraction
│   │   │   │   ├── db.ts               (SQLite connection)
│   │   │   │   ├── repositories/        (per-model repos)
│   │   │   │   └── migrations/
│   │   │   ├── registry/            ← Pack registration
│   │   │   │   ├── pack-registry.ts
│   │   │   │   └── validators.ts
│   │   │   └── audit/               ← RunLog writer
│   │   │       └── run-logger.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── tool-layer/                  ← Tool Layer
│   │   ├── src/
│   │   │   ├── interfaces/          ← Abstract tool contracts
│   │   │   │   ├── tool.ts              (ITool interface)
│   │   │   │   └── llm-adapter.ts       (ILLMAdapter interface)
│   │   │   ├── builtin/             ← Built-in tool implementations
│   │   │   │   ├── file-reader.ts
│   │   │   │   ├── chunk-retriever.ts
│   │   │   │   ├── epub-parser.ts
│   │   │   │   └── text-search.ts
│   │   │   ├── llm/                 ← LLM provider adapters
│   │   │   │   ├── openai.ts
│   │   │   │   └── anthropic.ts
│   │   │   ├── mcp/                 ← MCP protocol bridge
│   │   │   │   └── mcp-bridge.ts
│   │   │   └── sandbox/             ← Tool execution sandbox
│   │   │       └── executor.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── ui/                          ← Frontend
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── pages/
│   │   │   ├── hooks/
│   │   │   └── stores/
│   │   ├── package.json
│   │   └── vite.config.ts
│   │
│   └── packs/
│       └── writing/                 ← Writing Pack (domain plugin)
│           ├── src/
│           │   ├── manifest.ts          (PackManifest)
│           │   ├── roles/
│           │   │   ├── orchestrator.ts
│           │   │   ├── canon-researcher.ts
│           │   │   ├── character-keeper.ts
│           │   │   ├── writer.ts
│           │   │   └── critic.ts
│           │   ├── workflows/
│           │   │   └── continuation.ts
│           │   └── artifact-types.ts
│           ├── package.json
│           └── tsconfig.json
│
├── package.json                     ← Monorepo root
├── pnpm-workspace.yaml
├── turbo.json
└── tsconfig.base.json
```

### Module Responsibility Summary

| Module | Responsibility | Never Contains |
|--------|---------------|----------------|
| `core/models` | Type definitions + Zod schemas for all domain objects | Any business logic, any domain words |
| `core/orchestrator` | Run & Step FSMs, dispatch, rewind | LLM calls, file I/O |
| `core/context` | Assemble ContextPack per strategy, manage token budget | Direct model API calls |
| `core/storage` | SQLite repos, migrations, version management | Domain logic |
| `core/registry` | Pack manifest validation, namespace enforcement | Pack-specific code |
| `core/audit` | Write RunLog entries | Decision logic |
| `tool-layer/interfaces` | `ITool`, `ILLMAdapter` abstract contracts | Concrete implementations |
| `tool-layer/builtin` | File parsing, search, chunk retrieval | Orchestration logic |
| `tool-layer/llm` | OpenAI/Anthropic adapters | Prompt content |
| `packs/writing` | Roles, workflows, artifact types for literature | Core model mutations |

---

## §3 Core Domain Models

All models use Zod for runtime validation. Below is the canonical type-level design.

### 3.1 Project

```typescript
// core/src/models/project.ts
import { z } from 'zod';

export const ProjectSchema = z.object({
  id:        z.string().uuid(),
  name:      z.string().min(1),
  packId:    z.string(),            // which Pack this project uses
  config:    z.record(z.unknown()), // pack-specific config (opaque to Core)
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type Project = z.infer<typeof ProjectSchema>;
```

### 3.2 Source & SourceChunk

```typescript
// core/src/models/source.ts
export const SourceFormatEnum = z.enum([
  'plaintext', 'markdown', 'epub', 'pdf', 'json', 'custom'
]);

export const SourceSchema = z.object({
  id:        z.string().uuid(),
  projectId: z.string().uuid(),
  uri:       z.string(),            // file path or URL
  format:    SourceFormatEnum,
  metadata:  z.record(z.unknown()), // title, author, language, etc.
  createdAt: z.coerce.date(),
});
export type Source = z.infer<typeof SourceSchema>;

export const SourceChunkSchema = z.object({
  id:         z.string().uuid(),
  sourceId:   z.string().uuid(),
  seq:        z.number().int().nonneg(),
  content:    z.string(),
  tokenCount: z.number().int(),
  metadata:   z.record(z.unknown()),  // chapter, section, page, etc.
});
export type SourceChunk = z.infer<typeof SourceChunkSchema>;
```

**Design Note — Source Mapping**: When a user adds a workspace file (e.g. `novel.epub`), the Tool Layer parses it and produces `SourceChunk[]`. Core only knows `Source` + `SourceChunk`; it never knows what "epub" means internally. The mapping pipeline:

```
Workspace File ──▶ Tool Layer Parser ──▶ SourceChunk[] ──▶ Core Storage
   (.epub)         (epub-parser.ts)       (uniform text)    (source_chunks table)
```

### 3.3 Artifact & ArtifactVersion

```typescript
// core/src/models/artifact.ts
export const ArtifactSchema = z.object({
  id:             z.string().uuid(),
  projectId:      z.string().uuid(),
  artifactType:   z.string(),          // namespaced: "writing.draft"
  currentVersion: z.number().int().positive(),
  createdAt:      z.coerce.date(),
});

export const ArtifactVersionSchema = z.object({
  id:         z.string().uuid(),
  artifactId: z.string().uuid(),
  version:    z.number().int().positive(),
  content:    z.string(),
  metadata:   z.record(z.unknown()),
  roleId:     z.string().nullable(),   // which role produced this
  runId:      z.string().uuid().nullable(),
  stepId:     z.string().uuid().nullable(),
  branchId:   z.string().uuid().nullable(), // null = main branch
  createdAt:  z.coerce.date(),
});
```

**Version Rollback**: `artifact.currentVersion` is a pointer. Rolling back = `UPDATE artifacts SET current_version = <older> WHERE id = ?`. No data is ever deleted.

### 3.4 RoleConfig

```typescript
// core/src/models/role.ts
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
```

### 3.5 ContextPack

```typescript
// core/src/models/context-pack.ts
export const ContextLayerSchema = z.object({
  type:     z.enum(['system','project','handoff','artifact','source','user']),
  priority: z.number().int(),  // 0 = must-include
  content:  z.string(),
  tokenCount: z.number().int(),
  ref:      z.string().optional(), // source artifact/handoff ID
});

export const ContextPackSchema = z.object({
  id:        z.string().uuid(),
  runId:     z.string().uuid(),
  stepId:    z.string().uuid(),
  roleId:    z.string(),
  strategy:  ContextStrategyEnum,
  layers:    z.array(ContextLayerSchema),
  totalTokens: z.number().int(),
  budgetMax:   z.number().int(),
  assembledAt: z.coerce.date(),
});
export type ContextPack = z.infer<typeof ContextPackSchema>;
```

### 3.6 Handoff

```typescript
// core/src/models/handoff.ts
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
```

**Contract**: Handoff is a **lossy compression**. The workflow step definition specifies a `handoffTemplate` that determines what gets extracted. This forces explicit knowledge transfer and prevents unbounded context growth.

### 3.7 Workflow & WorkflowStep

```typescript
// core/src/models/workflow.ts
export const StepTypeEnum = z.enum([
  'auto',           // no human gate
  'confirm',        // pause for human approval
  'branch',         // pause + offer branching
  'human_input',    // require human input to proceed
]);

export const WorkflowStepSchema = z.object({
  id:              z.string(),
  roleId:          z.string(),
  name:            z.string(),
  type:            StepTypeEnum,
  inputMappings:   z.array(z.object({
    source: z.enum(['artifact', 'handoff', 'user_input', 'source']),
    ref:    z.string(),   // artifact type or step ID
  })),
  outputArtifactType: z.string().nullable(),
  handoffTemplate:    z.string().optional(), // template for HandoffSummary generation
  next:            z.array(z.object({
    condition: z.string().optional(), // e.g. "approved", "rejected"
    targetStepId: z.string(),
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
```

### 3.8 Run & RunStep

```typescript
// core/src/models/run.ts
export const RunStatusEnum = z.enum([
  'created','planning','executing','suspended','completed','failed'
]);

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

export const StepStatusEnum = z.enum([
  'pending','dispatching','executing','tool_calling',
  'step_done','awaiting_confirm','accepted','rejected',
  'rework','failed','skipped'
]);

export const RunStepSchema = z.object({
  id:        z.string().uuid(),
  runId:     z.string().uuid(),
  stepDefId: z.string(),           // references WorkflowStep.id
  roleId:    z.string(),
  status:    StepStatusEnum,
  seq:       z.number().int(),
  input:     z.record(z.unknown()).nullable(),
  output:    z.record(z.unknown()).nullable(),
  contextPackId: z.string().uuid().nullable(),
  startedAt:    z.coerce.date().nullable(),
  completedAt:  z.coerce.date().nullable(),
});
```

### 3.9 RunLog (Audit)

```typescript
// (within core/src/models/run.ts or audit/)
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
```

### 3.10 Model Dependency Graph

```
Project ◄──── Source ──── SourceChunk
   │
   ├──── Artifact ──── ArtifactVersion ──── Branch
   │
   └──── Run ──── RunStep ──── RunLog
                     │
                     ├──── ContextPack (snapshot)
                     └──── Handoff

PackManifest ──registers──▶ RoleConfig
                            ArtifactTypeDefinition
                            Workflow
```

Core models reference Packs only by string IDs (e.g. `packId`, `roleId`). **No import-level coupling.**

---

## §4 Domain Pack Plugin Contract

### 4.1 PackManifest Schema

```typescript
// core/src/registry/pack-manifest.ts
export const ArtifactTypeDefSchema = z.object({
  id:          z.string().regex(/^[a-z]+\.\w+$/), // enforced namespace
  name:        z.string(),
  contentSchema: z.any(),  // Zod schema for artifact content validation
});

export const PackManifestSchema = z.object({
  packId:        z.string().regex(/^[a-z][a-z0-9_-]*$/),
  name:          z.string(),
  version:       z.string(),
  description:   z.string(),
  roles:         z.array(RoleConfigSchema),
  artifactTypes: z.array(ArtifactTypeDefSchema),
  workflows:     z.array(WorkflowSchema),
  toolBindings:  z.array(z.object({
    toolId: z.string(),
    config: z.record(z.unknown()).optional(),
  })),
});
export type PackManifest = z.infer<typeof PackManifestSchema>;
```

### 4.2 Registration Flow

```
Pack.manifest.ts ──export──▶ PackManifest object
        │
        ▼
PackRegistry.register(manifest)
        │
        ├─ 1. Schema validation (Zod parse)
        ├─ 2. Namespace check: every role/artifact/workflow ID starts with packId + "."
        ├─ 3. Collision check: no ID clashes with Core reserved names or other packs
        ├─ 4. Capability check: all tool IDs in role.capabilities are registered in Tool Layer
        ├─ 5. Workflow DAG validation: no cycles, all step refs resolve
        │
        ▼
    ✅ Registered → stored in pack_registry table
    ❌ Rejected → detailed validation error
```

### 4.3 Isolation Proof

| Attack Vector | Defense |
|--------------|---------|
| Pack defines `artifactType: "project"` (Core reserved) | Namespace regex: must start with `packId.` → rejected |
| Pack tries to `import` and extend Core's `RunSchema` | TypeScript compilation: Core exports `type` only, not mutable class. Pack cannot `extend`. |
| Pack accesses another pack's artifact by forging ID | Storage repository filters all queries by `projectId` + `packId`. Cross-pack reads return empty. |
| Pack invokes tool not in its `capabilities` | `dispatcher.ts` checks `role.capabilities.includes(toolId)` before every tool call. Unauthorized → error + RunLog entry. |
| Pack mutates Core's state machine transitions | FSM transitions are hardcoded in Core. Packs provide `Workflow` (data), not transition logic. |

**Summary**: Packs provide **declarative configuration** (roles, schemas, workflows). Core provides **imperative execution** (state machine, dispatch, context assembly). This data/logic split makes contamination structurally impossible.

---

## §5 Prompt & Context Assembly Engine

### 5.1 Assembly Pipeline

```
                    ┌──────────────┐
                    │ Role Dispatch │
                    └──────┬───────┘
                           ▼
              ┌─────────────────────────┐
              │  1. GATHER              │
              │  Collect candidate      │
              │  context materials      │
              └────────────┬────────────┘
                           ▼
              ┌─────────────────────────┐
              │  2. FILTER (by strategy)│
              │  shared / handoff_only  │
              │  / isolated             │
              └────────────┬────────────┘
                           ▼
              ┌─────────────────────────┐
              │  3. PRIORITIZE          │
              │  Assign priority tiers  │
              │  to each context layer  │
              └────────────┬────────────┘
                           ▼
              ┌─────────────────────────┐
              │  4. BUDGET FIT          │
              │  Trim/summarize to fit  │
              │  token budget           │
              └────────────┬────────────┘
                           ▼
              ┌─────────────────────────┐
              │  5. ASSEMBLE            │
              │  Build final prompt     │
              │  messages array         │
              └────────────┬────────────┘
                           ▼
              ┌─────────────────────────┐
              │  6. SNAPSHOT            │
              │  Save ContextPack to DB │
              │  for audit & replay     │
              └─────────────────────────┘
```

### 5.2 Strategy Definitions

#### Shared
All completed steps' outputs + handoffs are included. Oldest steps are summarized first when budget is tight.

```
Context = [SystemPrompt] + [ProjectBrief] + [ALL prior step outputs (summarized if old)] + [Mapped artifacts] + [User message]
```

**Use case**: Small, tightly-coupled workflows where every role benefits from full visibility.

#### Handoff-Only (Default)
Only `HandoffSummary` from direct predecessor step(s) is included. No raw prior-step outputs.

```
Context = [SystemPrompt] + [ProjectBrief] + [HandoffSummary from predecessors] + [Mapped artifacts] + [Mapped source chunks] + [User message]
```

**Use case**: Most workflows. Keeps context lean, forces explicit knowledge transfer.

#### Isolated
No automatic context inheritance. Only explicitly mapped inputs.

```
Context = [SystemPrompt] + [Explicitly mapped artifacts/sources only] + [User message]
```

**Use case**: Independent parallel tasks (e.g., two researchers searching different source files).

### 5.3 Budget Fitting Algorithm

```
function fitToBudget(layers: ContextLayer[], budget: number): ContextLayer[] {
  // Sort by priority (0 = must-include, higher = more expendable)
  layers.sort((a, b) => a.priority - b.priority);

  let used = 0;
  const result: ContextLayer[] = [];

  for (const layer of layers) {
    if (used + layer.tokenCount <= budget) {
      result.push(layer);
      used += layer.tokenCount;
    } else {
      const remaining = budget - used;
      if (remaining > MIN_USEFUL_TOKENS && layer.priority > 0) {
        // Summarize this layer to fit remaining budget
        const summarized = await summarize(layer.content, remaining);
        result.push({ ...layer, content: summarized, tokenCount: remaining });
        used = budget;
      }
      // Priority 0 layers that don't fit → FATAL: context is too constrained
      if (layer.priority === 0 && used + layer.tokenCount > budget) {
        throw new ContextBudgetExceededError(layer);
      }
      break; // budget exhausted
    }
  }
  return result;
}
```

### 5.4 Priority Tiers

| Priority | Layer Type | Notes |
|----------|-----------|-------|
| 0 (must) | Role SystemPrompt | Never trimmed |
| 0 (must) | User message | Never trimmed |
| 1 | Project brief | Short, rarely trimmed |
| 2 | HandoffSummary | Already compressed |
| 3 | Mapped artifacts | Trimmed by recency |
| 4 | Source chunks | Trimmed by relevance score |
| 5 | Shared history | First to be summarized |

### 5.5 Solving Infinite History

The engine **never** accumulates an unbounded chat log:

1. **Each step is a fresh LLM call** — not a continued conversation. There is no "chat history" across roles.
2. **Within a step**, if a role needs multi-turn (e.g., tool calls), the step-local conversation is bounded by `role.tokenBudget`.
3. **Between steps**, only `HandoffSummary` transfers (default strategy). HandoffSummary has a configurable `maxTokens` (default: 1024).
4. **Source chunks** are retrieved on-demand via relevance scoring, not preloaded.
5. **Context snapshots** are stored for audit but never loaded back into active context.
6. **Periodic cleanup**: Completed run snapshots older than `retention_days` are pruned from `context_snapshots` table (RunLog audit entries are kept permanently).

This means context size is **O(1) per step**, not O(n) where n = number of prior steps. The only growing data is in storage, not in active context windows.

---

*Continued in Part II → `architecture-part2.md`*
