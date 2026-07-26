import { useCallback, useEffect, useState } from 'react';
import { trpc, Project } from '../lib/trpc';

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    try {
      setProjects(await trpc.project.list.query());
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const createProject = useCallback(
    async (name: string) => {
      const project = await trpc.project.create.mutate({ name });
      await refetch();
      return project;
    },
    [refetch]
  );

  return { projects, loading, error, refetch, createProject };
}
