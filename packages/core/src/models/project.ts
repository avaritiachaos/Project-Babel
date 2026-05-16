import { z } from 'zod';

export const ProjectSchema = z.object({
  id:             z.string().uuid(),
  name:           z.string().min(1),
  primaryPackId:  z.string(),              // the main Pack for this project
  enabledPackIds: z.array(z.string()),     // [primaryPackId, ...auxiliaryPackIds]
  config:         z.record(z.unknown()),   // pack-specific config (opaque to Core)
  createdAt:      z.coerce.date(),
  updatedAt:      z.coerce.date(),
});

export type Project = z.infer<typeof ProjectSchema>;

// Invariant: enabledPackIds[0] === primaryPackId always
// First version UI only allows enabledPackIds.length === 1
