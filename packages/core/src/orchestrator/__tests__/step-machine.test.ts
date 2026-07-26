import { describe, it, expect, beforeEach } from 'vitest';
import { StepMachine } from '../step-machine';
import { RunStep, RunStepStatus, WorkflowStep } from '../../models';
import { ILogger } from '../../ports';

const silentLogger: ILogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

function makeStep(status: RunStepStatus = 'pending'): RunStep {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    runId: '22222222-2222-4222-8222-222222222222',
    stepDefId: 'plan',
    roleId: 'writing.orchestrator',
    status,
    seq: 0,
    input: null,
    output: null,
    contextPackId: null,
    attempt: 1,
    startedAt: null,
    completedAt: null,
  };
}

function makeWorkflowStep(type: WorkflowStep['type']): WorkflowStep {
  return {
    id: 'plan',
    roleId: 'writing.orchestrator',
    name: 'Plan',
    type,
    inputMappings: [],
    outputArtifactType: null,
    next: [],
  };
}

describe('StepMachine transitions', () => {
  let machine: StepMachine;

  beforeEach(() => {
    machine = new StepMachine(silentLogger);
  });

  describe('dispatch', () => {
    it('pending → dispatching', async () => {
      const step = await machine.dispatchStep(makeStep('pending'), makeWorkflowStep('auto'));
      expect(step.status).toBe('dispatching');
      expect(step.startedAt).not.toBeNull();
    });

    it('rework → dispatching increments attempt', async () => {
      const step = await machine.dispatchStep(makeStep('rework'), makeWorkflowStep('auto'));
      expect(step.status).toBe('dispatching');
      expect(step.attempt).toBe(2);
    });

    it.each(['executing', 'accepted', 'failed', 'awaiting_confirm'] as RunStepStatus[])(
      'rejects dispatch from %s',
      async (status) => {
        await expect(
          machine.dispatchStep(makeStep(status), makeWorkflowStep('auto'))
        ).rejects.toThrow();
      }
    );
  });

  describe('execute', () => {
    it('dispatching → executing', async () => {
      const step = await machine.executeStep(makeStep('dispatching'));
      expect(step.status).toBe('executing');
    });

    it('rejects execute from pending', async () => {
      await expect(machine.executeStep(makeStep('pending'))).rejects.toThrow();
    });
  });

  describe('complete', () => {
    it('auto step: executing → accepted', async () => {
      const step = await machine.completeStep(
        makeStep('executing'),
        { content: 'done' },
        makeWorkflowStep('auto')
      );
      expect(step.status).toBe('accepted');
      expect(step.output).toEqual({ content: 'done' });
      expect(step.completedAt).not.toBeNull();
    });

    it.each(['confirm', 'branch', 'human_input'] as WorkflowStep['type'][])(
      '%s step: executing → awaiting_confirm',
      async (type) => {
        const step = await machine.completeStep(
          makeStep('executing'),
          { content: 'draft' },
          makeWorkflowStep(type)
        );
        expect(step.status).toBe('awaiting_confirm');
      }
    );

    it('rejects complete from statuses other than executing', async () => {
      await expect(
        machine.completeStep(makeStep('pending'), {}, makeWorkflowStep('auto'))
      ).rejects.toThrow();
    });
  });

  describe('human gate', () => {
    it('awaitInput: pending → awaiting_confirm', async () => {
      const step = await machine.awaitInput(makeStep('pending'));
      expect(step.status).toBe('awaiting_confirm');
    });

    it('awaitInput: rework → awaiting_confirm increments attempt', async () => {
      const step = await machine.awaitInput(makeStep('rework'));
      expect(step.status).toBe('awaiting_confirm');
      expect(step.attempt).toBe(2);
    });

    it('approve: awaiting_confirm → accepted', async () => {
      const step = await machine.approveStep(makeStep('awaiting_confirm'));
      expect(step.status).toBe('accepted');
    });

    it('approve with output stores the payload (human_input submission)', async () => {
      const step = await machine.approveStep(makeStep('awaiting_confirm'), {
        content: 'user brief',
      });
      expect(step.output).toEqual({ content: 'user brief' });
    });

    it('reject: awaiting_confirm → rejected records feedback', async () => {
      const step = await machine.rejectStep(makeStep('awaiting_confirm'), 'tone is off');
      expect(step.status).toBe('rejected');
      expect(step.input).toMatchObject({ user_feedback: 'tone is off' });
    });

    it('rework: rejected → rework clears output', async () => {
      const rejected = makeStep('rejected');
      rejected.output = { content: 'old' };
      const step = await machine.reworkStep(rejected);
      expect(step.status).toBe('rework');
      expect(step.output).toBeNull();
    });

    it('full gate loop: reject then rework then re-dispatch', async () => {
      const gate = makeWorkflowStep('confirm');
      let step = makeStep('pending');
      step = await machine.dispatchStep(step, gate);
      step = await machine.executeStep(step);
      step = await machine.completeStep(step, { content: 'v1' }, gate);
      expect(step.status).toBe('awaiting_confirm');
      step = await machine.rejectStep(step, 'try again');
      step = await machine.reworkStep(step);
      step = await machine.dispatchStep(step, gate);
      expect(step.status).toBe('dispatching');
      expect(step.attempt).toBe(2);
    });

    it('approve/reject throw outside awaiting_confirm', async () => {
      await expect(machine.approveStep(makeStep('executing'))).rejects.toThrow();
      await expect(machine.rejectStep(makeStep('accepted'), 'x')).rejects.toThrow();
    });
  });

  describe('fail and skip', () => {
    it.each(['pending', 'dispatching', 'executing', 'awaiting_confirm', 'rework'] as RunStepStatus[])(
      'fail allowed from %s',
      async (status) => {
        const step = await machine.failStep(makeStep(status), 'boom');
        expect(step.status).toBe('failed');
      }
    );

    it.each(['accepted', 'failed', 'skipped', 'branched'] as RunStepStatus[])(
      'fail rejected from terminal status %s',
      async (status) => {
        await expect(machine.failStep(makeStep(status), 'boom')).rejects.toThrow();
      }
    );

    it('skip only from pending', async () => {
      const step = await machine.skipStep(makeStep('pending'));
      expect(step.status).toBe('skipped');
      await expect(machine.skipStep(makeStep('executing'))).rejects.toThrow();
    });
  });
});
