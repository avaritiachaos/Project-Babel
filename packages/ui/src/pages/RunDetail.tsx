import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components';
import {
  trpc,
  fmtDate,
  Run,
  RunStep,
  RunLogEntry,
  ArtifactListItem,
  ArtifactVersion,
} from '../lib/trpc';

const STEP_BADGES: Record<string, string> = {
  pending: 'bg-secondary text-secondary-foreground',
  dispatching: 'bg-blue-100 text-blue-700',
  executing: 'bg-blue-100 text-blue-700',
  step_done: 'bg-blue-100 text-blue-700',
  awaiting_confirm: 'bg-amber-100 text-amber-700',
  accepted: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
  rework: 'bg-amber-100 text-amber-700',
  failed: 'bg-red-100 text-red-700',
  skipped: 'bg-secondary text-muted-foreground',
  branched: 'bg-purple-100 text-purple-700',
};

function StepBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STEP_BADGES[status] ?? 'bg-secondary'}`}
    >
      {status}
    </span>
  );
}

function OutputPreview({ output }: { output: Record<string, unknown> | null }) {
  if (!output) return null;
  const text =
    typeof output.content === 'string' ? output.content : JSON.stringify(output, null, 2);
  return (
    <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">
      {text}
    </pre>
  );
}

export const RunDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [run, setRun] = useState<Run | null>(null);
  const [steps, setSteps] = useState<RunStep[]>([]);
  const [logs, setLogs] = useState<RunLogEntry[] | null>(null);
  const [artifacts, setArtifacts] = useState<ArtifactListItem[]>([]);
  const [versions, setVersions] = useState<Record<string, ArtifactVersion[]>>({});
  const [feedback, setFeedback] = useState('');
  const [userInput, setUserInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const runRef = useRef<Run | null>(null);

  const refresh = useCallback(async () => {
    if (!id) return;
    try {
      const [nextRun, nextSteps] = await Promise.all([
        trpc.run.get.query({ runId: id }),
        trpc.run.steps.query({ runId: id }),
      ]);
      runRef.current = nextRun;
      setRun(nextRun);
      setSteps(nextSteps);
      if (nextRun.projectId) {
        setArtifacts(await trpc.artifact.listByProject.query({ projectId: nextRun.projectId }));
      }
      if (logs !== null) {
        setLogs(await trpc.runLog.list.query({ runId: id }));
      }
      setError(null); // a successful poll clears any stale error banner
    } catch (err) {
      setError((err as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, logs !== null]);

  useEffect(() => {
    void refresh();
    timer.current = setInterval(() => {
      // Terminal runs don't change on their own — no need to keep polling.
      const status = runRef.current?.status;
      if (status === 'completed' || status === 'failed') return;
      void refresh();
    }, 2000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [refresh]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setFeedback('');
      setUserInput('');
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const awaiting = steps.find((s) => s.status === 'awaiting_confirm');
  const isHumanInput = awaiting?.roleId === '__user__';

  const toggleLogs = async () => {
    if (logs !== null) {
      setLogs(null);
    } else if (id) {
      setLogs(await trpc.runLog.list.query({ runId: id }));
    }
  };

  const loadVersions = async (artifactId: string) => {
    if (versions[artifactId]) {
      setVersions((prev) => {
        const next = { ...prev };
        delete next[artifactId];
        return next;
      });
      return;
    }
    const history = await trpc.artifact.versions.query({ artifactId });
    setVersions((prev) => ({ ...prev, [artifactId]: history }));
  };

  if (!run) {
    return <div className="container mx-auto max-w-3xl py-8 px-4 text-muted-foreground">Loading…</div>;
  }

  return (
    <div className="container mx-auto max-w-3xl py-8 px-4">
      <Link to={`/project/${run.projectId}`} className="text-sm text-muted-foreground hover:underline">
        ← Project
      </Link>
      <div className="mt-2 mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{run.workflowId}</h1>
          <p className="text-sm text-muted-foreground mt-1">{run.userRequest}</p>
        </div>
        <div className="text-right">
          <StepBadge status={run.status} />
          <div className="mt-2 flex gap-2 justify-end">
            {run.status === 'executing' && (
              <Button size="sm" variant="outline" onClick={() => act(() => trpc.run.suspend.mutate({ runId: run.id }))} disabled={busy}>
                Suspend
              </Button>
            )}
            {run.status === 'suspended' && (
              <Button size="sm" onClick={() => act(() => trpc.run.resume.mutate({ runId: run.id }))} disabled={busy}>
                Resume
              </Button>
            )}
          </div>
        </div>
      </div>

      {error && <p className="mb-4 text-sm text-destructive">{error}</p>}

      {awaiting && run.status === 'executing' && (
        <Card className="mb-6 border-amber-300">
          <CardHeader>
            <CardTitle>
              {isHumanInput ? 'Your input is needed' : `Confirm: ${awaiting.stepDefId}`}
            </CardTitle>
            <CardDescription>
              {isHumanInput
                ? 'Write a revision brief for the writer.'
                : 'Review the output, then approve or reject with feedback.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OutputPreview output={awaiting.output} />
            {isHumanInput ? (
              <div className="mt-3 grid gap-2">
                <textarea
                  className="min-h-24 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="e.g. Keep scene 2 inside the library; tighten the dialogue."
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                />
                <div>
                  <Button
                    onClick={() => act(() => trpc.run.submitInput.mutate({ runId: run.id, content: userInput.trim() }))}
                    disabled={busy || !userInput.trim()}
                  >
                    Submit
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-3 grid gap-2">
                <textarea
                  className="min-h-16 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="Feedback (required to reject)"
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    onClick={() => act(() => trpc.run.approve.mutate({ runId: run.id, feedback: feedback.trim() || undefined }))}
                    disabled={busy}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => act(() => trpc.run.reject.mutate({ runId: run.id, feedback: feedback.trim() }))}
                    disabled={busy || !feedback.trim()}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <h2 className="text-lg font-semibold mb-3">Step timeline</h2>
      <div className="grid gap-2 mb-8">
        {steps.map((step) => (
          <Card key={step.id} className={step.stepDefId === run.cursorStepId ? 'border-ring' : ''}>
            <CardContent className="py-3 pt-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-medium text-sm">
                    {step.seq + 1}. {step.stepDefId}
                  </span>
                  <span className="ml-2 text-xs text-muted-foreground">{step.roleId}</span>
                  {step.attempt > 1 && (
                    <span className="ml-2 text-xs text-amber-600">attempt {step.attempt}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StepBadge status={step.status} />
                  {run.status !== 'executing' && step.status === 'accepted' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => act(() => trpc.run.rewind.mutate({ runId: run.id, targetStepDefId: step.stepDefId }))}
                      disabled={busy}
                    >
                      Rewind here
                    </Button>
                  )}
                </div>
              </div>
              {step.status === 'accepted' && <OutputPreview output={step.output} />}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mb-8">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold">Artifacts</h2>
        </div>
        <div className="grid gap-2">
          {artifacts.map((artifact) => (
            <Card key={artifact.id}>
              <CardContent className="py-3 pt-3">
                <button
                  className="flex w-full items-center justify-between text-left"
                  onClick={() => void loadVersions(artifact.id)}
                >
                  <span className="text-sm font-medium">
                    {artifact.typeName}{' '}
                    <span className="text-xs text-muted-foreground">({artifact.artifactType})</span>
                  </span>
                  <span className="text-xs text-muted-foreground">v{artifact.currentVersion}</span>
                </button>
                {versions[artifact.id]?.map((version) => (
                  <div key={version.id} className="mt-2 border-t border-border pt-2">
                    <p className="text-xs text-muted-foreground">
                      v{version.version}
                      {version.branchId ? ` · branch ${version.branchId.slice(0, 8)}` : ''} ·{' '}
                      {version.roleId} · {fmtDate(version.createdAt)}
                    </p>
                    <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-2 text-xs">
                      {version.content}
                    </pre>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
          {artifacts.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
        </div>
      </div>

      <div className="mb-8">
        <Button variant="outline" size="sm" onClick={() => void toggleLogs()}>
          {logs !== null ? 'Hide RunLog' : `Show RunLog`}
        </Button>
        {logs !== null && (
          <div className="mt-3 max-h-96 overflow-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted text-left">
                <tr>
                  <th className="p-2">time</th>
                  <th className="p-2">action</th>
                  <th className="p-2">role</th>
                  <th className="p-2">tokens</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => (
                  <tr key={entry.id} className="border-t border-border">
                    <td className="p-2 whitespace-nowrap">{fmtDate(entry.timestamp)}</td>
                    <td className="p-2 font-medium">{entry.action}</td>
                    <td className="p-2">{entry.roleId ?? '—'}</td>
                    <td className="p-2">
                      {entry.tokenUsage
                        ? `${entry.tokenUsage.prompt}+${entry.tokenUsage.completion}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
