import { v4 as uuidv4 } from 'uuid';
import { Run, RunStep } from '../models';
import { ILogger } from '../ports';
import { RunMachine } from './run-machine';
import { StepMachine } from './step-machine';

export class RewindManager {
  constructor(
    private runMachine: RunMachine,
    private stepMachine: StepMachine,
    private logger: ILogger
  ) {}

  async rewindToStep(
    run: Run,
    steps: RunStep[],
    targetStepId: string,
    feedback?: string
  ): Promise<{ run: Run; steps: RunStep[] }> {
    this.logger.info('Rewinding to step', { runId: run.id, targetStepId });

    // Find target step
    const targetStep = steps.find(s => s.stepDefId === targetStepId);
    if (!targetStep) {
      throw new Error(`Target step "${targetStepId}" not found`);
    }

    // Find target step sequence number
    const targetSeq = targetStep.seq;

    // Reset all steps with seq >= targetSeq. Prior outputs stay preserved:
    // every accepted output was already written to artifact_versions, and
    // no version row is ever deleted (§6.4).
    const stepsToReset = steps.filter(s => s.seq >= targetSeq);
    for (const step of stepsToReset) {
      step.status = 'pending';
      step.output = null;
      step.startedAt = null;
      step.completedAt = null;
    }

    // If feedback provided, add to target step's input
    if (feedback) {
      targetStep.input = {
        ...targetStep.input,
        user_feedback: feedback,
      };
    }

    // Move run cursor to target step
    run.cursorStepId = targetStepId;
    run.status = 'executing';
    run.updatedAt = new Date();

    this.logger.info('Rewind completed', {
      runId: run.id,
      targetStepId,
      stepsReset: stepsToReset.length,
    });

    return { run, steps };
  }

  async branchAndRewind(
    run: Run,
    steps: RunStep[],
    branchPoint: string,
    targetStepId: string
  ): Promise<{ run: Run; steps: RunStep[]; branchId: string }> {
    this.logger.info('Branching and rewinding', {
      runId: run.id,
      branchPoint,
      targetStepId,
    });

    // Branch IDs are uuids (ArtifactVersionSchema.branchId requires it).
    // The engine persists the branch row and stamps subsequent artifact
    // versions with this ID, which is what forks the version history.
    const branchId = uuidv4();

    // Rewind to target step
    const { run: updatedRun, steps: updatedSteps } = await this.rewindToStep(
      run,
      steps,
      targetStepId
    );

    this.logger.info('Branch and rewind completed', {
      runId: run.id,
      branchId,
      targetStepId,
    });

    return { run: updatedRun, steps: updatedSteps, branchId };
  }
}