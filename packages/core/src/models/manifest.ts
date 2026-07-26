import { z } from 'zod';
import { RoleConfigSchema } from './role';
import { WorkflowSchema } from './workflow';

export const ArtifactTypeDefSchema = z.object({
  // enforced namespace: "<packId>.<typeName>", packId charset matches PackManifestSchema.packId
  id:          z.string().regex(/^[a-z][a-z0-9_-]*\.\w+$/),
  name:        z.string(),
  contentSchema: z.any(),  // Zod schema for artifact content validation
});

export const PackManifestSchema = z.object({
  packId:        z.string().regex(/^[a-z][a-z0-9_-]*$/),
  name:          z.string(),
  version:       z.string(),
  description:   z.string(),
  roles:         z.array(RoleConfigSchema),
  artifactTypes: z.array(ArtifactTypeDefSchema),
  workflows:     z.array(WorkflowSchema),
  toolBindings:  z.array(z.object({
    toolId: z.string(),
    config: z.record(z.unknown()).optional(),
  })),
});

export type PackManifest = z.infer<typeof PackManifestSchema>;
export type ArtifactTypeDef = z.infer<typeof ArtifactTypeDefSchema>;