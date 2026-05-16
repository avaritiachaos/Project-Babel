import { useState, useEffect } from 'react';

export function useRuns(projectId: string) {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    
    // TODO: Fetch runs from API
    setLoading(false);
  }, [projectId]);

  return { runs, loading, error };
}