import { useEffect, useState } from 'react';
import { fetchHealth } from '../api';

export type Health = 'checking' | 'online' | 'offline';

export function useApiHealth() {
  const [health, setHealth] = useState<Health>('checking');
  useEffect(() => {
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function check() {
      const online = await fetchHealth(request.signal).catch(() => false);
      if (request.signal.aborted) return;
      setHealth(online ? 'online' : 'offline');
      timer = setTimeout(check, 10_000);
    }

    void check();
    return () => {
      request.abort();
      clearTimeout(timer);
    };
  }, []);
  return health;
}
