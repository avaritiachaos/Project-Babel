import { PackManifest, PackManifestSchema } from '../models';
import { IPackRegistryStore } from '../ports';
import { ILogger } from '../ports';
import { validateWorkflow } from '../orchestrator/workflow-validator';

/**
 * Role IDs that workflows may reference without the pack defining them.
 * '__user__' marks human_input steps executed by the user, not an LLM role.
 */
export const RESERVED_ROLE_IDS = ['__user__'];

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
    errors.push(...this.validateNamespace(manifest));

    // 3. Role reference check
    errors.push(...this.validateRoleReferences(manifest));

    // 4. Workflow validation — the same strict rules (Patch 3) used everywhere
    for (const workflow of manifest.workflows) {
      const validation = validateWorkflow(workflow);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => `Workflow "${workflow.id}": ${e}`));
      }
    }

    if (errors.length > 0) {
      this.logger.warn('Pack registration failed', { packId: manifest.packId, errors });
      return { success: false, errors };
    }

    // Idempotent re-registration / upgrade
    const existing = await this.store.findByPackId(manifest.packId);
    if (existing && existing.version === manifest.version) {
      this.logger.info('Pack already registered at this version', {
        packId: manifest.packId,
        version: manifest.version,
      });
      return { success: true, errors: [] };
    }

    await this.store.save(manifest);
    this.logger.info(existing ? 'Pack upgraded' : 'Pack registered successfully', {
      packId: manifest.packId,
      version: manifest.version,
      previousVersion: existing?.version,
    });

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

  /** Every workflow step must reference a role the pack defines (or a reserved role). */
  private validateRoleReferences(manifest: PackManifest): string[] {
    const errors: string[] = [];
    const roleIds = new Set(manifest.roles.map(r => r.id));

    for (const workflow of manifest.workflows) {
      for (const step of workflow.steps) {
        if (!roleIds.has(step.roleId) && !RESERVED_ROLE_IDS.includes(step.roleId)) {
          errors.push(
            `Workflow "${workflow.id}", step "${step.id}": role "${step.roleId}" is not defined in this pack`
          );
        }
      }
    }

    return errors;
  }
}
