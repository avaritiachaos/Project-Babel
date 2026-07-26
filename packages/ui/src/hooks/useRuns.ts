import { useCallback, useEffect, useState } from 'react';
import { trpc, Run } from '../lib/trpc';

export function useRuns(projectId: string | undefined) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      setRuns(await trpc.run.listByProject.query({ projectId }));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { runs, loading, error, refetch };
}
