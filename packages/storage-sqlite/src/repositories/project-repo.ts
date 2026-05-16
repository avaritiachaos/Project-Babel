import { eq } from 'drizzle-orm';
import { Database } from '../db';
import { projects } from '../schema';
import { IProjectRepository } from '@project-babel/core';
import { Project } from '@project-babel/core';

export class ProjectRepository implements IProjectRepository {
  constructor(private db: Database) {}

  async findById(id: string): Promise<Project | null> {
    const result = this.db.select().from(projects).where(eq(projects.id, id)).get();
    return result ? this.mapToProject(result) : null;
  }

  async create(project: Project): Promise<void> {
    this.db.insert(projects).values({
      id: project.id,
      name: project.name,
      primaryPackId: project.primaryPackId,
      enabledPackIds: JSON.stringify(project.enabledPackIds),
      config: JSON.stringify(project.config),
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    }).run();
  }

  async update(id: string, patch: Partial<Project>): Promise<void> {
    const updateData: Record<string, unknown> = {};
    if (patch.name !== undefined) updateData.name = patch.name;
    if (patch.primaryPackId !== undefined) updateData.primaryPackId = patch.primaryPackId;
    if (patch.enabledPackIds !== undefined) updateData.enabledPackIds = JSON.stringify(patch.enabledPackIds);
    if (patch.config !== undefined) updateData.config = JSON.stringify(patch.config);
    updateData.updatedAt = new Date().toISOString();

    this.db.update(projects).set(updateData).where(eq(projects.id, id)).run();
  }

  async list(filter?: { packIds?: string[] }): Promise<Project[]> {
    let query = this.db.select().from(projects);
    
    if (filter?.packIds) {
      // This is a simplified filter - in reality, you'd need to parse JSON
      // and check if any of the filter packIds are in enabledPackIds
      // For now, we'll just return all projects
    }
    
    const results = query.all();
    return results.map(this.mapToProject);
  }

  private mapToProject(row: any): Project {
    return {
      id: row.id,
      name: row.name,
      primaryPackId: row.primaryPackId,
      enabledPackIds: JSON.parse(row.enabledPackIds),
      config: JSON.parse(row.config || '{}'),
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }
}