import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardContent, CardHeader, CardTitle, CardDescription, Input } from '../components';
import { useProjects } from '../hooks';
import { fmtDate } from '../lib/trpc';

export const Projects: React.FC = () => {
  const { projects, loading, error, createProject } = useProjects();
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const onCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      await createProject(name.trim());
      setName('');
    } catch (err) {
      setCreateError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="container mx-auto max-w-3xl py-8 px-4">
      <h1 className="text-3xl font-bold mb-6">Projects</h1>

      <Card className="mb-8">
        <CardHeader>
          <CardTitle>New project</CardTitle>
          <CardDescription>Creates a project with the Writing Pack enabled.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2">
            <Input
              placeholder="Project name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onCreate()}
            />
            <Button onClick={onCreate} disabled={creating || !name.trim()}>
              {creating ? 'Creating…' : 'Create'}
            </Button>
          </div>
          {createError && (
            <p className="mt-2 text-sm text-destructive">Failed to create project: {createError}</p>
          )}
        </CardContent>
      </Card>

      {error && <p className="text-destructive mb-4">Failed to load projects: {error}</p>}
      {loading && <p className="text-muted-foreground">Loading…</p>}

      <div className="grid gap-4">
        {projects.map((project) => (
          <Link key={project.id} to={`/project/${project.id}`}>
            <Card className="hover:border-ring transition-colors">
              <CardHeader>
                <CardTitle>{project.name}</CardTitle>
                <CardDescription>
                  pack: {project.primaryPackId} · created {fmtDate(project.createdAt)}
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
        {!loading && projects.length === 0 && (
          <p className="text-muted-foreground">No projects yet — create one above.</p>
        )}
      </div>
    </div>
  );
};
