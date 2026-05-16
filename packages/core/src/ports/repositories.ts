import { z } from 'zod';
import { ProjectSchema, ArtifactSchema, ArtifactVersionSchema, RunSchema, RunStepSchema, RunLogSchema, ContextSnapshotSchema, PackManifestSchema } from '../models';

export interface IProjectRepository {
  findById(id: string): Promise<z.infer<typeof ProjectSchema> | null>;
  create(project: z.infer<typeof ProjectSchema>): Promise<void>;
  update(id: string, patch: Partial<z.infer<typeof ProjectSchema>>): Promise<void>;
  list(filter?: { packIds?: string[] }): Promise<z.infer<typeof ProjectSchema>[]>;
}

export interface IArtifactRepository {
  findById(id: string): Promise<z.infer<typeof ArtifactSchema> | null>;
  createVersion(artifactId: string, version: z.infer<typeof ArtifactVersionSchema>): Promise<void>;
  rollbackVersion(artifactId: string, targetVersion: number): Promise<void>;
  getVersionHistory(artifactId: string): Promise<z.infer<typeof ArtifactVersionSchema>[]>;
  findByProjectAndType(projectId: string, artifactType: string): Promise<z.infer<typeof ArtifactSchema>[]>;
}

export interface IRunRepository {
  findById(id: string): Promise<z.infer<typeof RunSchema> | null>;
  updateStatus(id: string, status: z.infer<typeof RunSchema>['status'], cursor?: string): Promise<void>;
  getSteps(runId: string): Promise<z.infer<typeof RunStepSchema>[]>;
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