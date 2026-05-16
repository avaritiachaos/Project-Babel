import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createDatabase } from '../../db';
import { ProjectRepository } from '../project-repo';
import { Project } from '@project-babel/core';

describe('ProjectRepository', () => {
  let db: ReturnType<typeof createDatabase>;
  let repo: ProjectRepository;

  beforeEach(() => {
    db = createDatabase(':memory:');
    db.sqlite.exec(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        primary_pack_id TEXT NOT NULL,
        enabled_pack_ids TEXT NOT NULL,
        config TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    repo = new ProjectRepository(db.db);
  });

  afterEach(() => {
    db.sqlite.close();
  });

  it('should create and retrieve a project', async () => {
    const project: Project = {
      id: 'test-project-1',
      name: 'Test Project',
      primaryPackId: 'writing',
      enabledPackIds: ['writing'],
      config: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await repo.create(project);
    const retrieved = await repo.findById('test-project-1');

    expect(retrieved).not.toBeNull();
    expect(retrieved?.id).toBe('test-project-1');
    expect(retrieved?.name).toBe('Test Project');
    expect(retrieved?.primaryPackId).toBe('writing');
    expect(retrieved?.enabledPackIds).toEqual(['writing']);
  });

  it('should return null for non-existent project', async () => {
    const retrieved = await repo.findById('non-existent');
    expect(retrieved).toBeNull();
  });

  it('should update a project', async () => {
    const project: Project = {
      id: 'test-project-1',
      name: 'Test Project',
      primaryPackId: 'writing',
      enabledPackIds: ['writing'],
      config: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await repo.create(project);
    await repo.update('test-project-1', { name: 'Updated Project' });

    const retrieved = await repo.findById('test-project-1');
    expect(retrieved?.name).toBe('Updated Project');
  });

  it('should list all projects', async () => {
    const project1: Project = {
      id: 'test-project-1',
      name: 'Test Project 1',
      primaryPackId: 'writing',
      enabledPackIds: ['writing'],
      config: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const project2: Project = {
      id: 'test-project-2',
      name: 'Test Project 2',
      primaryPackId: 'writing',
      enabledPackIds: ['writing'],
      config: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await repo.create(project1);
    await repo.create(project2);

    const projects = await repo.list();
    expect(projects).toHaveLength(2);
  });
});
