import { Workflow } from '@project-babel/core';

export const continuationWorkflow: Workflow = {
  id: 'writing.continuation',
  packId: 'writing',
  name: 'Continuation Workflow',
  entryStepId: 'plan',
  steps: [
    {
      id: 'plan',
      roleId: 'writing.orchestrator',
      name: 'Generate Plan',
      type: 'confirm',
      inputMappings: [{ source: 'user_input', ref: 'request', optional: false }],
      outputArtifactType: 'writing.plan',
      next: [
        { condition: 'approved', targetStepId: 'research', edgeType: 'forward' },
        { condition: 'rejected', targetStepId: 'plan', edgeType: 'rework' },
      ],
    },
    {
      id: 'research',
      roleId: 'writing.canon_researcher',
      name: 'Canon Research',
      type: 'auto',
      inputMappings: [
        { source: 'artifact', ref: 'writing.plan', optional: false },
        { source: 'source', ref: '*', optional: false },
      ],
      outputArtifactType: 'writing.canon_evidence',
      next: [{ targetStepId: 'character', edgeType: 'forward' }],
    },
    {
      id: 'character',
      roleId: 'writing.character_keeper',
      name: 'Character Analysis',
      type: 'auto',
      inputMappings: [
        { source: 'artifact', ref: 'writing.canon_evidence', optional: false },
        { source: 'artifact', ref: 'writing.character_sheet', optional: true },
      ],
      outputArtifactType: 'writing.character_sheet',
      next: [{ targetStepId: 'brief', edgeType: 'forward' }],
    },
    {
      id: 'brief',
      roleId: 'writing.orchestrator',
      name: 'Generate Task Brief',
      type: 'confirm',
      inputMappings: [
        { source: 'artifact', ref: 'writing.plan', optional: false },
        { source: 'artifact', ref: 'writing.canon_evidence', optional: false },
        { source: 'artifact', ref: 'writing.character_sheet', optional: false },
      ],
      outputArtifactType: 'writing.task_brief',
      next: [
        { condition: 'approved', targetStepId: 'write', edgeType: 'forward' },
        { condition: 'rejected', targetStepId: 'brief', edgeType: 'rework' },
      ],
    },
    {
      id: 'write',
      roleId: 'writing.writer',
      name: 'Generate Draft',
      type: 'auto',
      inputMappings: [
        { source: 'artifact', ref: 'writing.task_brief', optional: false },
        { source: 'artifact', ref: 'writing.canon_evidence', optional: false },
        { source: 'artifact', ref: 'writing.character_sheet', optional: false },
        { source: 'artifact', ref: 'writing.revision_brief', optional: true },
      ],
      outputArtifactType: 'writing.draft',
      next: [{ targetStepId: 'critique', edgeType: 'forward' }],
    },
    {
      id: 'critique',
      roleId: 'writing.critic',
      name: 'Critique Review',
      type: 'branch',
      inputMappings: [
        { source: 'artifact', ref: 'writing.draft', optional: false },
        { source: 'artifact', ref: 'writing.canon_evidence', optional: false },
        { source: 'artifact', ref: 'writing.character_sheet', optional: false },
        { source: 'artifact', ref: 'writing.task_brief', optional: false },
      ],
      outputArtifactType: 'writing.critique',
      next: [
        { condition: 'approved', targetStepId: null, edgeType: 'terminal' },
        { condition: 'rejected', targetStepId: 'revision_gate', edgeType: 'rework' },
        { condition: 'rewind_plan', targetStepId: 'plan', edgeType: 'rework' },
      ],
    },
    {
      id: 'revision_gate',
      roleId: '__user__',
      name: 'Revision Brief',
      type: 'human_input',
      inputMappings: [
        { source: 'artifact', ref: 'writing.critique', optional: false },
      ],
      outputArtifactType: 'writing.revision_brief',
      next: [
        { condition: 'submitted', targetStepId: 'write', edgeType: 'rework' },
      ],
    },
  ],
};