# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **RunEngine execution loop** (`@project-babel/core`): drives a run through
  its workflow until completion, failure, or a human gate; approve / reject /
  submitInput gate decisions; suspend / resume; rewind and branch-and-rewind
  with persisted branch rows and version forks; artifact versioning on
  acceptance; context snapshots per dispatch; full RunLog audit trail.
- **SQL migration runner** (`@project-babel/storage-sqlite`): applies
  `migrations/*.sql` in order (tracked in `schema_migrations`, idempotent);
  `createDatabase()` migrates on open, so FTS5 (virtual table + sync
  triggers) actually exists at runtime.
- **Handoff production chain**: forward step transitions compress the source
  step's output into a HandoffSummary (LLM-summarized, truncation fallback)
  that downstream `handoff_only` steps receive as context.
- **Context strategies behaviorized**: `shared` / `handoff_only` / `isolated`
  now filter what a role sees; Core Frame layers are never trimmed (budget
  overflow throws instead of silently dropping the runtime contract);
  CJK-aware token estimation.
- **Anthropic LLM adapter** (`@project-babel/tool-layer`): real
  `@anthropic-ai/sdk` implementation (default model `claude-opus-5`) with
  tool mapping, streaming, refusal handling; plus a configurable
  MockLLMAdapter for offline runs.
- **Business tRPC API** (`@project-babel/server`): project / pack / run
  (start, gates, suspend, resume, rewind, branch) / runLog / artifact /
  FTS5 search routes over an injected app context; CLI end-to-end runner
  (`pnpm --filter @project-babel/server cli`).
- **Functional web UI** (`@project-babel/ui`): Vite + Tailwind v4 actually
  configured; typed tRPC client; project list/create, run launcher, run
  detail with step timeline, confirm/reject gates, revision-brief
  submission, artifact viewer with version history, RunLog inspector.
- Step FSM completed: confirm gates reachable, rework loop with attempt
  tracking, human_input steps park at the gate without an LLM dispatch.
- Pack registration now uses the strict workflow validator, checks role
  references (`__user__` reserved), and supports idempotent
  re-registration and version upgrades.

### Changed
- Writing pack manifest composes from `roles/*.ts` and `workflows/*.ts`
  (the duplicated inline definitions are gone).
- `RunStatusEnum` dropped the unreachable `planning`; `RunStepStatusEnum`
  gained `branched`; RunStep carries an `attempt` counter (matching SQL).
- CI installs pnpm before setup-node and runs install → build → test.

### Removed
- Dead tooling config with no backing dependencies: husky hooks,
  lint-staged, commitlint, legacy `.eslintrc`, per-package `lint` scripts.
- Docker boilerplate (7 compose variants + 2 Dockerfiles) that could not
  build the workspace; reintroduce containerization when actually needed.
- Broken release workflow (`pnpm release` did not exist).

### Fixed
- `Database` identifier collision in `storage-sqlite/db.ts`;
  `branches` table created before `runs` in the initial migration;
  artifact version writes are transactional and history is ordered.

## [0.2.0] - status before this changeset

Scaffolding: package structure, domain models, docs (architecture
whitepaper v0.1 + v0.2 revision patches, milestones), partial component
implementations without an execution loop. Earlier changelog entries
overstated completeness — the entries above describe the first version
where an end-to-end run actually executes.

## [0.1.0] - 2026-04-30

### Added
- Initial architecture design
- Part I: Iron Laws, Directory Tree, Core Domain Models, Pack Plugin Contract, Context Assembly Engine
- Part II: Orchestration State Machine, Storage & Persistence, Writing Pack Reference, MVP Milestones, Verification Tests, Tech Stack
