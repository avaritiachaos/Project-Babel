import { and, asc, eq } from 'drizzle-orm';
import { Database } from '../db';
import { artifacts, artifactVersions } from '../schema';
import { IArtifactRepository } from '@project-babel/core';
import { Artifact, ArtifactVersion } from '@project-babel/core';

export class ArtifactRepository implements IArtifactRepository {
  constructor(private db: Database) {}

  async findById(id: string): Promise<Artifact | null> {
    const result = this.db.select().from(artifacts).where(eq(artifacts.id, id)).get();
    return result ? this.mapToArtifact(result) : null;
  }

  async create(artifact: Artifact): Promise<void> {
    this.db.insert(artifacts).values({
      id: artifact.id,
      projectId: artifact.projectId,
      artifactType: artifact.artifactType,
      currentVersion: artifact.currentVersion,
      createdAt: artifact.createdAt.toISOString(),
    }).run();
  }

  async getVersion(artifactId: string, version: number): Promise<ArtifactVersion | null> {
    const result = this.db.select()
      .from(artifactVersions)
      .where(and(eq(artifactVersions.artifactId, artifactId), eq(artifactVersions.version, version)))
      .get();
    return result ? this.mapToArtifactVersion(result) : null;
  }

  async createVersion(artifactId: string, version: ArtifactVersion): Promise<void> {
    // Insert version and move the current-version pointer atomically
    this.db.transaction((tx) => {
      tx.insert(artifactVersions).values({
        id: version.id,
        artifactId,
        version: version.version,
        content: version.content,
        metadata: JSON.stringify(version.metadata),
        roleId: version.roleId,
        runId: version.runId,
        stepId: version.stepId,
        branchId: version.branchId,
        createdAt: version.createdAt.toISOString(),
      }).run();

      tx.update(artifacts)
        .set({ currentVersion: version.version })
        .where(eq(artifacts.id, artifactId))
        .run();
    });
  }

  async rollbackVersion(artifactId: string, targetVersion: number): Promise<void> {
    this.db.update(artifacts)
      .set({ currentVersion: targetVersion })
      .where(eq(artifacts.id, artifactId))
      .run();
  }

  async getVersionHistory(artifactId: string): Promise<ArtifactVersion[]> {
    const results = this.db.select()
      .from(artifactVersions)
      .where(eq(artifactVersions.artifactId, artifactId))
      .orderBy(asc(artifactVersions.version))
      .all();

    return results.map(this.mapToArtifactVersion);
  }

  async findByProjectAndType(projectId: string, artifactType: string): Promise<Artifact[]> {
    const results = this.db.select()
      .from(artifacts)
      .where(eq(artifacts.projectId, projectId))
      .all();
    
    return results
      .filter(row => row.artifactType === artifactType)
      .map(this.mapToArtifact);
  }

  private mapToArtifact(row: any): Artifact {
    return {
      id: row.id,
      projectId: row.projectId,
      artifactType: row.artifactType,
      currentVersion: row.currentVersion,
      createdAt: new Date(row.createdAt),
    };
  }

  private mapToArtifactVersion(row: any): ArtifactVersion {
    return {
      id: row.id,
      artifactId: row.artifactId,
      version: row.version,
      content: row.content,
      metadata: JSON.parse(row.metadata || '{}'),
      roleId: row.roleId,
      runId: row.runId,
      stepId: row.stepId,
      branchId: row.branchId,
      createdAt: new Date(row.createdAt),
    };
  }
}