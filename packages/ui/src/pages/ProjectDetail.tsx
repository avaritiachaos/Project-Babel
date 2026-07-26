import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components';
import { useRuns } from '../hooks';
import { trpc, fmtDate, Project, PackManifest } from '../lib/trpc';

const STATUS_COLORS: Record<string, string> = {
  executing: 'text-blue-600',
  suspended: 'text-amber-600',
  completed: 'text-green-600',
  failed: 'text-destructive',
  created: 'text-muted-foreground',
};

export const ProjectDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { runs, refetch } = useRuns(id);

  const [project, setProject] = useState<Project | null>(null);
  const [packs, setPacks] = useState<PackManifest[]>([]);
  const [workflowId, setWorkflowId] = useState('');
  const [request, setRequest] = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void trpc.project.get.query({ id }).then(setProject);
    void trpc.pack.list.query().then((list) => {
      setPacks(list);
      const first = list.flatMap((p) => p.workflows)[0];
      if (first) setWorkflowId(first.id);
    });
  }, [id]);

  const startRun = async () => {
    if (!id || !workflowId || !request.trim()) return;
    setStarting(true);
    setError(null);
    try {
      const run = await trpc.run.start.mutate({
        projectId: id,
        workflowId,
        userRequest: request.trim(),
      });
      await refetch();
      navigate(`/run/${run.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const workflows = packs.flatMap((p) => p.workflows);

  return (
    <div className="container mx-auto max-w-3xl py-8 px-4">
      <Link to="/" className="text-sm text-muted-foreground hover:underline">
        ← Projects
      </Link>
      <h1 className="text-3xl font-bold mb-1 mt-2">{project?.name ?? '…'}</h1>
      <p className="text-muted-foreground mb-6">pack: {project?.primaryPackId}</p>

      <Card className="mb-8">
        <CardHeader>
          <CardTitle>Start a run</CardTitle>
          <CardDescription>Launch a workflow against this project.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={workflowId}
            onChange={(e) => setWorkflowId(e.target.value)}
          >
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.id})
              </option>
            ))}
          </select>
          <textarea
            className="min-h-24 rounded-md border border-input bg-background px-3 py-2 text-sm"
            placeholder="What should be written? e.g. 续写下一章：主角在旧图书馆发现一封未寄出的信。"
            value={request}
            onChange={(e) => setRequest(e.target.value)}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div>
            <Button onClick={startRun} disabled={starting || !request.trim()}>
              {starting ? 'Starting…' : 'Start run'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <h2 className="text-xl font-semibold mb-3">Runs</h2>
      <div className="grid gap-3">
        {runs.map((run) => (
          <Link key={run.id} to={`/run/${run.id}`}>
            <Card className="hover:border-ring transition-colors">
              <CardContent className="pt-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{run.userRequest.slice(0, 80)}</p>
                  <p className="text-xs text-muted-foreground">
                    {run.workflowId} · {fmtDate(run.createdAt)}
                  </p>
                </div>
                <span className={`text-sm font-semibold ${STATUS_COLORS[run.status] ?? ''}`}>
                  {run.status}
                </span>
              </CardContent>
            </Card>
          </Link>
        ))}
        {runs.length === 0 && <p className="text-muted-foreground">No runs yet.</p>}
      </div>
    </div>
  );
};
