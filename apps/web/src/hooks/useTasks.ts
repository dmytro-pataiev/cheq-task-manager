import { useEffect, useState } from 'react';
import { createTask, fetchTasks, type Task } from '../api';

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    fetchTasks(request.signal)
      .then(items => { if (!request.signal.aborted) setTasks(items); })
      .catch(() => { if (!request.signal.aborted) setListError(true); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [revision]);

  function refresh() {
    setListError(false);
    setLoading(true);
    setRevision(value => value + 1);
  }

  async function add(title: string) {
    setSaving(true);
    try {
      const task = await createTask(title);
      setTasks(items => [...items, task]);
    } finally {
      setSaving(false);
    }
  }

  return { tasks, loading, saving, listError, refresh, add };
}
