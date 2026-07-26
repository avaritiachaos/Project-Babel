import { RunStep, RunStepStatus, WorkflowStep } from '../models';
import { ILogger } from '../ports';

/**
 * Step-level FSM (whitepaper §6.7).
 *
 *   pending ──dispatch──► dispatching ──execute──► executing
 *   rework ──dispatch──► dispatching (re-dispatch after rejection)
 *   executing ──complete──► step_done ──┬─(gated step)──► awaiting_confirm
 *                                       └─(auto step)───► accepted
 *   pending ──awaitInput──► awaiting_confirm   (human_input steps skip the LLM)
 *   awaiting_confirm ──approve──► accepted
 *   awaiting_confirm ──reject───► rejected ──rework──► rework
 *   pending ──skip──► skipped
 *   any non-terminal ──fail──► failed
 *
 * Terminal statuses: accepted, failed, skipped, branched.
 */
const TERMINAL_STATUSES: RunStepStatus[] = ['accepted', 'failed', 'skipped', 'branched'];

/** Step types that pause at a human gate after producing output. */
const GATED_TYPES: WorkflowStep['type'][] = ['confirm', 'branch', 'human_input'];

export class StepMachine {
  constructor(private logger: ILogger) {}

  async dispatchStep(step: RunStep, workflowStep: WorkflowStep): Promise<RunStep> {
    this.logger.info('Dispatching step', { stepId: step.id, stepDefId: step.stepDefId });

    if (step.status !== 'pending' && step.status !== 'rework') {
      throw new Error(
        `Step must be in 'pending' or 'rework' status to dispatch, current: ${step.status}`
      );
    }

    if (step.status === 'rework') {
      step.attempt += 1;
    }
    step.status = 'dispatching';
    step.startedAt = new Date();

    this.logger.info('Step dispatched', { stepId: step.id, attempt: step.attempt });
    return step;
  }

  async executeStep(step: RunStep): Promise<RunStep> {
    this.logger.info('Executing step', { stepId: step.id });

    if (step.status !== 'dispatching') {
      throw new Error(`Step must be in 'dispatching' status to execute, current: ${step.status}`);
    }

    step.status = 'executing';

    this.logger.info('Step executing', { stepId: step.id });
    return step;
  }

  /**
   * Record the step's output. Passes through 'step_done', then resolves the
   * gate: gated steps (confirm | branch | human_input) park at
   * 'awaiting_confirm'; auto steps are accepted immediately.
   */
  async completeStep(
    step: RunStep,
    output: Record<string, unknown>,
    workflowStep: WorkflowStep
  ): Promise<RunStep> {
    this.logger.info('Completing step', { stepId: step.id, stepType: workflowStep.type });

    if (step.status !== 'executing') {
      throw new Error(`Step must be in 'executing' status to complete, current: ${step.status}`);
    }

    step.status = 'step_done';
    step.output = output;
    step.completedAt = new Date();

    if (GATED_TYPES.includes(workflowStep.type)) {
      step.status = 'awaiting_confirm';
      this.logger.info('Step awaiting confirmation', { stepId: step.id });
    } else {
      step.status = 'accepted';
      this.logger.info('Step auto-accepted', { stepId: step.id });
    }

    return step;
  }

  /**
   * Park a human_input step at the gate without dispatching an LLM:
   * the user's submission becomes the step output on approve.
   */
  async awaitInput(step: RunStep): Promise<RunStep> {
    this.logger.info('Awaiting human input', { stepId: step.id });

    if (step.status !== 'pending' && step.status !== 'rework') {
      throw new Error(
        `Step must be in 'pending' or 'rework' status to await input, current: ${step.status}`
      );
    }

    if (step.status === 'rework') {
      step.attempt += 1;
    }
    step.status = 'awaiting_confirm';
    step.startedAt = step.startedAt ?? new Date();

    return step;
  }

  async approveStep(step: RunStep, output?: Record<string, unknown>): Promise<RunStep> {
    this.logger.info('Approving step', { stepId: step.id });

    if (step.status !== 'awaiting_confirm') {
      throw new Error(
        `Step must be in 'awaiting_confirm' status to approve, current: ${step.status}`
      );
    }

    step.status = 'accepted';
    if (output !== undefined) {
      step.output = output;
    }
    step.completedAt = step.completedAt ?? new Date();

    this.logger.info('Step approved', { stepId: step.id });
    return step;
  }

  async rejectStep(step: RunStep, feedback: string): Promise<RunStep> {
    this.logger.info('Rejecting step', { stepId: step.id, feedback });

    if (step.status !== 'awaiting_confirm') {
      throw new Error(
        `Step must be in 'awaiting_confirm' status to reject, current: ${step.status}`
      );
    }

    step.status = 'rejected';
    step.input = { ...step.input, user_feedback: feedback };

    this.logger.info('Step rejected', { stepId: step.id });
    return step;
  }

  async reworkStep(step: RunStep): Promise<RunStep> {
    this.logger.info('Reworking step', { stepId: step.id });

    if (step.status !== 'rejected') {
      throw new Error(`Step must be in 'rejected' status to rework, current: ${step.status}`);
    }

    step.status = 'rework';
    step.output = null;
    step.completedAt = null;

    this.logger.info('Step reworking', { stepId: step.id });
    return step;
  }

  async failStep(step: RunStep, error: string): Promise<RunStep> {
    if (TERMINAL_STATUSES.includes(step.status)) {
      throw new Error(`Cannot fail step in terminal status '${step.status}'`);
    }

    this.logger.error('Step failed', { stepId: step.id, error });
    step.status = 'failed';
    step.completedAt = new Date();

    return step;
  }

  async skipStep(step: RunStep): Promise<RunStep> {
    this.logger.info('Skipping step', { stepId: step.id });

    if (step.status !== 'pending') {
      throw new Error(`Step must be in 'pending' status to skip, current: ${step.status}`);
    }

    step.status = 'skipped';
    step.completedAt = new Date();

    this.logger.info('Step skipped', { stepId: step.id });
    return step;
  }
}
