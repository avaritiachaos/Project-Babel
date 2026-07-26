-- ========== CORE ENTITIES ==========

CREATE TABLE projects (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  primary_pack_id  TEXT NOT NULL,
  enabled_pack_ids TEXT NOT NULL, -- JSON array: ["writing"]
  config           TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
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

CREATE TABLE branches (
  id               TEXT PRIMARY KEY,
  run_id           TEXT NOT NULL REFERENCES runs(id),
  parent_branch_id TEXT, -- NULL = root branch
  name             TEXT NOT NULL,
  fork_step_id     TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_branches_run ON branches(run_id);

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

-- ========== FTS5 FOR FULL-TEXT SEARCH ==========

-- Create FTS5 virtual table mirroring source_chunks content
CREATE VIRTUAL TABLE source_chunks_fts USING fts5(
  content,                       -- full text of the chunk
  source_id UNINDEXED,           -- for join filtering (not tokenized)
  chunk_id UNINDEXED,            -- references source_chunks.id
  tokenize='unicode61 remove_diacritics 2'   -- good multilingual default
);

-- INSERT sync
CREATE TRIGGER trg_chunks_fts_insert AFTER INSERT ON source_chunks
BEGIN
  INSERT INTO source_chunks_fts(content, source_id, chunk_id)
  VALUES (NEW.content, NEW.source_id, NEW.id);
END;

-- DELETE sync
CREATE TRIGGER trg_chunks_fts_delete AFTER DELETE ON source_chunks
BEGIN
  DELETE FROM source_chunks_fts WHERE chunk_id = OLD.id;
END;

-- UPDATE sync (content change = delete + re-insert in FTS5)
CREATE TRIGGER trg_chunks_fts_update AFTER UPDATE OF content ON source_chunks
BEGIN
  DELETE FROM source_chunks_fts WHERE chunk_id = OLD.id;
  INSERT INTO source_chunks_fts(content, source_id, chunk_id)
  VALUES (NEW.content, NEW.source_id, NEW.id);
END;