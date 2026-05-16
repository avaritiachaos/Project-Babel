import { z } from 'zod';

export const ArtifactSchema = z.object({
  id:             z.string().uuid(),
  projectId:      z.string().uuid(),
  artifactType:   z.string(),          // namespaced: "writing.draft"
  currentVersion: z.number().int().positive(),
  createdAt:      z.coerce.date(),
});

export type Artifact = z.infer<typeof ArtifactSchema>;

export const ArtifactVersionSchema = z.object({
  id:         z.string().uuid(),
  artifactId: z.string().uuid(),
  version:    z.number().int().positive(),
  content:    z.string(),
  metadata:   z.record(z.unknown()),
  roleId:     z.string().nullable(),   // which role produced this
  runId:      z.string().uuid().nullable(),
  stepId:     z.string().uuid().nullable(),
  branchId:   z.string().uuid().nullable(), // null = main branch
  createdAt:  z.coerce.date(),
});

export type ArtifactVersion = z.infer<typeof ArtifactVersionSchema>;
