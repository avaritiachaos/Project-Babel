import { PackManifest, PackManifestSchema } from '../models';
import { IPackRegistryStore } from '../ports';
import { ILogger } from '../ports';

export class PackRegistry {
  constructor(
    private store: IPackRegistryStore,
    private logger: ILogger
  ) {}

  async register(manifest: PackManifest): Promise<{ success: boolean; errors: string[] }> {
    const errors: string[] = [];

    // 1. Schema validation
    const result = PackManifestSchema.safeParse(manifest);
    if (!result.success) {
      errors.push(...result.error.errors.map(e => e.message));
      return { success: false, errors };
    }

    // 2. Namespace check
    const namespaceErrors = this.validateNamespace(manifest);
    if (namespaceErrors.length > 0) {
      errors.push(...namespaceErrors);
    }

    // 3. Collision check
    const collisionErrors = await this.validateCollisions(manifest);
    if (collisionErrors.length > 0) {
      errors.push(...collisionErrors);
    }

    // 4. Workflow DAG validation
    const dagErrors = this.validateWorkflows(manifest);
    if (dagErrors.length > 0) {
      errors.push(...dagErrors);
    }

    if (errors.length > 0) {
      this.logger.warn('Pack registration failed', { packId: manifest.packId, errors });
      return { success: false, errors };
    }

    // Save to registry
    await this.store.save(manifest);
    this.logger.info('Pack registered successfully', { packId: manifest.packId });

    return { success: true, errors: [] };
  }

  async getPack(packId: string): Promise<PackManifest | null> {
    return this.store.findByPackId(packId);
  }

  async listEnabledPacks(): Promise<PackManifest[]> {
    return this.store.listEnabled();
  }

  async setEnabled(packId: string, enabled: boolean): Promise<void> {
    await this.store.setEnabled(packId, enabled);
    this.logger.info('Pack enabled status changed', { packId, enabled });
  }

  private validateNamespace(manifest: PackManifest): string[] {
    const errors: string[] = [];
    const prefix = `${manifest.packId}.`;

    // Check roles
    for (const role of manifest.roles) {
      if (!role.id.startsWith(prefix)) {
        errors.push(`Role ID "${role.id}" must start with "${prefix}"`);
      }
    }

    // Check artifact types
    for (const artifactType of manifest.artifactTypes) {
      if (!artifactType.id.startsWith(prefix)) {
        errors.push(`Artifact type ID "${artifactType.id}" must start with "${prefix}"`);
      }
    }

    // Check workflows
    for (const workflow of manifest.workflows) {
      if (!workflow.id.startsWith(prefix)) {
        errors.push(`Workflow ID "${workflow.id}" must start with "${prefix}"`);
      }
    }

    return errors;
  }

  private async validateCollisions(manifest: PackManifest): Promise<string[]> {
    const errors: string[] = [];
    
    // Check if pack already exists
    const existing = await this.store.findByPackId(manifest.packId);
    if (existing) {
      errors.push(`Pack "${manifest.packId}" already exists`);
    }

    return errors;
  }

  private validateWorkflows(manifest: PackManifest): string[] {
    const errors: string[] = [];
    
    for (const workflow of manifest.workflows) {
      // Basic DAG validation
      const stepIds = new Set(workflow.steps.map(s => s.id));
      
      // Check entry step exists
      if (!stepIds.has(workflow.entryStepId)) {
        errors.push(`Workflow "${workflow.id}": entry step "${workflow.entryStepId}" not found`);
      }

      // Check all step references
      for (const step of workflow.steps) {
        for (const edge of step.next) {
          if (edge.targetStepId && !stepIds.has(edge.targetStepId)) {
            errors.push(`Workflow "${workflow.id}", step "${step.id}": target step "${edge.targetStepId}" not found`);
          }
        }
      }
    }

    return errors;
  }
}