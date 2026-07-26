import { Run, RunStatusEnum, RunStep, RunStepStatusEnum } from '../models';
import { ILogger } from '../ports';

export class RunMachine {
  constructor(private logger: ILogger) {}

  async startRun(run: Run): Promise<Run> {
    this.logger.info('Starting run', { runId: run.id });
    
    // Validate run is in created status
    if (run.status !== 'created') {
      throw new Error(`Run must be in 'created' status to start, current: ${run.status}`);
    }

    // Update run status to executing
    run.status = 'executing';
    run.updatedAt = new Date();

    this.logger.info('Run started', { runId: run.id });
    return run;
  }

  async advanceStep(run: Run, currentStep: RunStep, nextStepId: string | null): Promise<Run> {
    this.logger.info('Advancing step', { runId: run.id, from: currentStep.stepDefId, to: nextStepId });

    // If next step is null, run is completed
    if (nextStepId === null) {
      run.status = 'completed';
      run.updatedAt = new Date();
      this.logger.info('Run completed', { runId: run.id });
      return run;
    }

    // Update cursor to next step
    run.cursorStepId = nextStepId;
    run.updatedAt = new Date();

    return run;
  }

  async suspendRun(run: Run): Promise<Run> {
    this.logger.info('Suspending run', { runId: run.id });

    if (run.status !== 'executing') {
      throw new Error(`Run must be in 'executing' status to suspend, current: ${run.status}`);
    }

    run.status = 'suspended';
    run.updatedAt = new Date();

    this.logger.info('Run suspended', { runId: run.id });
    return run;
  }

  async resumeRun(run: Run): Promise<Run> {
    this.logger.info('Resuming run', { runId: run.id });
    
    if (run.status !== 'suspended') {
      throw new Error(`Run must be in 'suspended' status to resume, current: ${run.status}`);
    }

    run.status = 'executing';
    run.updatedAt = new Date();

    this.logger.info('Run resumed', { runId: run.id });
    return run;
  }

  async failRun(run: Run, error: string): Promise<Run> {
    this.logger.error('Run failed', { runId: run.id, error });
    
    run.status = 'failed';
    run.updatedAt = new Date();

    return run;
  }

  async rewindRun(run: Run, targetStepId: string): Promise<Run> {
    this.logger.info('Rewinding run', { runId: run.id, to: targetStepId });
    
    // Update cursor to target step
    run.cursorStepId = targetStepId;
    run.status = 'executing';
    run.updatedAt = new Date();

    this.logger.info('Run rewound', { runId: run.id, to: targetStepId });
    return run;
  }
}