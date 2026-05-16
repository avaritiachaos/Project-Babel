import { RunStep, RunStepStatusEnum, WorkflowStep } from '../models';
import { ILogger } from '../ports';

export class StepMachine {
  constructor(private logger: ILogger) {}

  async dispatchStep(step: RunStep, workflowStep: WorkflowStep): Promise<RunStep> {
    this.logger.info('Dispatching step', { stepId: step.id, stepDefId: step.stepDefId });
    
    // Validate step is in pending status
    if (step.status !== 'pending') {
      throw new Error(`Step must be in 'pending' status to dispatch, current: ${step.status}`);
    }

    // Update step status to dispatching
    step.status = 'dispatching';
    step.startedAt = new Date();

    this.logger.info('Step dispatched', { stepId: step.id });
    return step;
  }

  async executeStep(step: RunStep): Promise<RunStep> {
    this.logger.info('Executing step', { stepId: step.id });
    
    // Validate step is in dispatching status
    if (step.status !== 'dispatching') {
      throw new Error(`Step must be in 'dispatching' status to execute, current: ${step.status}`);
    }

    // Update step status to executing
    step.status = 'executing';

    this.logger.info('Step executing', { stepId: step.id });
    return step;
  }

  async completeStep(step: RunStep, output: Record<string, unknown>): Promise<RunStep> {
    this.logger.info('Completing step', { stepId: step.id });
    
    // Validate step is in executing status
    if (step.status !== 'executing') {
      throw new Error(`Step must be in 'executing' status to complete, current: ${step.status}`);
    }

    // Update step status to step_done
    step.status = 'step_done';
    step.output = output;
    step.completedAt = new Date();

    this.logger.info('Step completed', { stepId: step.id });
    return step;
  }

  async approveStep(step: RunStep): Promise<RunStep> {
    this.logger.info('Approving step', { stepId: step.id });
    
    // Validate step is in awaiting_confirm status
    if (step.status !== 'awaiting_confirm') {
      throw new Error(`Step must be in 'awaiting_confirm' status to approve, current: ${step.status}`);
    }

    // Update step status to accepted
    step.status = 'accepted';

    this.logger.info('Step approved', { stepId: step.id });
    return step;
  }

  async rejectStep(step: RunStep, feedback: string): Promise<RunStep> {
    this.logger.info('Rejecting step', { stepId: step.id, feedback });
    
    // Validate step is in awaiting_confirm status
    if (step.status !== 'awaiting_confirm') {
      throw new Error(`Step must be in 'awaiting_confirm' status to reject, current: ${step.status}`);
    }

    // Update step status to rejected
    step.status = 'rejected';

    this.logger.info('Step rejected', { stepId: step.id });
    return step;
  }

  async reworkStep(step: RunStep): Promise<RunStep> {
    this.logger.info('Reworking step', { stepId: step.id });
    
    // Validate step is in rejected status
    if (step.status !== 'rejected') {
      throw new Error(`Step must be in 'rejected' status to rework, current: ${step.status}`);
    }

    // Update step status to rework
    step.status = 'rework';

    this.logger.info('Step reworking', { stepId: step.id });
    return step;
  }

  async failStep(step: RunStep, error: string): Promise<RunStep> {
    this.logger.error('Step failed', { stepId: step.id, error });
    
    // Update step status to failed
    step.status = 'failed';

    return step;
  }

  async skipStep(step: RunStep): Promise<RunStep> {
    this.logger.info('Skipping step', { stepId: step.id });
    
    // Update step status to skipped
    step.status = 'skipped';
    step.completedAt = new Date();

    this.logger.info('Step skipped', { stepId: step.id });
    return step;
  }
}