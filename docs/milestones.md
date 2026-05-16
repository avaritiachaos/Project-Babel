# Project Babel — MVP Milestones (v0.2)

## M1a — Pure Kernel (Week 1)

### Deliverables

| Deliverable | Detail | Exit Criteria |
|------------|--------|---------------|
| `@project-babel/core` package | All Zod schemas, model types, port interfaces | `tsc --noEmit` passes with zero errors |
| FSM engine | `run-machine.ts`, `step-machine.ts` as pure functions | Unit tests: all transitions from §6.7 table covered |
| Context assembler | All 3 strategies, budget fitter, Core Frame injection | Unit tests: strategy selection, budget overflow, frame immutability |
| Registry validator | Manifest validation, namespace enforcement, DAG validation (Patch 3 rules) | Unit tests: valid manifest passes, all attack vectors from §4.3 rejected |
| `@project-babel/storage-sqlite` | All repositories implementing core ports, migrations | Integration tests: CRUD for all entities, FTS5 search |
| Mock LLM adapter | Returns configurable canned responses | — |
| **CLI test runner** | A script that: creates a project, registers mock Writing Pack, starts a run, drives all 10 steps programmatically (auto-approving at gates), prints RunLog | **Primary acceptance**: Full 10-step mock workflow completes. RunLog has ≥20 entries. Rewind from step 6→step 2 succeeds. Branch at step 10 creates version fork. |

### Exit Criteria

1. `pnpm test` in `core/`: 100% of FSM transition tests pass
2. `pnpm test` in `storage-sqlite/`: All repo CRUD + FTS5 tests pass
3. CLI mock run: 10-step workflow → `completed` status
4. CLI rewind test: rewind from step 6 → step 2, re-execute → `completed`
5. CLI branch test: branch at step 10, both branches have independent artifact versions
6. RunLog query for any completed run returns entries for every dispatch, confirm, and transition
7. Namespace violation test: malicious manifest rejected with correct error

## M1b — Minimal Web UI (Week 2)

### Deliverables

| Deliverable | Detail | Exit Criteria |
|------------|--------|---------------|
| `@project-babel/server` | Hono + tRPC router, wires core + storage + mock LLM | Server starts, health endpoint responds |
| `@project-babel/ui` scaffold | React + Vite + TailwindCSS + shadcn/ui | Dev server starts |
| Project list page | Create project, select pack, list projects | Can create a project with Writing Pack |
| Run launcher | Start a run from a project, display run status | Can start a mock run |
| Step timeline view | Show sequential step cards with status badges | All 10 steps visible with correct status colors |
| Confirm/Reject gate UI | When step is `awaiting_confirm`: show output + Approve/Reject buttons + feedback textarea | Can approve and reject at human gates |
| RunLog inspector | Expandable panel showing chronological RunLog entries for a run | All entries visible with action, role, timestamp |

### Exit Criteria

1. Create project → start run → auto-steps execute → pause at first `confirm` gate
2. Approve at gate → flow continues to next step
3. Reject with feedback → step goes to REWORK → re-executes
4. Full 10-step mock workflow completable via UI clicks
5. RunLog panel shows all entries generated during the run
6. Suspend button pauses run; Resume button continues from same point

## M2 — Context Engine & Tools (Week 3–4)

### Deliverables

| Deliverable | Detail |
|------------|--------|
| Context assembler | All 3 strategies implemented |
| Budget fitter | Token counting + priority-based truncation |
| Handoff generator | Extract + compress HandoffSummary |
| File parser tools | plaintext, markdown, epub → SourceChunk |
| LLM adapter | OpenAI (GPT-4) + Anthropic (Claude) |
| Rewind + branch | Full rollback and branching logic |
| UI: Run detail view | Step-by-step progress, context inspector, confirm/reject buttons |

### Exit Criteria

End-to-end run with real LLM calls. Handoff transfers verified. Context budget respected. Rewind works.

## M3 — Writing Pack & Full Flow (Week 5–6)

### Deliverables

| Deliverable | Detail |
|------------|--------|
| Writing Pack manifest | 5 roles, 6 artifact types, continuation workflow |
| Role prompts | Tuned system prompts for each role |
| Source management UI | Upload/import files, view chunks |
| Artifact viewer | Version history, diff view, branch switcher |
| Confirmation UX | Inline approve/reject/edit with feedback textarea |
| Full continuation flow | All 10 steps from §8.4 working end-to-end |

### Exit Criteria

Complete continuation workflow from user input to accepted draft. All human gates functional. Rework and branch tested.

## M4 — Hardening & Polish (Week 7–8)

### Deliverables

| Deliverable | Detail |
|------------|--------|
| Error recovery | Auto-retry, graceful degradation, user notification |
| Context cleanup | Scheduled snapshot pruning |
| Verification tests | All 12 test cases from §10 passing |
| Performance | Streaming responses, lazy chunk loading |
| Documentation | User guide, pack authoring guide |
| MCP bridge | Optional MCP tool integration |

### Exit Criteria

All verification tests pass. System handles edge cases gracefully. Ready for daily use.