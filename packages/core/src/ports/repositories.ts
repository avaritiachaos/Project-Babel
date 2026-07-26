import { z } from 'zod';
import {
  ProjectSchema,
  ArtifactSchema,
  ArtifactVersionSchema,
  BranchSchema,
  HandoffSchema,
  RunSchema,
  RunStepSchema,
  RunLogSchema,
  ContextSnapshotSchema,
  PackManifestSchema,
  SourceSchema,
  SourceChunkSchema,
} from '../models';

export interface IProjectRepository {
  findById(id: string): Promise<z.infer<typeof ProjectSchema> | null>;
  create(project: z.infer<typeof ProjectSchema>): Promise<void>;
  update(id: string, patch: Partial<z.infer<typeof ProjectSchema>>): Promise<void>;
  list(filter?: { packIds?: string[] }): Promise<z.infer<typeof ProjectSchema>[]>;
}

export interface IArtifactRepository {
  findById(id: string): Promise<z.infer<typeof ArtifactSchema> | null>;
  create(artifact: z.infer<typeof ArtifactSchema>): Promise<void>;
  createVersion(artifactId: string, version: z.infer<typeof ArtifactVersionSchema>): Promise<void>;
  rollbackVersion(artifactId: string, targetVersion: number): Promise<void>;
  getVersionHistory(artifactId: string): Promise<z.infer<typeof ArtifactVersionSchema>[]>;
  getVersion(
    artifactId: string,
    version: number
  ): Promise<z.infer<typeof ArtifactVersionSchema> | null>;
  findByProjectAndType(
    projectId: string,
    artifactType: string
  ): Promise<z.infer<typeof ArtifactSchema>[]>;
}

export interface IRunRepository {
  findById(id: string): Promise<z.infer<typeof RunSchema> | null>;
  updateStatus(id: string, status: z.infer<typeof RunSchema>['status'], cursor?: string | null): Promise<void>;
  updateConfig(id: string, config: Record<string, unknown>): Promise<void>;
  getSteps(runId: string): Promise<z.infer<typeof RunStepSchema>[]>;
  createStep(step: z.infer<typeof RunStepSchema>): Promise<void>;
  createSteps(steps: z.infer<typeof RunStepSchema>[]): Promise<void>;
  updateStep(stepId: string, patch: Partial<z.infer<typeof RunStepSchema>>): Promise<void>;
  create(run: z.infer<typeof RunSchema>): Promise<void>;
  listByProject(projectId: string): Promise<z.infer<typeof RunSchema>[]>;
}

export interface IRunLogSink {
  append(entry: z.infer<typeof RunLogSchema>): Promise<void>;
  query(filter: { runId: string; stepId?: string; action?: string }): Promise<z.infer<typeof RunLogSchema>[]>;
}

export interface IContextSnapshotStore {
  save(snapshot: z.infer<typeof ContextSnapshotSchema>): Promise<void>;
  load(id: string): Promise<z.infer<typeof ContextSnapshotSchema> | null>;
  pruneExpired(): Promise<number>;
  listByRun(runId: string): Promise<z.infer<typeof ContextSnapshotSchema>[]>;
}

export interface IPackRegistryStore {
  save(manifest: z.infer<typeof PackManifestSchema>): Promise<void>;
  findByPackId(packId: string): Promise<z.infer<typeof PackManifestSchema> | null>;
  setEnabled(packId: string, enabled: boolean): Promise<void>;
  listEnabled(): Promise<z.infer<typeof PackManifestSchema>[]>;
  delete(packId: string): Promise<void>;
}

export interface IHandoffRepository {
  create(handoff: z.infer<typeof HandoffSchema>): Promise<void>;
  listByRun(runId: string): Promise<z.infer<typeof HandoffSchema>[]>;
  findByToStep(toStepId: string): Promise<z.infer<typeof HandoffSchema>[]>;
}

export interface ISourceRepository {
  create(source: z.infer<typeof SourceSchema>): Promise<void>;
  findById(id: string): Promise<z.infer<typeof SourceSchema> | null>;
  listByProject(projectId: string): Promise<z.infer<typeof SourceSchema>[]>;
  createChunks(chunks: z.infer<typeof SourceChunkSchema>[]): Promise<void>;
  listChunksBySource(sourceId: string): Promise<z.infer<typeof SourceChunkSchema>[]>;
  listChunksByProject(projectId: string): Promise<z.infer<typeof SourceChunkSchema>[]>;
}

export interface IBranchRepository {
  create(branch: z.infer<typeof BranchSchema>): Promise<void>;
  listByRun(runId: string): Promise<z.infer<typeof BranchSchema>[]>;
}
