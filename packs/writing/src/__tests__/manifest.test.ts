import { describe, it, expect } from 'vitest';
import {
  PackRegistry,
  validateWorkflow,
  IPackRegistryStore,
  PackManifest,
  ILogger,
} from '@project-babel/core';
import { writingPackManifest } from '../manifest';

const silentLogger: ILogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

class InMemoryPackStore implements IPackRegistryStore {
  private packs = new Map<string, PackManifest>();

  async save(manifest: PackManifest): Promise<void> {
    this.packs.set(manifest.packId, manifest);
  }
  async findByPackId(packId: string): Promise<PackManifest | null> {
    return this.packs.get(packId) ?? null;
  }
  async setEnabled(): Promise<void> {}
  async listEnabled(): Promise<PackManifest[]> {
    return [...this.packs.values()];
  }
  async delete(packId: string): Promise<void> {
    this.packs.delete(packId);
  }
}

describe('writing pack manifest', () => {
  it('every workflow passes the strict core validator', () => {
    for (const workflow of writingPackManifest.workflows) {
      const result = validateWorkflow(workflow);
      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    }
  });

  it('registers successfully through PackRegistry', async () => {
    const registry = new PackRegistry(new InMemoryPackStore(), silentLogger);
    const result = await registry.register(writingPackManifest);
    expect(result.errors).toEqual([]);
    expect(result.success).toBe(true);
  });

  it('re-registration at the same version is idempotent', async () => {
    const registry = new PackRegistry(new InMemoryPackStore(), silentLogger);
    await registry.register(writingPackManifest);
    const again = await registry.register(writingPackManifest);
    expect(again.success).toBe(true);
    expect(again.errors).toEqual([]);
  });

  it('version upgrade is accepted', async () => {
    const store = new InMemoryPackStore();
    const registry = new PackRegistry(store, silentLogger);
    await registry.register(writingPackManifest);
    const upgraded = { ...writingPackManifest, version: '1.0.1' };
    const result = await registry.register(upgraded);
    expect(result.success).toBe(true);
    const stored = await store.findByPackId('writing');
    expect(stored?.version).toBe('1.0.1');
  });

  it('rejects a workflow step referencing an undefined role', async () => {
    const registry = new PackRegistry(new InMemoryPackStore(), silentLogger);
    const broken: PackManifest = JSON.parse(JSON.stringify(writingPackManifest));
    broken.workflows[0].steps[0].roleId = 'writing.ghost';
    const result = await registry.register(broken);
    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes('writing.ghost'))).toBe(true);
  });

  it('rejects an auto step with a backward edge (Rule 3)', async () => {
    const registry = new PackRegistry(new InMemoryPackStore(), silentLogger);
    const broken: PackManifest = JSON.parse(JSON.stringify(writingPackManifest));
    const research = broken.workflows[0].steps.find((s) => s.id === 'research')!;
    research.next.push({ condition: 'rework', targetStepId: 'plan', edgeType: 'rework' });
    const result = await registry.register(broken);
    expect(result.success).toBe(false);
  });

  it('manifest roles and workflow role references stay in sync', () => {
    const roleIds = new Set(writingPackManifest.roles.map((r) => r.id));
    for (const workflow of writingPackManifest.workflows) {
      for (const step of workflow.steps) {
        if (step.roleId !== '__user__') {
          expect(roleIds.has(step.roleId), `role ${step.roleId} missing`).toBe(true);
        }
      }
    }
  });
});
