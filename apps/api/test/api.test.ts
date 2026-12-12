import { INestApplication, Logger } from '@nestjs/common';
import { createApp } from '../src/create-app';
import { Pool } from 'pg';

jest.mock('pg');

describe('Task API over HTTP', () => {
  let app: INestApplication;
  let url: string;
  const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  const previousUri = process.env.DATABASE_URL;
  const stored: { id: string; title: string; created_at: Date }[] = [];
  const end = jest.fn().mockResolvedValue(undefined);
  const query = jest.fn(async (sql: string, values?: [string, string]) => {
    if (sql.startsWith('SELECT')) return { rows: [...stored] };
    if (sql.startsWith('INSERT') && values) {
      const [id, title] = values;
      const row = { id, title, created_at: new Date('2026-01-01T00:00:00Z') };
      stored.push(row);
      return { rows: [row] };
    }
    throw new Error('Unexpected SQL');
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = 'postgresql://example.invalid:5432/cheq';
    jest.mocked(Pool).mockImplementation(() => ({ query, end }) as unknown as Pool);
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
    expect(end).toHaveBeenCalledTimes(1);
    if (previousUri === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUri;
    log.mockRestore();
  });

  it('reports health and logs method, path, status and duration', async () => {
    const response = await fetch(url + '/health?ignored=yes');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', uptime: expect.any(Number) });
    expect(log).toHaveBeenCalledWith(expect.stringMatching(
      /"method":"GET","path":"\/health","statusCode":200,"durationMs":\d+/,
    ));
  });

  it('starts empty and lists the task after creation', async () => {
    const empty = await fetch(url + '/tasks');
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual([]);

    const response = await fetch(url + '/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Write tests' }),
    });
    expect(response.status).toBe(201);
    const task = await response.json();
    expect(task).toEqual({ title: 'Write tests', id: expect.any(String), createdAt: expect.any(String) });
    const list = await fetch(url + '/tasks');
    expect(await list.json()).toEqual([task]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('VALUES ($1, $2)'), [task.id, task.title]);
  });

  it('returns a clear 400 response for an invalid title', async () => {
    const response = await fetch(url + '/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '   ' }),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ message: 'title must be a non-empty string' });
  });
});
