import { Workflow, WorkflowStep, EdgeType } from '../models';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateWorkflow(workflow: Workflow): ValidationResult {
  const errors: string[] = [];
  const stepIndex = new Map<string, WorkflowStep>(workflow.steps.map((s: WorkflowStep) => [s.id, s]));
  const seqIndex = new Map<string, number>(workflow.steps.map((s: WorkflowStep, i: number) => [s.id, i]));

  // Rule 1: Check all step refs resolve
  for (const step of workflow.steps) {
    for (const edge of step.next) {
      if (edge.targetStepId === null) continue; // terminal: OK

      const targetSeq = seqIndex.get(edge.targetStepId);
      if (targetSeq === undefined) {
        errors.push(`Step "${step.id}": edge target "${edge.targetStepId}" not found`);
        continue;
      }

      const sourceSeq = seqIndex.get(step.id);
      if (sourceSeq === undefined) {
        errors.push(`Step "${step.id}" not found in sequence index`);
        continue;
      }
      const isBackward = targetSeq <= sourceSeq;

      if (isBackward) {
        // Rule 2: must be human-gated
        if (!['confirm', 'branch', 'human_input'].includes(step.type)) {
          errors.push(
            `Step "${step.id}" (type=${step.type}): backward edge to "${edge.targetStepId}" ` +
            `requires step type confirm|branch|human_input`
          );
        }
        // Rule 2b: must carry a rework-style condition. For human_input steps
        // the user's submission itself is the rework trigger (Patch 6:
        // revision_gate submits a revision brief back to the writer), so
        // 'submitted' is legal there.
        const isHumanSubmission = step.type === 'human_input' && edge.condition === 'submitted';
        const hasReworkCondition =
          !!edge.condition &&
          ['rejected', 'rework', 'rewind'].some((c) => edge.condition!.startsWith(c));
        if (!isHumanSubmission && !hasReworkCondition) {
          errors.push(
            `Step "${step.id}": backward edge must have a rejection/rework condition, got "${edge.condition}"`
          );
        }
      }
    }
  }

  // Rule 3: auto steps cannot have backward edges
  for (const step of workflow.steps) {
    if (step.type === 'auto') {
      for (const edge of step.next) {
        if (edge.targetStepId === null) continue;
        const targetSeq = seqIndex.get(edge.targetStepId)!;
        const sourceSeq = seqIndex.get(step.id)!;
        if (targetSeq <= sourceSeq) {
          errors.push(
            `Step "${step.id}" (type=auto): auto step cannot have backward edge to "${edge.targetStepId}"`
          );
        }
      }
    }
  }

  // Rule 4: forward-only reachability from entry
  const reachable = new Set<string>();
  const queue = [workflow.entryStepId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (reachable.has(current)) continue;
    reachable.add(current);
    const step = stepIndex.get(current);
    if (!step) continue;
    for (const edge of step.next) {
      if (edge.targetStepId === null) continue;
      const targetSeq = seqIndex.get(edge.targetStepId)!;
      const sourceSeq = seqIndex.get(current)!;
      if (targetSeq > sourceSeq) queue.push(edge.targetStepId); // forward only
    }
  }
  for (const step of workflow.steps) {
    if (!reachable.has(step.id)) {
      errors.push(`Step "${step.id}" is unreachable via forward edges from entry`);
    }
  }

  // Additional validation: entry step must exist
  if (!stepIndex.has(workflow.entryStepId)) {
    errors.push(`Entry step "${workflow.entryStepId}" not found in workflow steps`);
  }

  return { valid: errors.length === 0, errors };
}