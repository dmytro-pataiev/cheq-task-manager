export interface Task {
  id: number;
  title: string;
  createdAt: string;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const timeout = AbortSignal.timeout(6_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const response = await fetch(path, { ...options, signal, cache: 'no-store' });
  if (!response.ok) {
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      const message: unknown = Array.isArray(body?.message) ? body.message[0] : body?.message;
      if (typeof message === 'string') throw new Error(message);
    }
    throw new Error('The task service could not complete the request.');
  }
  return response.json();
}

export const fetchTasks = (signal: AbortSignal) => request<Task[]>('/tasks', { signal });

export function createTask(title: string) {
  return request<Task>('/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
}

export async function fetchHealth(signal: AbortSignal) {
  const result = await request<{ status: string }>('/health', { signal });
  return result.status === 'ok';
}
