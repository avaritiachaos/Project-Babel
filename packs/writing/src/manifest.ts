import type { PackManifest } from '@project-babel/core';
import {
  orchestratorRole,
  canonResearcherRole,
  characterKeeperRole,
  writerRole,
  criticRole,
} from './roles';
import { continuationWorkflow } from './workflows';

// Single source of truth: roles live in roles/*.ts, workflows in workflows/*.ts.
export const writingPackManifest: PackManifest = {
  packId: 'writing',
  name: 'Writing Pack',
  version: '1.0.0',
  description: 'Literary creation: continuation, rewriting, character management',
  roles: [
    orchestratorRole,
    canonResearcherRole,
    characterKeeperRole,
    writerRole,
    criticRole,
  ],
  artifactTypes: [
    { id: 'writing.plan', name: 'Plan', contentSchema: {} },
    { id: 'writing.canon_evidence', name: 'Canon Evidence', contentSchema: {} },
    { id: 'writing.character_sheet', name: 'Character Sheet', contentSchema: {} },
    { id: 'writing.task_brief', name: 'Task Brief', contentSchema: {} },
    { id: 'writing.draft', name: 'Draft', contentSchema: {} },
    { id: 'writing.critique', name: 'Critique Report', contentSchema: {} },
    { id: 'writing.revision_brief', name: 'Revision Brief', contentSchema: {} },
  ],
  workflows: [continuationWorkflow],
  toolBindings: [
    { toolId: 'builtin.file_reader' },
    { toolId: 'builtin.chunk_retriever' },
    { toolId: 'builtin.text_search' },
  ],
};
