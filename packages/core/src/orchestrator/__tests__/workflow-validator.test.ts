import { describe, it, expect } from 'vitest';
import { validateWorkflow } from '../workflow-validator';
import { Workflow } from '../../models';

describe('Workflow Validator', () => {
  it('should validate a simple workflow', () => {
    const workflow: Workflow = {
      id: 'test.workflow',
      packId: 'test',
      name: 'Test Workflow',
      entryStepId: 'step1',
      steps: [
        {
          id: 'step1',
          roleId: 'test.role',
          name: 'Step 1',
          type: 'auto',
          inputMappings: [],
          outputArtifactType: 'test.output',
          next: [{ targetStepId: 'step2', edgeType: 'forward' }],
        },
        {
          id: 'step2',
          roleId: 'test.role',
          name: 'Step 2',
          type: 'auto',
          inputMappings: [],
          outputArtifactType: null,
          next: [{ targetStepId: null, edgeType: 'terminal' }],
        },
      ],
    };

    const result = validateWorkflow(workflow);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should detect missing entry step', () => {
    const workflow: Workflow = {
      id: 'test.workflow',
      packId: 'test',
      name: 'Test Workflow',
      entryStepId: 'missing',
      steps: [
        {
          id: 'step1',
          roleId: 'test.role',
          name: 'Step 1',
          type: 'auto',
          inputMappings: [],
          outputArtifactType: null,
          next: [{ targetStepId: null, edgeType: 'terminal' }],
        },
      ],
    };

    const result = validateWorkflow(workflow);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Entry step "missing" not found in workflow steps');
  });

  it('should detect unreachable steps', () => {
    const workflow: Workflow = {
      id: 'test.workflow',
      packId: 'test',
      name: 'Test Workflow',
      entryStepId: 'step1',
      steps: [
        {
          id: 'step1',
          roleId: 'test.role',
          name: 'Step 1',
          type: 'auto',
          inputMappings: [],
          outputArtifactType: null,
          next: [{ targetStepId: null, edgeType: 'terminal' }],
        },
        {
          id: 'step2',
          roleId: 'test.role',
          name: 'Step 2',
          type: 'auto',
          inputMappings: [],
          outputArtifactType: null,
          next: [{ targetStepId: null, edgeType: 'terminal' }],
        },
      ],
    };

    const result = validateWorkflow(workflow);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Step "step2" is unreachable via forward edges from entry');
  });

  it('should validate rework edges', () => {
    const workflow: Workflow = {
      id: 'test.workflow',
      packId: 'test',
      name: 'Test Workflow',
      entryStepId: 'step1',
      steps: [
        {
          id: 'step1',
          roleId: 'test.role',
          name: 'Step 1',
          type: 'confirm',
          inputMappings: [],
          outputArtifactType: 'test.output',
          next: [
            { condition: 'approved', targetStepId: 'step2', edgeType: 'forward' },
            { condition: 'rejected', targetStepId: 'step1', edgeType: 'rework' },
          ],
        },
        {
          id: 'step2',
          roleId: 'test.role',
          name: 'Step 2',
          type: 'auto',
          inputMappings: [],
          outputArtifactType: null,
          next: [{ targetStepId: null, edgeType: 'terminal' }],
        },
      ],
    };

    const result = validateWorkflow(workflow);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should reject backward edges from auto steps', () => {
    const workflow: Workflow = {
      id: 'test.workflow',
      packId: 'test',
      name: 'Test Workflow',
      entryStepId: 'step1',
      steps: [
        {
          id: 'step1',
          roleId: 'test.role',
          name: 'Step 1',
          type: 'auto',
          inputMappings: [],
          outputArtifactType: 'test.output',
          next: [
            { condition: 'approved', targetStepId: 'step2', edgeType: 'forward' },
            { condition: 'rejected', targetStepId: 'step1', edgeType: 'rework' },
          ],
        },
        {
          id: 'step2',
          roleId: 'test.role',
          name: 'Step 2',
          type: 'auto',
          inputMappings: [],
          outputArtifactType: null,
          next: [{ targetStepId: null, edgeType: 'terminal' }],
        },
      ],
    };

    const result = validateWorkflow(workflow);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Step "step1" (type=auto): auto step cannot have backward edge to "step1"');
  });
});